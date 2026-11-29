/* 通道单元测试：配置校验、成功解析、重试/不重试、超时、取消、脱敏、协议校验。 */
'use strict';
const assert = require('../helpers/assert.js');
const suite = require('../helpers/suite.js');
const SWB = require('../helpers/bootstrap.js');
const {channel} = SWB;

const CFG = {base_url: 'https://example.com/v1', model: 'test-model', api_key: 'sk-secret-abcdef1234'};

function res(ok, status, body, headers) {
  return {ok, status, headers: {get: (n) => (headers || {})[n.toLowerCase()] || null}, text: async () => body};
}

function resStream(ok, status, chunks, headers, onCancel) {
  const body = new ReadableStream({
    start(c) { chunks.forEach((t) => c.enqueue(new TextEncoder().encode(t))); c.close(); },
    cancel() { if (onCancel) onCancel(); },
  });
  return {
    ok, status, body,
    headers: {get: (n) => (headers || {})[n.toLowerCase()] || null},
    text: async () => chunks.join(''),
  };
}

function makeFetch(handler) {
  const calls = [];
  const fn = (url, opts) => new Promise((resolve, reject) => {
    calls.push({url, opts});
    if (opts && opts.signal) {
      const abortErr = new Error('abort'); abortErr.name = 'AbortError';
      if (opts.signal.aborted) reject(abortErr);
      else opts.signal.addEventListener('abort', () => reject(abortErr));
    }
    Promise.resolve().then(() => handler(url, opts, calls.length)).then(resolve, reject);
  });
  fn.calls = calls;
  return fn;
}

function makeChannel(fetchImpl, overrides) {
  return channel.createChannel(Object.assign({
    fetch: fetchImpl, sleep: async () => {}, retries: 2, timeoutMs: 30, backoffBaseMs: 1,
  }, overrides || {}));
}

/* 1. 配置校验 */
assert.ok(channel.validateConfig(CFG).ok);
assert.ok(!channel.validateConfig({base_url: '', model: 'm', api_key: 'k'}).ok);
assert.ok(!channel.validateConfig({base_url: 'ftp://x', model: 'm', api_key: 'k'}).ok);
assert.ok(!channel.validateConfig({base_url: 'https://x', model: '', api_key: 'k'}).ok);

/* 2. 成功解析 content */
suite.run(async () => {
  const fetchOk = makeFetch(async () => res(true, 200, JSON.stringify({choices: [{message: {content: '你好'}}]})));
  const ch = makeChannel(fetchOk);
  const out = await ch.chat(CFG, {system: 's', user: 'u'});
  assert.strictEqual(out.content, '你好');
  assert.strictEqual(fetchOk.calls.length, 1);
  // 请求携带鉴权头，但密钥不出现在响应/产出里
  assert.ok(/Bearer/.test(fetchOk.calls[0].opts.headers.Authorization));

  /* 3. 400 不可重试：只调一次 */
  const fetch400 = makeFetch(async () => res(false, 400, 'bad request'));
  const ch400 = makeChannel(fetch400);
  await assert.rejects(() => ch400.chat(CFG, {user: 'u'}), /400/);
  assert.strictEqual(fetch400.calls.length, 1);

  /* 4. 500 可重试：首调 + 2 次重试 */
  const fetch500 = makeFetch(async () => res(false, 500, 'boom'));
  const ch500 = makeChannel(fetch500);
  await assert.rejects(() => ch500.chat(CFG, {user: 'u'}), /500/);
  assert.strictEqual(fetch500.calls.length, 3);

  /* 5. 非合法 JSON 报错 */
  const fetchBadJson = makeFetch(async () => res(true, 200, 'not-json'));
  await assert.rejects(() => makeChannel(fetchBadJson).chat(CFG, {user: 'u'}), /合法 JSON/);

  /* 6. 缺少 content 报错 */
  const fetchNoContent = makeFetch(async () => res(true, 200, JSON.stringify({choices: [{}]})));
  await assert.rejects(() => makeChannel(fetchNoContent).chat(CFG, {user: 'u'}), /没有返回/);

  /* 7. 超时：fetch 挂起，到点抛超时，不无限等待 */
  const fetchHang = makeFetch(() => new Promise(() => {}));
  const chTimeout = makeChannel(fetchHang, {timeoutMs: 20});
  await assert.rejects(() => chTimeout.chat(CFG, {user: 'u'}), /超时/);

  /* 8. 外部取消：不重试，抛已取消 */
  const ac = new AbortController();
  ac.abort();
  const fetchPending = makeFetch(() => new Promise(() => {}));
  const chCancel = makeChannel(fetchPending);
  await assert.rejects(() => chCancel.chat(CFG, {user: 'u', signal: ac.signal}), /已取消/);
  assert.strictEqual(fetchPending.calls.length, 1);

  /* 9. 错误信息不回显密钥；maskKey 只留末四位 */
  const fetchLeak = makeFetch(async () => res(false, 401, `key=${CFG.api_key}`));
  let msg = '';
  try { await makeChannel(fetchLeak).chat(CFG, {user: 'u'}); } catch (e) { msg = e.message; }
  assert.ok(!msg.includes(CFG.api_key), '错误信息不得包含完整密钥');
  assert.ok(/••••1234/.test(channel.maskKey(CFG.api_key)));

  /* 10. 测试连接成功返回脱敏提示 */
  const fetchTest = makeFetch(async () => res(true, 200, JSON.stringify({choices: [{message: {content: 'ok'}}]})));
  const testRes = await makeChannel(fetchTest).testConnection(CFG);
  assert.ok(testRes.ok);
  assert.ok(!testRes.message.includes(CFG.api_key));

  /* 11. 响应体超过大小上限即拒绝（无流回退路径，按 UTF-8 字节判定） */
  const bigBody = JSON.stringify({choices: [{message: {content: 'x'.repeat(200)}}]});
  const fetchBig = makeFetch(async () => res(true, 200, bigBody));
  const chBig = makeChannel(fetchBig, {maxResponseBytes: 10});
  await assert.rejects(() => chBig.chat(CFG, {user: 'u'}), /大小上限/);

  /* 12. 流式成功：ReadableStream 分两块拼出完整 content */
  const fullJson = JSON.stringify({choices: [{message: {content: '流式拼合'}}]});
  const mid = Math.floor(fullJson.length / 2);
  const fetchStreamOk = makeFetch(async () => resStream(true, 200, [fullJson.slice(0, mid), fullJson.slice(mid)]));
  const streamOk = await makeChannel(fetchStreamOk).chat(CFG, {user: 'u'});
  assert.strictEqual(streamOk.content, '流式拼合');

  /* 13. 流式超限：逐块累计超 10 字节即 cancel 流并中断，不读完剩余块 */
  let canceled = false;
  const fetchStreamBig = makeFetch(async () => resStream(true, 200, ['xxxxxxxxxx', 'yyyyyyyyyy', 'zzzzzzzzzz'], {}, () => { canceled = true; }));
  const chStreamBig = makeChannel(fetchStreamBig, {maxResponseBytes: 10});
  await assert.rejects(() => chStreamBig.chat(CFG, {user: 'u'}), /大小上限/);
  assert.ok(canceled, '超限后应取消 ReadableStream');

  /* 14. 流式中途外部取消：挂起的流随外部信号中止，不重试 */
  const ac2 = new AbortController();
  let streamCtrl;
  const pendingBody = new ReadableStream({start(c) { streamCtrl = c; }});
  ac2.signal.addEventListener('abort', () => streamCtrl.error(new Error('aborted')));
  const fetchPendingStream = makeFetch(async () => ({ok: true, status: 200, body: pendingBody, headers: {get: () => null}}));
  const chPending = makeChannel(fetchPendingStream);
  const pendingP = chPending.chat(CFG, {user: 'u', signal: ac2.signal});
  setTimeout(() => ac2.abort(), 20);
  await assert.rejects(() => pendingP, /已取消/);

  console.log('通过：通道校验 / 重试 / 超时 / 取消 / 脱敏 / 体积上限 / 流式限流用例');
});

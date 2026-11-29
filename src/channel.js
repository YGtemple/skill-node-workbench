/* 模型通道：OpenAI 兼容 /chat/completions。
 * 含超时、重试、取消、URL 协议校验与敏感信息脱敏；不记录、不回显密钥。 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SWB = root.SWB || {};
  root.SWB.channel = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function loadDeps() {
    const G = (typeof globalThis !== 'undefined' && globalThis.SWB) || {};
    return { config: G.config || (typeof require === 'function' ? require('./config.js') : null) };
  }
  const config = loadDeps().config;

  const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

  function maskKey(key) {
    const k = String(key || '');
    if (!k) return '';
    if (k.length <= 4) return '****';
    return '••••' + k.slice(-4);
  }

  function validateConfig(cfg) {
    const errors = [];
    const base = String(cfg.base_url || '').trim();
    if (!base) errors.push('缺少接口地址');
    else if (!/^https?:\/\//i.test(base)) errors.push('接口地址必须以 http:// 或 https:// 开头');
    if (!String(cfg.model || '').trim()) errors.push('缺少模型名');
    if (!String(cfg.api_key || '').trim()) errors.push('缺少 API Key');
    return {ok: errors.length === 0, errors};
  }

  function truncate(text, n) {
    const t = String(text || '');
    return t.length > n ? t.slice(0, n) + '…' : t;
  }

  function extractContent(data) {
    const choice = data && data.choices && data.choices[0];
    const msg = choice && choice.message;
    const content = msg && (msg.content != null ? msg.content : msg.text);
    return content == null ? '' : String(content);
  }

  function concatBytes(chunks) {
    const total = chunks.reduce((sum, c) => sum + c.byteLength, 0);
    const out = new Uint8Array(total);
    let offset = 0;
    for (const c of chunks) { out.set(c, offset); offset += c.byteLength; }
    return out;
  }

  /* 流式读取响应：按 UTF-8 字节逐块累计，超限即取消流并中断，不把整段响应读入内存。
   * 旧环境或测试桩没有 ReadableStream 时回退到 text()，仍按字节口径判定。 */
  async function readLimitedBody(res, maxBytes, controller, markLimited) {
    const declared = res.headers && res.headers.get ? Number(res.headers.get('content-length')) : NaN;
    if (Number.isFinite(declared) && declared > maxBytes) {
      markLimited();
      throw sizeLimitError(maxBytes);
    }
    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      const chunks = [];
      let bytes = 0;
      try {
        for (;;) {
          const {done, value} = await reader.read();
          if (done) break;
          if (value && value.byteLength) {
            bytes += value.byteLength;
            if (bytes > maxBytes) {
              await reader.cancel().catch(() => {});
              markLimited();
              controller.abort();
              throw sizeLimitError(maxBytes);
            }
            chunks.push(value);
          }
        }
      } catch (streamErr) {
        if (streamErr && streamErr.message && /大小上限/.test(streamErr.message)) throw streamErr;
        throw streamErr;
      }
      return new TextDecoder().decode(concatBytes(chunks));
    }
    const raw = await res.text();
    const rawBytes = typeof TextEncoder !== 'undefined' ? new TextEncoder().encode(raw).length : raw.length;
    if (rawBytes > maxBytes) { markLimited(); throw sizeLimitError(maxBytes); }
    return raw;
  }

  function sizeLimitError(maxBytes) {
    return new Error(`响应体超过大小上限（${Math.round(maxBytes / 1024 / 1024)}MB），已拒绝载入`);
  }

  function createChannel(options) {
    const fetchImpl = (options && options.fetch) || (typeof fetch === 'function' ? fetch : null);
    const sleep = (options && options.sleep) || ((ms) => new Promise((r) => setTimeout(r, ms)));
    const timeoutMs = (options && options.timeoutMs) || config.CHANNEL.timeoutMs;
    const retries = (options && options.retries != null) ? options.retries : config.CHANNEL.retries;
    const backoffBaseMs = (options && options.backoffBaseMs) || config.CHANNEL.backoffBaseMs;
    const maxResponseBytes = (options && options.maxResponseBytes) || config.CHANNEL.maxResponseBytes;

    async function postOnce(cfg, payload, externalSignal) {
      const base = String(cfg.base_url).replace(/\/$/, '');
      const controller = new AbortController();
      let onExternalAbort = null;
      let sizeLimited = false;
      if (externalSignal) {
        if (externalSignal.aborted) controller.abort();
        onExternalAbort = () => controller.abort();
        externalSignal.addEventListener('abort', onExternalAbort, {once: true});
      }
      const timer = setTimeout(() => controller.abort(new Error('timeout')), timeoutMs);
      try {
        if (!fetchImpl) throw new Error('当前环境不支持 fetch');
        const res = await fetchImpl(`${base}/chat/completions`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${cfg.api_key}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
        const raw = await readLimitedBody(res, maxResponseBytes, controller, () => { sizeLimited = true; });
        if (!res.ok) {
          const safeRaw = cfg.api_key ? String(raw).split(String(cfg.api_key)).join(maskKey(cfg.api_key)) : String(raw);
          const err = new Error(`接口返回 ${res.status}：${truncate(safeRaw, 160)}`);
          err.status = res.status;
          throw err;
        }
        let data;
        try { data = JSON.parse(raw); } catch { throw new Error('接口返回不是合法 JSON'); }
        const content = extractContent(data);
        if (!content) throw new Error('接口没有返回可读取的内容');
        return {content, usage: data.usage || null};
      } catch (err) {
        if (sizeLimited) throw sizeLimitError(maxResponseBytes);
        if (externalSignal && externalSignal.aborted) throw new Error('请求已取消');
        if (err && err.name === 'AbortError') {
          throw new Error(`请求超时（${timeoutMs / 1000}s）`);
        }
        throw err;
      } finally {
        clearTimeout(timer);
        if (onExternalAbort && externalSignal) externalSignal.removeEventListener('abort', onExternalAbort);
      }
    }

    async function chat(cfg, message) {
      const check = validateConfig(cfg);
      if (!check.ok) throw new Error(check.errors.join('；'));
      const payload = {
        model: cfg.model,
        messages: [
          {role: 'system', content: message.system || '你是资深内容策划，只输出结构化结果。'},
          {role: 'user', content: message.user || ''},
        ],
        temperature: config.CHANNEL.temperature,
      };
      if (config.CHANNEL.maxTokens) payload.max_tokens = config.CHANNEL.maxTokens;

      let lastErr = null;
      for (let attempt = 0; attempt <= retries; attempt += 1) {
        try {
          return await postOnce(cfg, payload, message.signal);
        } catch (err) {
          lastErr = err;
          const retryable = RETRYABLE_STATUS.has(err.status) || (err.message && /网络|超时|fetch|timeout|ECONN|5\d\d|429/i.test(err.message));
          const aborted = /已取消/.test(err.message);
          if (aborted || attempt === retries || !retryable) throw err;
          await sleep(backoffBaseMs * Math.pow(2, attempt));
        }
      }
      throw lastErr;
    }

    async function testConnection(cfg, signal) {
      const check = validateConfig(cfg);
      if (!check.ok) return {ok: false, message: check.errors.join('；')};
      try {
        const out = await postOnce(cfg, {
          model: cfg.model,
          messages: [{role: 'user', content: '回复 ok'}],
          max_tokens: 8,
        }, signal);
        return {ok: true, message: `连接正常（Key ${maskKey(cfg.api_key)}）`, content: out.content};
      } catch (err) {
        return {ok: false, message: err.message};
      }
    }

    return {chat, testConnection, validateConfig, maskKey};
  }

  return {createChannel, validateConfig, maskKey};
});

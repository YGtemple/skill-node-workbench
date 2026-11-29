/* 交互自动化回归：确认弹窗（确定/取消/ESC cancel）、剪贴板（主通道与降级）、
 * 文本下载锚点、Service Worker 注册守卫（不支持 / file:// / http 三分支）。
 * jsdom 未实现 <dialog> 的 showModal/close，测试前在桩上补齐最小实现。 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const assert = require('../helpers/assert.js');
const suite = require('../helpers/suite.js');
const {JSDOM} = require('jsdom');
const SWB = require('../helpers/bootstrap.js');

const {viewsCommon, viewsFeedback, app} = SWB;

function bootDom(navOverride) {
  const html = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8');
  const dom = new JSDOM(html, {url: 'http://localhost/', pretendToBeVisual: true});
  const doc = dom.window.document;
  const nav = navOverride || dom.window.navigator;
  // jsdom 缺少 dialog.showModal/close，补最小桩以便验证事件接线
  for (const id of ['confirmDialog', 'editDialog', 'channelDialog']) {
    const d = doc.getElementById(id);
    if (d && typeof d.showModal !== 'function') {
      d.showModal = () => { d.open = true; };
      d.close = () => { d.open = false; };
    }
  }
  const ctx = viewsCommon.createContext({dom: {document: doc, navigator: nav}});
  const feedback = viewsFeedback.createFeedback(ctx);
  return {dom, doc, nav, ctx, feedback};
}

suite.run(async () => {
  /* 1. 确认弹窗：点「确定」resolve true，点「取消」resolve false */
  {
    const {doc, feedback} = bootDom();
    const yesP = feedback.askConfirm('删除该技能？', '删除');
    doc.getElementById('confirmYes').click();
    assert.strictEqual(await yesP, true, '确定按钮应 resolve true');

    const noP = feedback.askConfirm('继续？', '确定');
    doc.getElementById('confirmNo').click();
    assert.strictEqual(await noP, false, '取消按钮应 resolve false');
  }

  /* 2. 确认弹窗：dialog 的 cancel 事件（ESC）按取消处理 */
  {
    const {dom, doc, feedback} = bootDom();
    const cancelP = feedback.askConfirm('继续？', '确定');
    const dlg = doc.getElementById('confirmDialog');
    dlg.dispatchEvent(new dom.window.Event('cancel', {cancelable: true}));
    assert.strictEqual(await cancelP, false, 'cancel 事件应 resolve false');
    assert.strictEqual(dlg.open, false, 'cancel 后弹窗应关闭');
  }

  /* 3. 剪贴板主通道：navigator.clipboard.writeText 被调用且文案一致 */
  {
    const written = [];
    const nav = {clipboard: {writeText: async (t) => { written.push(t); }}};
    const {doc, feedback} = bootDom(nav);
    feedback.copyText('提示词正文', '提示词已复制');
    await new Promise((r) => setTimeout(r, 10));
    assert.deepStrictEqual(written, ['提示词正文'], '主通道应写入指定文本');
    assert.ok(/已复制/.test(doc.getElementById('toast').textContent), '成功后应提示');
  }

  /* 4. 剪贴板降级：无 clipboard 时走 execCommand 兜底路径 */
  {
    let execCalled = 0;
    const {doc, feedback} = bootDom({});
    doc.execCommand = (cmd) => { execCalled += 1; return true; };
    feedback.copyText('兜底文本', '已复制');
    assert.strictEqual(execCalled, 1, '降级路径应调用 execCommand');
    assert.ok(doc.querySelector('textarea[style*="fixed"]') === null, '临时 textarea 用完应移除');
  }

  /* 5. 下载：生成带 download 属性的锚点，URL 可回收 */
  {
    const {doc, feedback} = bootDom();
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    let revoked = null;
    URL.createObjectURL = () => 'blob:mock';
    URL.revokeObjectURL = (u) => { revoked = u; };
    try {
      feedback.downloadText('# 技能内容', 'skill.md', 'text/markdown;charset=utf-8');
      const a = doc.querySelector('a[download="skill.md"]');
      assert.ok(a, '应生成 download 属性为文件名的锚点');
      assert.strictEqual(a.href, 'blob:mock', '锚点 href 指向对象 URL');
      await new Promise((r) => setTimeout(r, 1300));
      assert.strictEqual(revoked, 'blob:mock', '对象 URL 应在延时后回收');
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
    }
  }

  /* 6. Service Worker 守卫：navigator 不支持 serviceWorker 时不注册 */
  {
    const win = {addEventListener: () => {}};
    const ret = app.registerServiceWorker({}, {protocol: 'http:'}, win);
    assert.strictEqual(ret, false, '不支持 serviceWorker 应返回 false');
  }

  /* 7. Service Worker 守卫：file:// 协议不注册（PWA 仅 http/https 可用） */
  {
    let registerCalled = 0;
    const nav = {serviceWorker: {register: async () => { registerCalled += 1; return {}; }}};
    const win = {addEventListener: () => {}};
    const ret = app.registerServiceWorker(nav, {protocol: 'file:'}, win);
    assert.strictEqual(ret, false, 'file:// 应返回 false');
    assert.strictEqual(registerCalled, 0, 'file:// 下不得调用 register');
  }

  /* 8. Service Worker：http 环境在 load 后注册 ./sw.js */
  {
    let registerCalled = 0;
    const nav = {serviceWorker: {register: async () => { registerCalled += 1; return {}; }}};
    const win = {addEventListener: (type, fn) => { win.onload = fn; }};
    const ret = app.registerServiceWorker(nav, {protocol: 'https:'}, win);
    assert.strictEqual(ret, true, 'https 应返回 true');
    assert.strictEqual(registerCalled, 0, '注册应等待 load 事件');
    win.onload();
    await new Promise((r) => setTimeout(r, 10));
    assert.strictEqual(registerCalled, 1, 'load 后应注册一次 sw.js');
  }

  console.log('通过：弹窗确认 / 剪贴板主通道与降级 / 下载锚点 / SW 守卫自动化用例');
});

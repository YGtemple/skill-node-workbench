/* 视图层公共部分：HTML 转义、DOM 查询与各子模块共享的上下文对象。
 * 子模块通过 ctx.actions / ctx.render 互相调用，避免闭包互相嵌套引用。 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SWB = root.SWB || {};
  root.SWB.viewsCommon = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const ESC_MAP = {'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'};
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ESC_MAP[c]);

  function createContext(services) {
    const {store, orchestrator, channel, importer, exporter} = services;
    const doc = (services.dom && services.dom.document) || (typeof document !== 'undefined' ? document : null);
    const nav = (services.dom && services.dom.navigator) || (typeof navigator !== 'undefined' ? navigator : null);
    const $ = (sel) => doc.querySelector(sel);
    const $$ = (sel) => Array.from(doc.querySelectorAll(sel));
    const G = (typeof globalThis !== 'undefined' && globalThis.SWB) || {};
    return {
      services, store, orchestrator, channel, importer, exporter,
      doc, nav, $, $$, esc,
      deps: {config: G.config, format: G.format, schema: G.schema},
      state: {abortController: null, toastTimer: null},
      actions: {}, // showView / openEditor / toast / askConfirm / copyText / downloadText
      render: {},  // banner / pipeline / nodePanel / library / run
    };
  }

  return {esc, createContext};
});

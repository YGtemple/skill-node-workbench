/* 启动入口：组装各层模块，绑定视图，注册 Service Worker。
 * 保持零构建、零运行时依赖；file:// 下也能打开（仅 PWA 安装/离线缓存需要 http/localhost）。
 * registerServiceWorker 以参数注入 navigator/location/window，便于自动化测试覆盖守卫分支。 */
(function (root, factory) {
  const api = factory(root);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SWB = root.SWB || {};
  root.SWB.app = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  function registerServiceWorker(navigatorLike, locationLike, windowLike) {
    if (typeof navigatorLike === 'undefined' || navigatorLike === null || !('serviceWorker' in navigatorLike)) return false;
    if (locationLike && !/^https?:$/.test(locationLike.protocol)) return false;
    const listener = () => {
      navigatorLike.serviceWorker.register('./sw.js').catch((err) => {
        console.warn('Service Worker 注册失败（不影响本地使用）：', err && err.message);
      });
    };
    if (windowLike && typeof windowLike.addEventListener === 'function') windowLike.addEventListener('load', listener);
    else listener();
    return true;
  }

  function boot() {
    const G = root.SWB;
    const store = G.store.createStore();
    store.load();

    const channel = G.channel.createChannel();
    const views = G.views.createViews({
      store,
      orchestrator: G.orchestrator,
      channel,
      importer: G.importer,
      exporter: G.exporter,
    });

    views.bindEvents();
    views.refreshAll();
    views.showView('pipeline');
    registerServiceWorker(root.navigator, root.location, root);

    // 便于调试与独立评审在控制台检查状态
    root.SWBApp = {store, channel, views};
  }

  if (root.document) {
    if (root.document.readyState === 'loading') {
      root.document.addEventListener('DOMContentLoaded', boot);
    } else {
      boot();
    }
  }

  return {registerServiceWorker, boot};
});

/* 视图层装配入口：组合 common / feedback / pipeline / library / run 子模块。
 * 不承载业务规则；所有状态变更都经由 store/orchestrator/exporter。
 * 子模块见：views-common.js、views-feedback.js、views-pipeline.js、
 * views-library.js、views-run.js。 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SWB = root.SWB || {};
  root.SWB.views = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function dep(name, file) {
    const G = (typeof globalThis !== 'undefined' && globalThis.SWB) || {};
    if (G[name]) return G[name];
    return typeof require === 'function' ? require('./' + file) : null;
  }
  const common = dep('viewsCommon', 'views-common.js');
  const feedbackMod = dep('viewsFeedback', 'views-feedback.js');
  const pipelineMod = dep('viewsPipeline', 'views-pipeline.js');
  const libraryMod = dep('viewsLibrary', 'views-library.js');
  const editorMod = dep('viewsEditor', 'views-editor.js');
  const controlMod = dep('viewsRunControl', 'views-runcontrol.js');
  const runMod = dep('viewsRun', 'views-run.js');

  function createViews(services) {
    const ctx = common.createContext(services);
    const {store, $, $$} = ctx;

    feedbackMod.createFeedback(ctx);
    const pipeline = pipelineMod.createPipeline(ctx);
    const library = libraryMod.createLibrary(ctx);
    const editor = editorMod.createEditor(ctx);
    const control = controlMod.createRunControl(ctx);
    ctx.ui = {editor, control};
    const run = runMod.createRun(ctx);

    Object.assign(ctx.render, {
      banner: pipeline.renderBanner,
      pipeline: pipeline.renderPipeline,
      nodePanel: pipeline.renderNodePanel,
      library: library.renderLibrary,
      run: run.renderRun,
    });

    function showView(name) {
      store.state.view = name;
      ['pipeline', 'library', 'run'].forEach((v) => {
        const el = $('#view-' + v);
        if (el) el.classList.toggle('hidden', v !== name);
      });
      $$('.nav-btn[data-view]').forEach((b) => {
        const active = b.dataset.view === name;
        b.classList.toggle('active', active);
        b.setAttribute('aria-current', active ? 'page' : 'false');
      });
      if (name === 'library') ctx.render.library();
      if (name === 'run') ctx.render.run();
      if (name === 'pipeline') ctx.render.pipeline();
    }

    ctx.actions.showView = showView;
    ctx.actions.openEditor = editor.openEditor;

    return {
      showView,
      renderPipeline: pipeline.renderPipeline,
      renderLibrary: library.renderLibrary,
      renderRun: run.renderRun,
      renderBanner: pipeline.renderBanner,
      bindEvents: run.bindEvents,
      refreshAll: run.refreshAll,
      handleFiles: run.handleFiles,
      toast: ctx.actions.toast,
    };
  }

  return {createViews, esc: common.esc};
});

/* 运行控制子模块：启动/取消流水线、通道配置弹窗。 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SWB = root.SWB || {};
  root.SWB.viewsRunControl = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function createRunControl(ctx) {
    const {store, channel, orchestrator, $, actions, render, state} = ctx;

    async function runPipelineUI(forceAssemble) {
      if (store.state.busy) return;
      const brief = ($('#brief').value || '').trim();
      if (!brief) { actions.toast('先写一句创意，再开始拆解', 'error'); $('#brief').focus(); return; }
      const inputs = {
        brief,
        style: $('#pStyle').value,
        ratio: $('#pRatio').value,
        duration: Number($('#pDuration').value) || 60,
        sceneCount: Number($('#pScenes').value) || 7,
      };
      store.persist();

      state.abortController = new AbortController();
      store.state.busy = true;
      $('#runBtn').disabled = true;
      $('#cancelRunBtn').disabled = false;
      actions.showView('run');

      try {
        await orchestrator.runPipeline(store, {
          mode: forceAssemble ? 'assemble' : (store.channelReady() ? 'live' : 'assemble'),
          inputs,
          channel,
          signal: state.abortController.signal,
          onStep: () => render.run(),
        });
      } finally {
        store.state.busy = false;
        $('#runBtn').disabled = false;
        $('#cancelRunBtn').disabled = true;
        state.abortController = null;
        store.persist(); render.pipeline(); render.run();
      }
      const run = store.state.run;
      actions.toast(run && run.mode === 'live' ? '全流程已跑完' : '提示词已按节点装配完成');
    }

    function cancelRun() {
      if (state.abortController) state.abortController.abort();
      actions.toast('已请求取消当前运行');
    }

    function openChannelDialog() {
      $('#chBase').value = store.state.channel.base_url;
      $('#chModel').value = store.state.channel.model;
      $('#chKey').value = store.state.channel.api_key;
      $('#chNote').textContent = store.channelReady() ? '当前已配置，一键拆解会真实调用。' : '当前未配置，一键拆解按模板在本地装配。';
      $('#channelDialog').showModal();
    }

    return {runPipelineUI, cancelRun, openChannelDialog};
  }

  return {createRunControl};
});

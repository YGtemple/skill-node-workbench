/* 运行结果视图、文件导入与汇总事件绑定；编辑器/运行控制拆到
 * views-editor.js、views-runcontrol.js，经 ctx.ui 互调。 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SWB = root.SWB || {};
  root.SWB.viewsRun = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  async function inflateRawBrowser(bytes) {
    if (typeof DecompressionStream === 'undefined') {
      return Promise.reject(new Error('当前浏览器不支持 zip 解压，请改为上传 .md 或 .json'));
    }
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  function createRun(ctx) {
    const {store, orchestrator, channel, importer, exporter, doc, $, $$, esc, deps, actions, render, state} = ctx;
    const editor = ctx.ui && ctx.ui.editor || {};
    const control = ctx.ui && ctx.ui.control || {};

    /* ---------- 上手引导 ---------- */
    const GUIDE_FLAG = 'skill-node-workbench.guide-seen';
    function guideStorage() {
      const win = doc.defaultView || (typeof window !== 'undefined' ? window : null);
      return win && win.localStorage ? win.localStorage : null;
    }
    function openGuide() {
      const dlg = $('#guideDialog');
      if (!dlg || typeof dlg.showModal !== 'function') return;
      try { dlg.showModal(); } catch { dlg.open = true; }
    }
    function closeGuide() {
      const dlg = $('#guideDialog');
      if (dlg) { try { if (dlg.open) dlg.close(); } catch { dlg.open = false; } }
      const s = guideStorage();
      if (s) { try { s.setItem(GUIDE_FLAG, '1'); } catch { /* 存储不可用不影响使用 */ } }
    }

    /* ---------- 结果 ---------- */
    function renderRun() {
      const run = store.state.run;
      if (!run) {
        $('#runSummary').textContent = '还没有运行记录。回到流水线编排，写一句创意后点「一键拆解」。';
        $('#runSteps').innerHTML = `<div class="empty-box">还没有拆解记录</div>`;
        return;
      }
      const sum = orchestrator.summarize(run);
      $('#runSummary').textContent = `${run.mode === 'live' ? '模型通道执行' : '本地装配'} · 节点 ${sum.steps}/${sum.total} · ${run.mode === 'live' ? `有产出 ${sum.ok}` : `提示词已装配 ${sum.done}`} · 异常 ${sum.failed} · ${String(run.brief || '').slice(0, 40)}`;

      $('#runSteps').innerHTML = run.steps.map((s, i) => {
        const stateText = s.error ? '异常' : (s.output ? '已完成' : (s.prompt ? (run.mode === 'live' ? '待执行' : '已装配') : '未执行'));
        return `<div class="step ${s.error ? 'warn' : ''}">
          <div class="step-head"><span class="idx" aria-hidden="true">${String(i + 1).padStart(2, '0')}</span>
            <strong>${esc(s.nodeName)}</strong>
            <span class="chip">${esc(s.skill ? s.skill.name + ' · v' + s.skill.version : '未绑定技能')}</span>
            <span class="state">${stateText}</span></div>
          <div class="step-body ${s.output ? '' : 'single'}">
            <div class="col"><b>装配后的提示词</b><pre>${esc(s.system ? s.system + '\n\n' : '')}${esc(s.prompt || '（无模板）')}</pre></div>
            ${s.output ? `<div class="col"><b>节点产出</b><pre>${esc(s.output)}</pre></div>` : (s.error ? `<div class="col"><b>异常</b><pre>${esc(s.error)}</pre></div>` : '')}
          </div></div>`;
      }).join('');
    }

    /* ---------- 文件导入 ---------- */
    async function handleFiles(fileList) {
      const summary = await importer.importFiles(store, fileList, {
        confirm: async (exist, incoming) => actions.askConfirm(`已存在同 id 技能「${exist.name}」，用上传的版本替换？`, '替换'),
        inflateRaw: inflateRawBrowser,
        importPack: (data) => exporter.importPack(data),
      });
      if (summary.errors.length) summary.errors.forEach((e) => actions.toast(`${e.name}：${e.message}`, 'error'));
      if (summary.packs.length) {
        const restored = exporter.restoreRunFromPack(summary.packs[0].pack);
        store.setRun(restored);
        actions.showView('run');
        actions.toast(`已读取任务包 ${summary.packs.length} 个（${restored.steps.length} 步）`);
      }
      if (summary.added.length) {
        store.persist(); render.library(); render.pipeline();
        actions.toast(`已载入 ${summary.added.length} 个技能`);
      }
    }

    function bindEvents() {
      $$('.nav-btn[data-view]').forEach((b) => { b.onclick = () => actions.showView(b.dataset.view); });

      const ver = $('#appVersion');
      if (ver) ver.textContent = 'v' + deps.config.APP_VERSION;

      const guideBtn = $('#guideBtn');
      if (guideBtn) guideBtn.onclick = openGuide;
      const guideClose = $('#guideClose');
      if (guideClose) guideClose.onclick = closeGuide;
      const guideOk = $('#guideOk');
      if (guideOk) guideOk.onclick = closeGuide;
      const guideStore = guideStorage();
      let guideSeen = false;
      if (guideStore) { try { guideSeen = guideStore.getItem(GUIDE_FLAG) === '1'; } catch { /* 忽略 */ } }
      if (!guideSeen) openGuide();

      $('#brief').value = store.state.brief;
      $('#pStyle').value = store.state.params.style;
      $('#pRatio').value = store.state.params.ratio;
      $('#pDuration').value = store.state.params.duration;
      $('#pScenes').value = store.state.params.sceneCount;

      $('#brief').oninput = (e) => { store.state.brief = e.target.value; store.persist(); render.pipeline(); };
      $('#pStyle').onchange = (e) => { store.state.params.style = e.target.value; store.persist(); render.pipeline(); };
      $('#pRatio').onchange = (e) => { store.state.params.ratio = e.target.value; store.persist(); render.pipeline(); };
      $('#pDuration').oninput = (e) => { store.state.params.duration = Number(e.target.value) || 60; store.persist(); render.pipeline(); };
      $('#pScenes').oninput = (e) => { store.state.params.sceneCount = Number(e.target.value) || 7; store.persist(); render.pipeline(); };

      $('#runBtn').onclick = () => control.runPipelineUI(false);
      $('#assembleBtn').onclick = () => control.runPipelineUI(true);
      $('#cancelRunBtn').onclick = control.cancelRun;
      $('#packBtn').onclick = () => {
        const pack = exporter.buildPack(store);
        actions.downloadText(exporter.packToJSON(pack), `任务包-${new Date().toISOString().slice(0, 10)}.json`, 'application/json;charset=utf-8');
        actions.toast('任务包已导出');
      };
      $('#copyAllBtn').onclick = () => {
        if (!store.state.run) return actions.toast('还没有拆解结果');
        actions.copyText(store.state.run.steps.map((s) => `【${s.nodeName}】\n${(s.system ? s.system + '\n\n' : '') + (s.prompt || '')}`).join('\n\n———\n\n'), '全部提示词已复制');
      };
      $('#downloadRunBtn').onclick = () => $('#packBtn').click();

      $('#restoreBtn').onclick = async () => {
        const yes = await actions.askConfirm('恢复内置技能会重新载入全部内置技能，已上传的技能保留。继续？', '恢复');
        if (!yes) return;
        store.restoreBuiltin(); store.persist(); render.library(); render.pipeline(); actions.toast('内置技能已恢复');
      };
      $('#exportAllBtn').onclick = () => {
        actions.downloadText(exporter.collectionToJSON(store), '技能集合.json', 'application/json;charset=utf-8');
        actions.toast('全部技能与绑定关系已导出（不含密钥）');
      };

      $('#libNodeFilter').onchange = render.library;
      $('#libSearch').oninput = render.library;
      $('#libNodeFilter').innerHTML = '<option value="">所有节点</option>' +
        deps.config.SKILL_NODES.map((n) => `<option value="${n.id}">${n.name}</option>`).join('');

      const zone = $('#dropZone');
      const input = $('#fileInput');
      zone.onclick = () => input.click();
      input.onclick = (e) => e.stopPropagation();
      input.onchange = (e) => { handleFiles(e.target.files); input.value = ''; };
      ['dragenter', 'dragover'].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.add('drag'); }));
      ['dragleave', 'drop'].forEach((ev) => zone.addEventListener(ev, (e) => { e.preventDefault(); zone.classList.remove('drag'); }));
      zone.addEventListener('drop', (e) => { if (e.dataTransfer && e.dataTransfer.files) handleFiles(e.dataTransfer.files); });

      $('#editSave').onclick = editor.saveEditor;
      $('#editCancel').onclick = () => $('#editDialog').close();
      $('#editClose').onclick = () => $('#editDialog').close();

      $('#channelBtn').onclick = control.openChannelDialog;
      $('#channelClose').onclick = () => $('#channelDialog').close();
      $('#chSave').onclick = () => {
        store.setChannel({base_url: $('#chBase').value, model: $('#chModel').value, api_key: $('#chKey').value});
        store.persist(); $('#channelDialog').close(); render.pipeline();
        actions.toast(store.channelReady() ? '模型通道已保存' : '通道信息不完整，仍按本地装配');
      };
      $('#chClear').onclick = () => {
        store.clearChannel();
        $('#chBase').value = ''; $('#chModel').value = ''; $('#chKey').value = '';
        store.persist(); render.pipeline(); actions.toast('通道已清除');
      };
      $('#chTest').onclick = async () => {
        const cfg = {base_url: $('#chBase').value.trim(), model: $('#chModel').value.trim(), api_key: $('#chKey').value.trim()};
        const check = channel.validateConfig(cfg);
        if (!check.ok) { $('#chNote').textContent = check.errors.join('；'); return; }
        $('#chNote').textContent = '正在测试…';
        const res = await channel.testConnection(cfg, state.abortController ? state.abortController.signal : null);
        $('#chNote').textContent = res.message;
      };
    }

    function refreshAll() { render.pipeline(); render.library(); render.run(); }

    return {renderRun, handleFiles, bindEvents, refreshAll};
  }

  return {createRun, inflateRawBrowser};
});

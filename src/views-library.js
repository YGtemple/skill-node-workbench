/* 技能库视图：卡片网格、节点/关键词筛选，以及绑定/预览/编辑/导出/删除动作。 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SWB = root.SWB || {};
  root.SWB.viewsLibrary = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function createLibrary(ctx) {
    const {store, orchestrator, exporter, $, $$, esc, deps, actions, render} = ctx;
    const {config} = deps;

    function renderLibrary() {
      const filterNode = $('#libNodeFilter').value;
      const keyword = $('#libSearch').value;
      const list = orchestrator.libraryFilter(store.state.skills, store.state.bindings, filterNode, keyword);

      $('#bannerTitle').textContent = '技能库';
      $('#bannerText').textContent = `共 ${store.state.skills.length} 个技能，可用 .md 单文件、.zip 技能包或 .json 集合上传。`;
      $('#bannerMeta').textContent = `${store.state.skills.length} 个技能`;

      $('#skillGrid').innerHTML = list.length ? list.map((s) => {
        const boundHere = (store.state.bindings[s.node] || []).includes(s.id);
        const nodeLabel = s.node === 'any' ? '任意节点' : (config.NODE_MAP[s.node] ? config.NODE_MAP[s.node].name : s.node);
        return `<div class="skill-card">
          <div class="top"><h3>${esc(s.name)}</h3><div class="badges">
            <span class="badge node">${esc(nodeLabel)}</span>
            <span class="badge kind">${esc(s.kind)}</span>
            <span class="badge ${s.origin === 'builtin' ? 'builtin' : 'custom'}">${s.origin === 'builtin' ? '内置' : '上传'}</span>
          </div></div>
          <div class="sum">${esc(s.summary || '暂无说明')}</div>
          <div class="tagline">v${esc(s.version)} · ${esc(s.id)}${(s.tags || []).length ? ' · ' + esc(s.tags.join(' / ')) : ''}</div>
          <div class="ops">
            <button class="mini" data-lib="bind" data-id="${esc(s.id)}">${boundHere ? '取消绑定' : '绑定到节点'}</button>
            <button class="mini" data-lib="preview" data-id="${esc(s.id)}">查看</button>
            <button class="mini" data-lib="edit" data-id="${esc(s.id)}">编辑</button>
            <button class="mini" data-lib="export" data-id="${esc(s.id)}">导出</button>
            <button class="mini danger" data-lib="del" data-id="${esc(s.id)}">删除</button>
          </div>
        </div>`;
      }).join('') : `<div class="empty-box">没有匹配的技能。上传一个 .md 技能，或换一个筛选条件。</div>`;

      $$('[data-lib]').forEach((el) => { el.onclick = () => libraryAction(el.dataset.lib, el.dataset.id); });
    }

    async function libraryAction(act, id) {
      const s = store.getSkill(id);
      if (!s) return;
      if (act === 'bind') {
        if (s.node === 'any') { actions.toast('这个技能适用于任意节点，请在节点面板里添加'); actions.showView('pipeline'); return; }
        const list = store.state.bindings[s.node] || [];
        if (list.includes(id)) store.unbind(s.node, id); else store.bind(s.node, id);
        store.persist(); render.library(); render.pipeline();
        actions.toast(list.includes(id) ? '已取消绑定' : `已绑定到「${config.NODE_MAP[s.node].name}」`);
        return;
      }
      if (act === 'preview') { store.state.selectedNode = s.node === 'any' ? 'analysis' : s.node; actions.showView('pipeline'); return; }
      if (act === 'edit') { actions.openEditor(s); return; }
      if (act === 'export') {
        actions.downloadText(exporter.skillToMarkdown(s), `${s.id || 'skill'}.md`, 'text/markdown;charset=utf-8');
        actions.toast('技能已导出为 .md'); return;
      }
      if (act === 'del') {
        const yes = await actions.askConfirm(`删除技能「${s.name}」？内置技能可以用“恢复内置技能”找回来。`, '删除');
        if (!yes) return;
        store.removeSkill(id);
        store.persist(); render.library(); render.pipeline(); actions.toast('已删除');
      }
    }

    return {renderLibrary, libraryAction};
  }

  return {createLibrary};
});

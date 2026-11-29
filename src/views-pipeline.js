/* 流水线视图：顶部横幅、节点画布、节点面板与节点内技能排序/解绑/编辑动作。 */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.SWB = root.SWB || {};
  root.SWB.viewsPipeline = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  function createPipeline(ctx) {
    const {store, orchestrator, $, $$, esc, deps, actions, render} = ctx;
    const {config, format} = deps;

    function renderBanner() {
      const boundCount = config.SKILL_NODES.filter((n) => store.boundSkills(n.id).length).length;
      $('#bannerMeta').textContent = `${store.state.skills.length} 个技能 · ${boundCount}/${config.SKILL_NODES.length} 个节点已绑定`;
      $('#modeHint').textContent = store.channelReady() ? '模型通道已配置，一键拆解会真实调用' : '未配置模型通道，按技能模板在本地装配';
      $('#flowMeta').textContent = `${store.state.params.sceneCount} 镜 · ${store.state.params.duration} 秒 · ${store.state.params.ratio}`;
      const notice = store.state.notices[store.state.notices.length - 1];
      if (notice) {
        $('#bannerText').textContent = notice.message;
        $('#bannerTitle').textContent = notice.kind === 'error' ? '需要注意' : '提示';
      } else {
        $('#bannerTitle').textContent = '技能已就绪';
        $('#bannerText').textContent = '每个节点当前绑定的技能在画布上直接可见，点击节点即可更换、排序或解绑。';
      }
    }

    function nodeAction(act, id) {
      const nodeId = store.state.selectedNode;
      if (act === 'unbind') { store.unbind(nodeId, id); actions.toast('已解绑'); }
      else if (act === 'up') { if (store.move(nodeId, id, 'up')) actions.toast('顺序已调整'); }
      else if (act === 'down') { if (store.move(nodeId, id, 'down')) actions.toast('顺序已调整'); }
      else if (act === 'edit') { actions.openEditor(store.getSkill(id)); return; }
      store.persist(); render.pipeline();
    }

    function renderNodePanel() {
      const node = config.NODE_MAP[store.state.selectedNode] || config.NODE_MAP.analysis;
      const bound = store.boundSkills(node.id);
      const opts = orchestrator.libraryFilter(store.state.skills, store.state.bindings, node.id, '')
        .filter((s) => !(store.state.bindings[node.id] || []).includes(s.id));

      if (node.id === 'input') {
        $('#nodePanel').innerHTML = `<div class="node-panel-head"><div><h2>${esc(node.name)}</h2><div class="sub">${esc(node.desc)}</div></div></div>
          <pre>${esc(store.state.brief)}</pre>`;
        return;
      }

      const rows = bound.length ? bound.map((s, i) => `
        <div class="bind-row ${i === 0 ? '' : 'off'}">
          <span class="ord" aria-hidden="true">${i + 1}</span>
          <div><div class="nm">${esc(s.name)}</div><div class="meta">${esc(s.kind)} · v${esc(s.version)} · ${esc(s.summary ? s.summary.slice(0, 46) : '无说明')}</div></div>
          <div class="spacer"></div>
          <div class="ops">
            <button class="mini" data-act="up" data-id="${esc(s.id)}" aria-label="上移 ${esc(s.name)}">上移</button>
            <button class="mini" data-act="down" data-id="${esc(s.id)}" aria-label="下移 ${esc(s.name)}">下移</button>
            <button class="mini danger" data-act="unbind" data-id="${esc(s.id)}" aria-label="解绑 ${esc(s.name)}">解绑</button>
            <button class="mini" data-act="edit" data-id="${esc(s.id)}" aria-label="编辑 ${esc(s.name)}">编辑</button>
          </div>
        </div>`).join('') : `<div class="bind-row off"><div class="nm">未绑定技能</div><div class="meta">这个节点不会产出内容，先添加一个技能</div></div>`;

      const preview = bound[0]
        ? format.renderTemplate([bound[0].system, bound[0].template].filter(Boolean).join('\n\n'), orchestrator.buildVars(store.state, node.id))
        : '先在上方选择技能，这里会显示装配后的完整提示词。';

      $('#nodePanel').innerHTML = `
        <div class="node-panel-head">
          <div><h2>${esc(node.name)}</h2><div class="sub">${esc(node.desc)}</div></div>
          <div class="hint">第 ${config.NODES.findIndex((n) => n.id === node.id)} 步 · 已绑定 ${bound.length} 个技能</div>
        </div>
        <b class="panel-label">节点技能（第一个为当前生效）</b>
        <div class="bind-list">${rows}</div>
        <div class="add-row">
          <select id="addSkill" aria-label="选择要添加的技能">${opts.length ? opts.map((s) => `<option value="${esc(s.id)}">${esc(s.name)} · v${esc(s.version)}</option>`).join('') : '<option value="">该节点暂无可添加技能</option>'}</select>
          <button class="btn small" id="addBindBtn" ${opts.length ? '' : 'disabled'}>添加到此节点</button>
          <button class="btn small" id="goLibraryBtn">去技能库上传</button>
        </div>
        <div class="preview-head"><b class="panel-label">装配预览（含当前参数）</b><button class="btn small" id="copyPreview">复制提示词</button></div>
        <pre id="previewBox">${esc(preview)}</pre>`;

      $$('#nodePanel [data-act]').forEach((el) => {
        el.onclick = () => nodeAction(el.dataset.act, el.dataset.id);
      });
      const addBtn = $('#addBindBtn');
      if (addBtn) addBtn.onclick = () => {
        const id = $('#addSkill').value;
        if (!id) return;
        store.bind(node.id, id);
        store.persist(); render.pipeline(); actions.toast('已绑定到「' + node.name + '」');
      };
      $('#goLibraryBtn').onclick = () => actions.showView('library');
      $('#copyPreview').onclick = () => actions.copyText($('#previewBox').textContent, '提示词已复制');
    }

    function renderPipeline() {
      renderBanner();
      $('#flowNodes').innerHTML = config.NODES.map((n, i) => {
        const bound = store.boundSkills(n.id);
        const isInput = n.id === 'input';
        const skills = isInput ? '流程起点' : (bound.length ? bound[0].name + (bound.length > 1 ? ` +${bound.length - 1}` : '') : '未绑定技能');
        const cls = isInput ? '' : (bound.length ? 'ok' : 'empty warn');
        const active = store.state.selectedNode === n.id ? 'active' : '';
        return `${i ? '<span class="flow-arrow" aria-hidden="true">→</span>' : ''}<button class="flow-node ${cls} ${active}" data-node="${n.id}" aria-pressed="${active ? 'true' : 'false'}">
          <div class="node-top"><span class="node-index">${String(i).padStart(2, '0')}</span><span class="node-dot"></span></div>
          <div class="node-name">${esc(n.name)}</div>
          <div class="node-meta">${esc(skills)}</div></button>`;
      }).join('');

      $$('.flow-node').forEach((el) => {
        el.onclick = () => { store.state.selectedNode = el.dataset.node; render.nodePanel(); render.pipeline(); };
      });
      render.nodePanel();
    }

    return {renderBanner, renderPipeline, renderNodePanel, nodeAction};
  }

  return {createPipeline};
});

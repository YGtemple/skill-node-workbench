/* 视图处理器级回归（jsdom）：运行控制 / 编辑器 / 运行结果与导入事件的
 * 早退、失败、降级与三分支。事件经 DOM 触发，状态仍由 store/orchestrator 持有；
 * 通道与编排以替身注入，测试环境不发起真实网络请求。 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const assert = require('../helpers/assert.js');
const suite = require('../helpers/suite.js');
const {JSDOM} = require('jsdom');
const SWB = require('../helpers/bootstrap.js');

const {
  store, orchestrator, channel, importer, exporter, config, format,
  viewsCommon, viewsFeedback, viewsPipeline, viewsLibrary, viewsEditor,
  viewsRunControl, viewsRun,
} = SWB;

function boot(opts) {
  const html = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8');
  const dom = new JSDOM(html, {url: 'http://localhost/', pretendToBeVisual: true});
  const doc = dom.window.document;
  for (const id of ['confirmDialog', 'editDialog', 'channelDialog', 'guideDialog']) {
    const d = doc.getElementById(id);
    if (d && typeof d.showModal !== 'function') {
      d.showModal = () => { d.open = true; };
      d.close = () => { d.open = false; };
    }
  }
  const st = store.createStore({storage: store.memoryStorage()});
  st.load();
  const chan = channel.createChannel({fetch: async () => { throw new Error('测试环境不发起网络请求'); }});
  const orch = (opts && opts.orchestrator) || orchestrator;
  const ctx = viewsCommon.createContext({
    store: st, orchestrator: orch, channel: chan, importer, exporter,
    dom: {document: doc, navigator: dom.window.navigator},
  });
  viewsFeedback.createFeedback(ctx);
  const pipeline = viewsPipeline.createPipeline(ctx);
  const library = viewsLibrary.createLibrary(ctx);
  const editor = viewsEditor.createEditor(ctx);
  const control = viewsRunControl.createRunControl(ctx);
  ctx.ui = {editor, control};
  const run = viewsRun.createRun(ctx);
  Object.assign(ctx.render, {
    banner: pipeline.renderBanner,
    pipeline: pipeline.renderPipeline,
    nodePanel: pipeline.renderNodePanel,
    library: library.renderLibrary,
    run: run.renderRun,
  });
  const views = {showViews: []};
  ctx.actions.showView = (name) => views.showViews.push(name);
  run.bindEvents();
  return {dom, doc, st, ctx, editor, control, run, chan, views};
}

function fakeRun(mode) {
  return {
    schemaVersion: config.PACK_SCHEMA_VERSION,
    appVersion: config.APP_VERSION,
    mode, brief: '处理器测试创意', params: {},
    startedAt: new Date().toISOString(), finishedAt: null, steps: [], outputs: {},
  };
}

suite.run(async () => {
  /* ---------- 运行控制 ---------- */
  {
    const calls = [];
    const stubOrch = Object.assign({}, orchestrator, {
      runPipeline: async (_store, opts) => {
        const r = fakeRun(opts.mode);
        _store.state.run = r;
        calls.push(opts);
        return r;
      },
    });
    const {doc, st, ctx, control} = boot({orchestrator: stubOrch});

    /* 1. busy 早退：进行中再次点击不进入编排 */
    st.state.busy = true;
    await control.runPipelineUI(false);
    assert.strictEqual(calls.length, 0, 'busy 时应早退，不重复启动编排');
    st.state.busy = false;

    /* 2. 空创意：错误提示并聚焦输入框，不启动编排 */
    doc.getElementById('brief').value = '';
    await control.runPipelineUI(false);
    assert.strictEqual(calls.length, 0, '空创意不应启动编排');
    assert.strictEqual(ctx.actions.toast ? doc.getElementById('toast').dataset.kind : 'error', 'error', '空创意应给出错误提示');
    assert.strictEqual(doc.activeElement, doc.getElementById('brief'), '空创意应聚焦创意输入框');

    /* 3. 本地装配：未配置通道时按 assemble 执行，finally 复位按钮与中断控制器 */
    doc.getElementById('brief').value = '一个测试创意';
    await control.runPipelineUI(false);
    assert.strictEqual(calls[0].mode, 'assemble', '未配置通道应走本地装配');
    assert.strictEqual(st.state.busy, false, '跑完后 busy 应复位');
    assert.strictEqual(doc.getElementById('runBtn').disabled, false, '跑完后启动按钮应可用');
    assert.strictEqual(doc.getElementById('cancelRunBtn').disabled, true, '跑完后取消按钮应禁用');
    assert.strictEqual(ctx.state.abortController, null, '跑完后中断控制器应释放');
    assert.ok(/装配完成/.test(doc.getElementById('toast').textContent), '装配完成应给出提示');

    /* 4. 强制装配：即使通道就绪，显式 assemble 也不调用 live */
    st.setChannel({base_url: 'http://localhost:9', model: 'm', api_key: 'k'});
    await control.runPipelineUI(true);
    assert.strictEqual(calls[calls.length - 1].mode, 'assemble', '显式强制装配应保持 assemble');

    /* 5. 通道就绪：走 live 模式，提示语区分 */
    await control.runPipelineUI(false);
    assert.strictEqual(calls[calls.length - 1].mode, 'live', '通道就绪应走 live');
    assert.ok(/全流程已跑完/.test(doc.getElementById('toast').textContent), 'live 跑完应给出对应提示');

    /* 6. 取消运行：中断信号置位并提示 */
    ctx.state.abortController = new AbortController();
    control.cancelRun();
    assert.strictEqual(ctx.state.abortController.signal.aborted, true, '取消应触发中断信号');
    assert.ok(/已请求取消/.test(doc.getElementById('toast').textContent), '取消应给出提示');

    /* 7. 通道弹窗回填：三字段与就绪说明回填并打开 */
    control.openChannelDialog();
    assert.strictEqual(doc.getElementById('chBase').value, 'http://localhost:9', '弹窗应回填接口地址');
    assert.strictEqual(doc.getElementById('chModel').value, 'm', '弹窗应回填模型名');
    assert.strictEqual(doc.getElementById('chKey').value, 'k', '弹窗应回填密钥');
    assert.ok(/已配置/.test(doc.getElementById('chNote').textContent), '就绪状态应显示已配置说明');
    assert.strictEqual(doc.getElementById('channelDialog').open, true, '通道弹窗应打开');
  }

  /* ---------- 编辑器 ---------- */
  {
    const {doc, st, editor} = boot();
    const skill = st.primarySkill('script');

    /* 8. 空技能早退：不进入编辑态 */
    assert.strictEqual(editor.openEditor(null), undefined, '空技能应直接返回');
    assert.strictEqual(st.state.editing, null, '空技能不应设置编辑态');

    /* 9. 打开编辑：回填标题、序列化正文并打开弹窗 */
    editor.openEditor(skill);
    assert.strictEqual(st.state.editing, skill, '编辑态应记录当前技能');
    assert.ok(doc.getElementById('editTitle').textContent.includes(skill.name), '标题应含技能名');
    assert.ok(doc.getElementById('editText').value.length > 0, '正文应回填序列化结果');
    assert.strictEqual(doc.getElementById('editDialog').open, true, '编辑弹窗应打开');

    /* 10. 校验失败：提示错误，不回写，弹窗保持打开 */
    const before = st.getSkill(skill.id).name;
    doc.getElementById('editText').value = '---\nnode: bogus-node\n---\n\n## 模板\n只有模板，但节点不合法';
    editor.saveEditor();
    assert.ok(/保存失败/.test(doc.getElementById('toast').textContent), '校验失败应提示保存失败');
    assert.strictEqual(doc.getElementById('editDialog').open, true, '校验失败应保持弹窗打开');
    assert.strictEqual(st.getSkill(skill.id).name, before, '校验失败不应回写技能');

    /* 11. 校验通过：回写、关闭弹窗并提示 */
    doc.getElementById('editText').value = format.serializeSkill(skill);
    editor.saveEditor();
    assert.strictEqual(doc.getElementById('editDialog').open, false, '保存成功应关闭弹窗');
    assert.strictEqual(doc.getElementById('toast').textContent, '技能已保存', '保存成功应给出提示');
    assert.ok(st.getSkill(skill.id), '回写后技能仍在库中');
  }

  /* ---------- 运行结果 / 导入 / 事件 ---------- */
  {
    const {doc, st, run, ctx, chan, views, editor, control} = boot();

    /* 12. 空运行：空状态文案与占位盒子 */
    run.renderRun();
    assert.ok(/还没有运行记录/.test(doc.getElementById('runSummary').textContent), '无运行记录应显示空状态文案');
    assert.ok(doc.querySelector('#runSteps .empty-box'), '无运行记录应渲染占位盒子');

    /* 13. 带运行记录：异常步骤与产出步骤分别成列 */
    st.setRun({
      mode: 'assemble', brief: 'b', params: {},
      steps: [
        {node: 'script', nodeName: '剧本', skill: {id: 'x', name: 'n', version: '1.0'}, system: 'S', prompt: 'P', output: '', error: '断网'},
        {node: 'analysis', nodeName: '分析', skill: null, system: '', prompt: '', output: '产出正文', error: ''},
      ],
      outputs: {},
    });
    run.renderRun();
    const steps = doc.querySelectorAll('#runSteps .step');
    assert.strictEqual(steps.length, 2, '应渲染两步运行记录');
    assert.ok(steps[0].classList.contains('warn'), '异常步骤应带 warn 样式');
    assert.ok(/断网/.test(steps[0].textContent), '异常列应展示错误信息');
    assert.ok(/产出正文/.test(steps[1].textContent), '产出列应展示节点产出');

    /* 14. 复制：无结果时守卫提示；有结果时捕获正文 */
    st.clearRun();
    doc.getElementById('copyAllBtn').click();
    assert.strictEqual(doc.getElementById('toast').textContent, '还没有拆解结果', '无结果复制应守卫提示');
    st.setRun({
      mode: 'assemble', brief: 'b', params: {},
      steps: [{node: 'script', nodeName: '剧本', skill: {id: 'x', name: 'n', version: '1.0'}, system: 'S', prompt: 'P', output: 'o', error: ''}],
      outputs: {},
    });
    const copied = [];
    ctx.actions.copyText = (text, msg) => copied.push({text, msg});
    doc.getElementById('copyAllBtn').click();
    assert.strictEqual(copied.length, 1, '有结果复制应调用剪贴板原语');
    assert.ok(copied[0].text.includes('剧本'), '复制正文应含节点名');

    /* 15. 打包与集合导出：捕获下载文本 */
    const downloads = [];
    ctx.actions.downloadText = (text, filename) => downloads.push({text, filename});
    doc.getElementById('packBtn').click();
    assert.ok(/任务包-/.test(downloads[0].filename), '任务包文件名应带前缀');
    const pack = JSON.parse(downloads[0].text);
    assert.strictEqual(pack.kind, 'skill-node-task-pack', '任务包应带集合标识');
    doc.getElementById('exportAllBtn').click();
    assert.ok(/技能集合\.json/.test(downloads[1].filename), '集合导出文件名正确');
    assert.ok(JSON.parse(downloads[1].text).skills, '集合导出应含技能数组');

    /* 15b. 下载本次结果委托任务包导出 */
    doc.getElementById('downloadRunBtn').click();
    assert.ok(/任务包-/.test(downloads[downloads.length - 1].filename), '下载本次结果应委托任务包导出');

    /* 16. 恢复内置：取消不恢复，确认才恢复 */
    let restored = 0;
    const origRestore = st.restoreBuiltin;
    st.restoreBuiltin = () => { restored += 1; origRestore(); };
    ctx.actions.askConfirm = async () => false;
    await doc.getElementById('restoreBtn').click();
    assert.strictEqual(restored, 0, '取消恢复不应重载入内置技能');
    ctx.actions.askConfirm = async () => true;
    await doc.getElementById('restoreBtn').click();
    assert.strictEqual(restored, 1, '确认后应重载入内置技能');

    /* 17. 通道保存 / 清除 */
    doc.getElementById('chBase').value = 'http://localhost:9';
    doc.getElementById('chModel').value = 'model-x';
    doc.getElementById('chKey').value = 'secret-key';
    doc.getElementById('chSave').click();
    assert.strictEqual(st.channelReady(), true, '保存后通道应就绪');
    assert.strictEqual(doc.getElementById('channelDialog').open, false, '保存后通道弹窗应关闭');
    doc.getElementById('chClear').click();
    assert.strictEqual(st.channelReady(), false, '清除后通道应未就绪');
    assert.strictEqual(doc.getElementById('chBase').value, '', '清除后输入框应清空');

    /* 17b. 未配置通道弹窗：回填空值与本地装配说明；关闭按钮可关闭 */
    control.openChannelDialog();
    assert.strictEqual(doc.getElementById('chBase').value, '', '清除后弹窗接口地址应为空');
    assert.ok(/未配置/.test(doc.getElementById('chNote').textContent), '未配置应显示本地装配说明');
    doc.getElementById('channelClose').click();
    assert.strictEqual(doc.getElementById('channelDialog').open, false, '通道关闭按钮应关闭弹窗');

    /* 17c. 编辑器取消按钮关闭弹窗 */
    editor.openEditor(st.primarySkill('script'));
    assert.strictEqual(doc.getElementById('editDialog').open, true, '编辑器应打开');
    doc.getElementById('editCancel').click();
    assert.strictEqual(doc.getElementById('editDialog').open, false, '编辑器取消按钮应关闭弹窗');

    /* 18. 通道测试：配置失败回显错误；成功回显测试结果 */
    doc.getElementById('chTest').click();
    assert.ok(doc.getElementById('chNote').textContent.length > 0, '空配置测试应回显校验错误');
    doc.getElementById('chBase').value = 'http://localhost:9';
    doc.getElementById('chModel').value = 'model-x';
    doc.getElementById('chKey').value = 'secret-key';
    chan.testConnection = async () => ({ok: true, message: '连接成功（桩）'});
    doc.getElementById('chTest').click();
    await new Promise((r) => setTimeout(r, 10));
    assert.strictEqual(doc.getElementById('chNote').textContent, '连接成功（桩）', '测试成功应回显结果');

    /* 19. 导航与引导弹窗 */
    doc.querySelector('.nav-btn[data-view="library"]').click();
    assert.ok(views.showViews.includes('library'), '导航按钮应触发视图切换');
    doc.getElementById('guideBtn').click();
    assert.strictEqual(doc.getElementById('guideDialog').open, true, '引导弹窗应打开');
    doc.getElementById('guideOk').click();
    assert.strictEqual(doc.getElementById('guideDialog').open, false, '确认后引导弹窗应关闭');

    /* 20. 参数输入：duration / sceneCount 落入 store */
    doc.getElementById('pDuration').value = '30';
    doc.getElementById('pDuration').oninput({target: doc.getElementById('pDuration')});
    assert.strictEqual(st.state.params.duration, 30, '时长输入应更新参数');
    doc.getElementById('pScenes').value = '12';
    doc.getElementById('pScenes').oninput({target: doc.getElementById('pScenes')});
    assert.strictEqual(st.state.params.sceneCount, 12, '景数输入应更新参数');

    /* 21. 导入：不支持扩展名进入错误分支 */
    await run.handleFiles([{name: 'x.bin', text: 'a'}]);
    assert.ok(/只支持/.test(doc.getElementById('toast').textContent), '不支持类型应给出错误提示');

    /* 22. 导入任务包：还原为只读运行记录 */
    const sourcePack = exporter.buildPack(st);
    await run.handleFiles([{name: 'pack.json', text: exporter.packToJSON(sourcePack)}]);
    assert.strictEqual(st.state.run.restoredFromPack, true, '任务包应还原为运行记录');
    assert.ok(/已读取任务包/.test(doc.getElementById('toast').textContent), '任务包载入应给出提示');

    /* 23. 解压降级：无 DecompressionStream 时拒绝并提示 */
    const DS = globalThis.DecompressionStream;
    delete globalThis.DecompressionStream;
    await assert.rejects(
      () => viewsRun.inflateRawBrowser(new Uint8Array([1, 2, 3])),
      /不支持 zip 解压/,
      '无解压能力应拒绝并提示改用 md/json'
    );
    globalThis.DecompressionStream = DS;
  }

  console.log('通过：运行控制 / 编辑器 / 运行结果与导入处理器回归用例');
});

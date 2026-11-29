/* 视图层自动化测试（jsdom）：首屏渲染、导航切换、节点面板、绑定/解绑、
 * 搜索筛选、上传采纳、结果渲染与用户内容转义。
 * 仅在测试环境使用 jsdom；运行时仍为零第三方依赖的纯静态页面。 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const assert = require('../helpers/assert.js');
const suite = require('../helpers/suite.js');
const {JSDOM} = require('jsdom');
const SWB = require('../helpers/bootstrap.js');

const {store, orchestrator, channel, importer, exporter, config} = SWB;

function bootDom() {
  const html = fs.readFileSync(path.join(__dirname, '..', '..', 'index.html'), 'utf8');
  const dom = new JSDOM(html, {url: 'http://localhost/', pretendToBeVisual: true});
  const st = store.createStore({storage: store.memoryStorage()});
  st.load();
  const views = SWB.views.createViews({
    store: st,
    orchestrator,
    channel: channel.createChannel({fetch: async () => { throw new Error('测试环境不发起网络请求'); }}),
    importer,
    exporter,
    dom: {document: dom.window.document, navigator: dom.window.navigator},
  });
  views.bindEvents();
  views.refreshAll();
  views.showView('pipeline');
  return {dom, doc: dom.window.document, store: st, views};
}

const UPLOAD_MD = `---
id: view-skill
name: 视图测试技能
node: script
kind: text
version: 1.0
---

## 说明
jsdom 上传采纳用例。

## 模板
创意：{{brief}}
`;

suite.run(async () => {
  /* 1. 首屏渲染：10 张技能卡片、9 个流程节点、8/8 绑定横幅、本地装配提示 */
  const {doc, store: st, views} = bootDom();
  assert.strictEqual(doc.querySelectorAll('.skill-card').length, 10, '技能库应渲染 10 张内置卡片');
  assert.strictEqual(doc.querySelectorAll('.flow-node').length, config.NODES.length, '画布应渲染全部流程节点');
  assert.strictEqual(
    doc.getElementById('bannerMeta').textContent,
    `10 个技能 · ${config.SKILL_NODES.length}/${config.SKILL_NODES.length} 个节点已绑定`
  );
  assert.ok(/本地装配/.test(doc.getElementById('modeHint').textContent));

  /* 2. 导航切换：流水线 → 技能库 → 拆解结果，视图显隐与空状态正确 */
  doc.querySelector('.nav-btn[data-view="library"]').click();
  assert.ok(!doc.getElementById('view-library').classList.contains('hidden'), '技能库视图应可见');
  doc.querySelector('.nav-btn[data-view="run"]').click();
  assert.ok(!doc.getElementById('view-run').classList.contains('hidden'), '结果视图应可见');
  assert.ok(/还没有运行记录/.test(doc.getElementById('runSummary').textContent));
  assert.ok(doc.querySelector('#runSteps .empty-box'), '无运行记录时应渲染空状态');

  /* 3. 节点面板：点击剧本节点，面板显示当前绑定技能 */
  doc.querySelector('.nav-btn[data-view="pipeline"]').click();
  const scriptPrimary = st.primarySkill('script');
  doc.querySelector('.flow-node[data-node="script"]').click();
  assert.ok(doc.getElementById('nodePanel').textContent.includes(scriptPrimary.name), '节点面板应显示绑定技能名');

  /* 4. 库内搜索：关键词过滤后卡片数减少，且命中关键词 */
  doc.querySelector('.nav-btn[data-view="library"]').click();
  const search = doc.getElementById('libSearch');
  search.value = '剧本';
  search.oninput();
  const filtered = doc.querySelectorAll('.skill-card');
  assert.ok(filtered.length < 10, '关键词搜索应收窄卡片数量');
  assert.ok(Array.from(filtered).every((c) => /剧本|脚本/.test(c.textContent)), '命中卡片应含关键词');

  /* 5. 库内绑定/解绑：按钮状态与 store 绑定同步往返 */
  const analysisId = st.primarySkill('analysis').id;
  const bindBtn = doc.querySelector(`[data-lib="bind"][data-id="${analysisId}"]`);
  assert.ok(bindBtn, '应存在分析节点技能的绑定按钮');
  assert.ok(/取消绑定/.test(bindBtn.textContent), '已绑定时按钮应为「取消绑定」');
  bindBtn.click();
  assert.ok(!st.state.bindings.analysis.includes(analysisId), '点击后应解绑');
  assert.ok(/绑定到节点/.test(doc.querySelector(`[data-lib="bind"][data-id="${analysisId}"]`).textContent));
  doc.querySelector(`[data-lib="bind"][data-id="${analysisId}"]`).click();
  assert.ok(st.state.bindings.analysis.includes(analysisId), '再次点击应重新绑定');

  /* 6. 上传采纳：Markdown 技能进入技能库并刷新卡片 */
  doc.getElementById('libSearch').value = '';
  doc.getElementById('libSearch').oninput();
  await views.handleFiles([{name: 'view-skill.md', text: UPLOAD_MD}]);
  assert.ok(st.getSkill('view-skill'), '上传的技能应进入 store');
  assert.strictEqual(doc.querySelectorAll('.skill-card').length, 11, '采纳后应渲染 11 张卡片');

  /* 7. 结果渲染：本地装配跑完后，结果视图按节点列出装配步骤 */
  const run = await orchestrator.runPipeline(st, {mode: 'assemble', inputs: {brief: '视图层测试创意', sceneCount: 6, duration: 45, ratio: '9:16'}});
  views.renderRun();
  assert.strictEqual(doc.querySelectorAll('#runSteps .step').length, run.steps.length, '结果步骤数应与流水线一致');
  assert.ok(/本地装配/.test(doc.getElementById('runSummary').textContent));

  /* 8. 用户内容转义：技能名里的 HTML 不得作为活元素注入 */
  const evilMd = UPLOAD_MD
    .replace('view-skill', 'evil-skill')
    .replace('视图测试技能', '<img src=x onerror=alert(1)> 恶意名');
  await views.handleFiles([{name: 'evil.md', text: evilMd}]);
  const gridHtml = doc.getElementById('skillGrid').innerHTML;
  assert.ok(gridHtml.includes('&lt;img'), '技能名中的 < 应被转义');
  assert.strictEqual(doc.querySelector('.skill-card img[onerror]'), null, '不得注入带 onerror 的活标签');

  console.log('通过：视图渲染 / 导航 / 绑定往返 / 搜索 / 上传采纳 / 结果渲染 / 转义用例');
});

/* 长列表压测：合成 300 份技能进入技能库，验证卡片渲染数量正确、关键词筛选收窄；
 * 渲染耗时打印到日志，量级基准以 scripts/measure.js 的 crowd300 数据为准。 */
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
  return {dom, doc: dom.window.document, store: st, views};
}

suite.run(async () => {
  const {doc, store: st, views} = bootDom();
  const baseCount = st.state.skills.length;
  const crowd = Array.from({length: 300}, (_, i) => ({
    id: `crowd300-${i}`, name: `压测技能 ${i} 关键词`, node: config.SKILL_NODE_IDS[i % config.SKILL_NODE_IDS.length],
    kind: 'text', version: '1.0', order: i, tags: ['压测'], summary: `长列表压测条目 ${i}`,
    system: '', template: '{{brief}}', origin: 'uploaded',
  }));
  st.state.skills = st.state.skills.concat(crowd);

  const t0 = process.hrtime.bigint();
  views.renderLibrary();
  const renderMs = Number(process.hrtime.bigint() - t0) / 1e6;
  assert.strictEqual(doc.querySelectorAll('.skill-card').length, baseCount + 300, '300 份压测技能应全部渲染为卡片');

  const search = doc.getElementById('libSearch');
  search.value = '压测技能 299';
  search.oninput();
  const filtered = doc.querySelectorAll('.skill-card');
  assert.ok(filtered.length >= 1 && filtered.length < baseCount + 300, '精确关键词应收窄到命中条目');
  assert.ok(/压测技能 299/.test(filtered[0].textContent), '命中卡片应含关键词');

  console.log(`通过：长列表压测（${baseCount + 300} 卡片渲染 ${renderMs.toFixed(2)}ms，筛选收窄正确）`);
});

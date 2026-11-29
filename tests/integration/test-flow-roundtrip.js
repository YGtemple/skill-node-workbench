/* 关键流程集成测试：载入内置技能 → 装配流水线 → 导出任务包 → 回读校验；
 * 技能集合导出 → 二次导入恢复；live 桩通道产出向下游传递。 */
'use strict';
const assert = require('../helpers/assert.js');
const suite = require('../helpers/suite.js');
const SWB = require('../helpers/bootstrap.js');
const {store, orchestrator, importer, exporter, config} = SWB;

function freshStore() {
  const st = store.createStore({storage: store.memoryStorage()});
  st.load();
  return st;
}

const inputs = {brief: '门机与愚公移山同框', style: '名场面穿越', ratio: '9:16', duration: 45, sceneCount: 6};

suite.run(async () => {
  /* 1. 本地装配全流程 */
  const st = freshStore();
  const run = await orchestrator.runPipeline(st, {mode: 'assemble', inputs});
  assert.strictEqual(run.steps.length, config.SKILL_NODES.length);
  assert.strictEqual(run.brief, inputs.brief);
  assert.strictEqual(run.params.sceneCount, 6);

  /* 2. 任务包导出 → 回读 */
  const pack = exporter.buildPack(st, run);
  const packJson = exporter.packToJSON(pack);
  const imported = exporter.importPack(JSON.parse(packJson));
  assert.ok(imported.ok, (imported.errors || []).join('；'));
  assert.strictEqual(imported.pack.brief, inputs.brief);
  assert.strictEqual(imported.pack.steps.length, run.steps.length);
  for (let i = 0; i < run.steps.length; i += 1) {
    assert.strictEqual(imported.pack.steps[i].node, run.steps[i].node);
  }

  /* 3. 技能集合导出 → 新库导入恢复 */
  const collJson = exporter.collectionToJSON(st);
  const st2 = freshStore();
  const summary = await importer.importFiles(st2, [{name: 'coll.json', text: collJson}], {confirm: async () => true});
  assert.ok(summary.added.length >= 9, `应恢复内置技能，实际 ${summary.added.length}`);
  for (const s of st.state.skills) {
    assert.ok(st2.getSkill(s.id), `技能 ${s.id} 应已恢复`);
  }

  /* 3b. 集合绑定关系往返一致：自定义技能与非默认绑定随集合恢复 */
  st.upsertSkill({id: 'roundtrip-skill', name: '往返技能', node: 'script', kind: 'text', version: '1.0', system: '你是编剧', template: '创意：{{brief}}'});
  st.replaceBindings('script', ['roundtrip-skill']);
  const coll2 = exporter.collectionToJSON(st);
  const stBind = freshStore();
  const _summary3 = await importer.importFiles(stBind, [{name: 'coll2.json', text: coll2}], {confirm: async () => true});
  assert.deepStrictEqual(stBind.state.bindings.script, ['roundtrip-skill']);
  assert.ok(stBind.getSkill('roundtrip-skill'), '自定义技能应随集合恢复');

  /* 3c. 包内指向缺失技能的绑定被跳过并记录 */
  const ghostCollection = JSON.parse(coll2);
  ghostCollection.bindings.analysis = ['ghost-skill-id'];
  const stGhost = freshStore();
  const summary4 = await importer.importFiles(stGhost, [{name: 'ghost.json', text: JSON.stringify(ghostCollection)}], {confirm: async () => true});
  assert.ok(summary4.skipped.some((x) => x.name === 'ghost-skill-id'), '缺失绑定应记入 skipped');
  assert.ok(!(stGhost.state.bindings.analysis || []).includes('ghost-skill-id'));

  /* 4. live 桩通道：上游产出进入下游变量 */
  const replies = ['{"theme":"穿越"}', '剧本正文', '美术提示词', '资产单', '分镜表', '视频提示词', '任务包', '验收清单'];
  let idx = 0;
  const stubChannel = {chat: async () => ({content: replies[idx++] || '继续'})};
  const st3 = freshStore();
  const liveRun = await orchestrator.runPipeline(st3, {mode: 'live', inputs, channel: stubChannel});
  assert.strictEqual(liveRun.mode, 'live');
  const analysisStep = liveRun.steps.find((s) => s.node === 'analysis');
  const scriptStep = liveRun.steps.find((s) => s.node === 'script');
  assert.strictEqual(analysisStep.output, replies[0]);
  assert.ok(scriptStep.prompt.includes(replies[0]), '下游剧本提示词应引用上游分析产出');

  /* 5. 全过程产物不含占位密钥 */
  st.setChannel({base_url: 'https://x/v1', model: 'm', api_key: 'sk-integration-secret'});
  const pack2 = exporter.buildPack(st3);
  assert.ok(!exporter.packToJSON(pack2).includes('sk-integration-secret'));
  assert.ok(!exporter.collectionToJSON(st3).includes('sk-integration-secret'));

  console.log('通过：装配 → 任务包回读 → 集合恢复 → live 下游传递 → 脱敏 全流程');
});

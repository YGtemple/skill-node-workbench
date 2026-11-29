/* 导出单元测试：任务包/集合不含凭据，结构完整，任务包可回读校验。 */
'use strict';
const assert = require('../helpers/assert.js');
const suite = require('../helpers/suite.js');
const SWB = require('../helpers/bootstrap.js');
const {store, exporter, config} = SWB;

function freshStore() {
  const st = store.createStore({storage: store.memoryStorage()});
  st.load();
  return st;
}

suite.run(async () => {
  const st = freshStore();
  st.setChannel({base_url: 'https://x/v1', model: 'm', api_key: 'sk-private-key-9999'});
  st.state.brief = '导出测试创意';

  /* 1. 任务包不含通道密钥 */
  const pack = exporter.buildPack(st);
  const packJson = exporter.packToJSON(pack);
  assert.ok(!packJson.includes('sk-private-key-9999'), '任务包不得携带 API Key');
  assert.strictEqual(pack.kind, 'skill-node-task-pack');
  assert.strictEqual(pack.steps.length, config.SKILL_NODES.length);
  assert.ok(Array.isArray(pack.skills) && pack.skills.length >= 9);
  for (const step of pack.steps) {
    assert.ok(config.NODE_MAP[step.node] || step.node === 'input');
    assert.ok('prompt' in step && 'output' in step && 'error' in step);
  }

  /* 2. 技能集合不含通道字段 */
  const collection = exporter.buildSkillCollection(st);
  const collJson = exporter.collectionToJSON(st);
  assert.ok(!collJson.includes('sk-private-key-9999'));
  assert.ok(!('channel' in collection));
  assert.ok(Array.isArray(collection.skills));
  assert.ok(collection.bindings);

  /* 3. 任务包回读：结构校验通过，步数一致 */
  const imported = exporter.importPack(pack);
  assert.ok(imported.ok, (imported.errors || []).join('；'));
  assert.strictEqual(imported.pack.steps.length, pack.steps.length);

  /* 4. 非法任务包被拒 */
  const bad = exporter.importPack({steps: 'nope'});
  assert.ok(!bad.ok);

  /* 5. 任务包可还原为只读运行记录，且不含通道字段 */
  const restored = exporter.restoreRunFromPack(imported.pack);
  assert.strictEqual(restored.steps.length, imported.pack.steps.length);
  assert.strictEqual(restored.mode, pack.mode);
  assert.ok(!('channel' in restored));

  /* 6. 单技能 Markdown 包含 id 与名称 */
  const skill = st.primarySkill('analysis');
  const md = exporter.skillToMarkdown(skill);
  assert.ok(md.includes(skill.id));
  assert.ok(md.includes(skill.name));

  console.log('通过：导出脱敏 / 结构 / 回读校验 / Markdown 用例');
});

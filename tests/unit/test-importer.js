/* 导入单元测试：md / json 集合 / zip / 任务包识别、同 id 替换确认、非法文件记录错误。 */
'use strict';
const assert = require('../helpers/assert.js');
const suite = require('../helpers/suite.js');
const zlib = require('node:zlib');
const SWB = require('../helpers/bootstrap.js');
const {store, importer, exporter} = SWB;
const {makeZip} = require('../helpers/zip.js');

function freshStore() {
  const st = store.createStore({storage: store.memoryStorage()});
  st.load();
  return st;
}

const MD = `---
id: imp-test
name: 导入测试技能
node: script
kind: text
---

## 说明
测试导入。

## 模板
创意：{{brief}}
`;

const inflate = (raw) => zlib.inflateRawSync(Buffer.from(raw));

suite.run(async () => {
  /* 1. md 单文件导入成功 */
  const st = freshStore();
  let summary = await importer.importFiles(st, [{name: 'a.md', text: MD}], {confirm: async () => true, inflateRaw: inflate});
  assert.strictEqual(summary.added.length, 1);
  assert.ok(st.getSkill('imp-test'));

  /* 2. 无模板/系统段落的 md 记为错误 */
  summary = await importer.importFiles(st, [{name: 'b.md', text: '# 只有标题'}], {confirm: async () => true, inflateRaw: inflate});
  assert.strictEqual(summary.added.length, 0);
  assert.ok(summary.errors.length >= 1);

  /* 3. json 技能集合导入 */
  const st2 = freshStore();
  const collection = {version: '2.0', skills: [{id: 'json-skill', name: 'JSON 技能', node: 'analysis', template: '{{brief}}'}]};
  summary = await importer.importFiles(st2, [{name: 'coll.json', text: JSON.stringify(collection)}], {confirm: async () => true, inflateRaw: inflate});
  assert.strictEqual(summary.added.length, 1);
  assert.ok(st2.getSkill('json-skill'));

  /* 3b. 集合 bindings 逐字段校验：合法回写，非法节点/类型记入 errors */
  const collBind = {
    version: '2.0',
    skills: [{id: 'bind-skill', name: '绑定技能', node: 'analysis', template: '{{brief}}'}],
    bindings: {analysis: ['bind-skill'], ghost: ['x'], script: 'not-array'},
  };
  summary = await importer.importFiles(st2, [{name: 'coll-bind.json', text: JSON.stringify(collBind)}], {confirm: async () => true, inflateRaw: inflate});
  assert.deepStrictEqual(st2.state.bindings.analysis, ['bind-skill'], '合法绑定应回写');
  assert.ok(summary.errors.some((e) => /ghost/.test(e.message)), '未知节点应记入错误摘要');
  assert.ok(summary.errors.some((e) => /script/.test(e.message)), '非数组绑定应记入错误摘要');

  /* 4. json 任务包走 pack 导入分支，不被当成技能集合 */
  const pack = exporter.buildPack(st2);
  summary = await importer.importFiles(st2, [{name: 'pack.json', text: JSON.stringify(pack)}], {
    confirm: async () => true, inflateRaw: inflate, importPack: (d) => exporter.importPack(d),
  });
  assert.strictEqual(summary.packs.length, 1);
  assert.strictEqual(summary.packs[0].pack.steps.length, SWB.config.SKILL_NODES.length);

  /* 5. zip 技能包两种压缩方式 */
  for (const method of ['store', 'deflate']) {
    const stZ = freshStore();
    const bytes = makeZip([{name: 'x/imp-zip.md', text: MD}], method);
    summary = await importer.importFiles(stZ, [{name: 'bundle.zip', bytes}], {confirm: async () => true, inflateRaw: inflate});
    assert.strictEqual(summary.added.length, 1, `${method} zip 应导入 1 个技能`);
  }

  /* 6. 同 id 替换：用户拒绝则跳过 */
  const st3 = freshStore();
  await importer.importFiles(st3, [{name: 'a.md', text: MD}], {confirm: async () => true, inflateRaw: inflate});
  const modified = MD.replace('导入测试技能', '被替换的技能');
  summary = await importer.importFiles(st3, [{name: 'a2.md', text: modified}], {confirm: async () => false, inflateRaw: inflate});
  assert.strictEqual(st3.getSkill('imp-test').name, '导入测试技能');

  /* 7. 不支持的扩展名记错误 */
  summary = await importer.importFiles(st3, [{name: 'x.exe', text: ''}], {confirm: async () => true, inflateRaw: inflate});
  assert.ok(summary.errors.length >= 1);

  /* 8. 浏览器 File 形状：text 是异步方法（非字符串），md 与 json 都应调用方法取文本 */
  const st4 = freshStore();
  const mdMethod = {name: 'method.md', text: async () => MD};
  summary = await importer.importFiles(st4, [mdMethod], {confirm: async () => true, inflateRaw: inflate});
  assert.strictEqual(summary.added.length, 1, 'text 为方法的 md 应导入');
  assert.ok(st4.getSkill('imp-test'));
  const collMethod = {name: 'method-coll.json', text: async () => JSON.stringify(collection)};
  summary = await importer.importFiles(st4, [collMethod], {confirm: async () => true, inflateRaw: inflate});
  assert.ok(summary.added.some((s) => s.id === 'json-skill'), 'text 为方法的 json 集合应导入');
  assert.strictEqual(summary.errors.length, 0, '方法式 text 不应产生解析错误');

  console.log('通过：导入 md/json/zip/pack / 替换确认 / 错误记录用例');
});

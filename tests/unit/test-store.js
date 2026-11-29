/* store 单元测试：默认载入、持久化往返、损坏/脏数据兜底、绑定清理、通道状态。 */
'use strict';
const assert = require('../helpers/assert.js');
const SWB = require('../helpers/bootstrap.js');
const {store, config} = SWB;

function freshStore(mem) {
  return store.createStore({storage: mem || store.memoryStorage()});
}

/* 1. 内置技能默认载入，并为每个技能节点绑定首个技能 */
const mem = store.memoryStorage();
const st = freshStore(mem);
st.load();
assert.ok(st.state.skills.length >= 9, '应载入内置技能');
for (const node of config.SKILL_NODES) {
  assert.ok(st.boundSkills(node.id).length >= 0, '绑定列表存在');
}
const analysisPrimary = st.primarySkill('analysis');
assert.ok(analysisPrimary, 'analysis 节点应有默认技能');

/* 2. 持久化往返 */
st.state.brief = '测试创意 · 往返';
st.state.brief = '测试创意 · 往返';
st.state.params.sceneCount = 9;
st.setChannel({base_url: 'https://example.com/v1', model: 'm', api_key: 'k'});
st.persist();

const st2 = freshStore(mem);
st2.load();
assert.strictEqual(st2.state.brief, '测试创意 · 往返');
assert.strictEqual(st2.state.params.sceneCount, 9);
assert.strictEqual(st2.state.channel.model, 'm');
assert.ok(st2.channelReady());

/* 3. 损坏 JSON 兜底为默认状态，不抛崩 */
mem.setItem(config.STORAGE_KEY, '{not-json');
const st3 = freshStore(mem);
st3.load();
assert.ok(st3.state.skills.length >= 9);
assert.ok(st3.state.notices.some((n) => /损坏/.test(n.message)));

/* 4. 脏技能被校验丢弃，绑定清理指向已删技能的引用 */
mem.setItem(config.STORAGE_KEY, JSON.stringify({
  skills: [{id: 'bad', name: '', node: 'ghost', template: 't'}],
  bindings: {script: ['missing-id']},
}));
const st4 = freshStore(mem);
st4.load();
assert.ok(!st4.state.skills.some((s) => s.id === 'bad'));
assert.deepStrictEqual(st4.state.bindings.script, []);

/* 5. upsert 校验失败不落库；removeSkill 同步清绑定 */
const before = st4.state.skills.length;
const res = st4.upsertSkill({id: 'x y', name: '非法', node: 'script', template: 't'});
assert.ok(!res.ok);
assert.strictEqual(st4.state.skills.length, before);

const ok = st4.upsertSkill({id: 'custom-test', name: '自定义技能', node: 'script', template: '## 模板\n{{brief}}'});
assert.ok(ok.ok);
st4.bind('script', 'custom-test');
assert.ok(st4.state.bindings.script.includes('custom-test'));
st4.removeSkill('custom-test');
assert.ok(!st4.state.bindings.script.includes('custom-test'));

/* 6. replaceBindings 类型/节点硬校验，非法返回 invalid，缺失记 missing */
const rbBadNode = st4.replaceBindings('ghost', ['x']);
assert.ok(!rbBadNode.ok && rbBadNode.invalid.length);
const rbBadType = st4.replaceBindings('script', 'nope');
assert.ok(!rbBadType.ok && rbBadType.invalid.length);
const rb = st4.replaceBindings('script', ['custom-test', 123, '', 'custom-test']);
assert.ok(rb.ok);
assert.deepStrictEqual(rb.missing, ['custom-test'], '非字符串/空串被过滤，重复项去重，已删除技能记缺失');
assert.deepStrictEqual(st4.state.bindings.script, []);

/* 7. 清除通道 */
st4.clearChannel();
assert.ok(!st4.channelReady());

console.log('通过：store 载入 / 持久化 / 兜底 / 绑定清理 / 通道用例');

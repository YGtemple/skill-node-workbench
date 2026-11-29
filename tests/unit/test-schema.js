/* schema 单元测试：技能校验、集合/任务包校验、敏感字段剥离。 */
'use strict';
const assert = require('../helpers/assert.js');
const SWB = require('../helpers/bootstrap.js');
const {schema, format, catalog} = SWB;

const valid = format.parseSkillMd(catalog.BUILTIN_SKILL_MD[0], 't');

/* 合法技能通过 */
let check = schema.validateSkill(valid);
assert.ok(check.ok, `合法技能应通过：${check.errors.join('；')}`);
assert.ok(check.skill.id);

/* 缺名称 / 非法节点 / 缺段落 报错 */
assert.ok(!schema.validateSkill(Object.assign({}, valid, {name: ''})).ok);
assert.ok(!schema.validateSkill(Object.assign({}, valid, {node: 'hacker'})).ok);
assert.ok(!schema.validateSkill(Object.assign({}, valid, {template: '', system: ''})).ok);

/* id 非法字符报错 */
assert.ok(!schema.validateSkill(Object.assign({}, valid, {id: 'Bad ID!'})).ok);

/* 未知占位符给警告但不判失败 */
const withUnknown = Object.assign({}, valid, {template: '{{unknownVar}} 正文'});
check = schema.validateSkill(withUnknown);
assert.ok(check.ok);
assert.ok(check.warnings.some((w) => w.includes('unknownVar')));

/* 集合校验 */
assert.ok(schema.validateCollection({skills: []}).ok);
assert.ok(!schema.validateCollection({}).ok);
assert.ok(!schema.validateCollection('nope').ok);

/* bindings 逐字段校验：白名单节点 / 字符串数组 / 非空 / 去重保序 */
const bOk = schema.validateBindings({script: ['a', 'a', ' b ']});
assert.ok(bOk.ok, `合法绑定应通过：${bOk.errors.join('；')}`);
assert.deepStrictEqual(bOk.normalized.script, ['a', 'b'], '去重保序并去首尾空白');
const bBadNode = schema.validateBindings({ghost: ['a']});
assert.ok(!bBadNode.ok, '未知节点应判失败');
const bBadType = schema.validateBindings({script: 'not-array'});
assert.ok(!bBadType.ok, '非数组应判失败');
const bBadItem = schema.validateBindings({script: [123, '', '  ']});
assert.ok(!bBadItem.ok, '非字符串/空串 id 应判失败');
assert.deepStrictEqual(bBadItem.normalized.script, []);
assert.ok(schema.validateBindings(null).ok, '缺失 bindings 视为合法空对象');

/* 任务包校验 */
assert.ok(schema.validatePack({steps: [{node: 'script'}]}).ok);
assert.ok(!schema.validatePack({steps: 'x'}).ok);
assert.ok(!schema.validatePack({steps: [{node: 'ghost'}]}).ok);

/* 敏感字段被剥离 */
const leaked = schema.redactSecrets({
  name: 'x', api_key: 'sk-secret-1234', nested: {token: 'abc', keep: 1},
  list: [{password: 'p', v: 2}], authorization: 'Bearer x',
});
assert.strictEqual(leaked.api_key, undefined);
assert.strictEqual(leaked.nested.token, undefined);
assert.strictEqual(leaked.nested.keep, 1);
assert.strictEqual(leaked.list[0].password, undefined);
assert.strictEqual(leaked.list[0].v, 2);
assert.strictEqual(leaked.authorization, undefined);

/* looksLikePack 区分集合与任务包 */
assert.ok(schema.looksLikePack({steps: []}));
assert.ok(!schema.looksLikePack({skills: []}));

console.log('通过：schema 校验 / 警告 / 凭据剥离用例');

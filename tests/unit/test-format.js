/* 格式层单元测试：解析、序列化往返、模板渲染、占位符、ZIP 读取。 */
'use strict';
const assert = require('../helpers/assert.js');
const suite = require('../helpers/suite.js');
const zlib = require('node:zlib');
const SWB = require('../helpers/bootstrap.js');
const {format, catalog, config} = SWB;

/* 1. 内置技能可解析且字段合法 */
const mdList = catalog.BUILTIN_SKILL_MD;
assert.ok(mdList.length >= 9, `内置技能数量不足：${mdList.length}`);
const parsed = mdList.map((md, i) => format.parseSkillMd(md, '内置' + i));
for (const s of parsed) {
  assert.ok(s.id, `技能缺少 id：${s.name}`);
  assert.ok(s.name, `技能缺少名称：${s.id}`);
  assert.ok(config.ALLOWED_NODES.includes(s.node), `${s.id} 的 node 不合法：${s.node}`);
  assert.ok(s.template || s.system, `${s.id} 没有模板/系统段落`);
}
const ids = new Set(parsed.map((s) => s.id));
assert.strictEqual(ids.size, parsed.length, '内置技能 id 有重复');

/* 2. 序列化可往返 */
for (const s of parsed) {
  const round = format.parseSkillMd(format.serializeSkill(s), s.name);
  assert.strictEqual(round.id, s.id, '序列化后 id 不一致');
  assert.strictEqual(round.node, s.node, '序列化后 node 不一致');
  assert.strictEqual(round.template.trim(), s.template.trim(), '序列化后模板不一致');
}

/* 3. 模板渲染与缺省值 */
const vars = {brief: '门机穿越', style: '工业史诗', ratio: '16:9', duration: 60, sceneCount: 7, analysis: {theme: '穿越'}};
assert.strictEqual(format.renderTemplate('创意：{{brief}} / {{ratio}}', vars), '创意：门机穿越 / 16:9');
assert.strictEqual(format.renderTemplate('主题：{{analysis.theme}}', vars), '主题：穿越');
assert.strictEqual(format.renderTemplate('缺：{{nothing}}', vars), '缺：［未提供 nothing］');
assert.strictEqual(format.renderTemplate('{{duration}}', vars), '60');
assert.deepStrictEqual(format.placeholdersOf('{{a}} {{b}} {{a}}'), ['a', 'b']);

/* 4. 内置模板占位符头部均为已知键 */
for (const s of parsed) {
  for (const ph of format.placeholdersOf(s.template)) {
    assert.ok(config.KNOWN_PLACEHOLDERS.includes(ph.split('.')[0]), `${s.id} 未知占位符：${ph}`);
  }
}

/* 5-6. ZIP 读取、损坏与未知压缩方式（readZip 为异步） */
suite.run(async () => {
  const {makeZip} = require('../helpers/zip.js');
  const mdEntry = {name: 'skills/script-four-beat.md', text: parsed[2].raw};
  const inflate = (raw) => zlib.inflateRawSync(Buffer.from(raw));

  for (const method of ['store', 'deflate']) {
    const bytes = makeZip([mdEntry], method);
    const entries = await format.readZip(bytes, inflate);
    assert.ok(entries.length >= 1, `${method} ZIP 未读出文件`);
    const md = entries.find((e) => /\.md$/.test(e.name));
    assert.ok(md, `${method} ZIP 里没有 md`);
    const bundle = format.skillsFromFiles(entries);
    assert.ok(bundle.skills.length >= 1, `${method} ZIP 未解析出技能`);
  }

  await assert.rejects(() => format.readZip(new Uint8Array([0, 1, 2, 3]), inflate), /不是有效的 ZIP/);

  const badCentral = makeZip([mdEntry], 'store');
  let cdPos = -1;
  for (let i = 0; i + 3 < badCentral.length; i += 1) {
    if (badCentral[i] === 0x50 && badCentral[i + 1] === 0x4b && badCentral[i + 2] === 0x01 && badCentral[i + 3] === 0x02) { cdPos = i; break; }
  }
  assert.ok(cdPos >= 0, '夹具应含中央目录签名');
  badCentral[cdPos] = 0x00;
  await assert.rejects(() => format.readZip(badCentral, inflate), /中央目录/);

  const unsupported = makeZip([mdEntry], 'store');
  unsupported[8] = 99;
  unsupported[cdPos + 10] = 99;
  await assert.rejects(() => format.readZip(unsupported, inflate), /压缩方式/);

  /* CRC32 与解压长度核对：篡改目录记录即拒绝 */
  const crcBad = makeZip([mdEntry], 'store');
  crcBad.writeUInt32LE(0, cdPos + 16);
  await assert.rejects(() => format.readZip(crcBad, inflate), /CRC32|校验和/);

  const lenBad = makeZip([mdEntry], 'store');
  lenBad.writeUInt32LE(999999, cdPos + 24);
  await assert.rejects(() => format.readZip(lenBad, inflate), /长度/);

  /* 7. 无技能头文件被跳过 */
  const bundle2 = format.skillsFromFiles([{name: 'readme.md', text: '# 说明\n没有技能头'}]);
  assert.strictEqual(bundle2.skills.length, 0, '无技能头的文件不应被解析');

  console.log(`通过：格式层 ${parsed.length} 个内置技能 + 渲染/ZIP/损坏夹具用例`);
});

/* 夹具回归：读取提交在 tests/fixtures 下的 store / deflate-raw ZIP。 */
'use strict';
const assert = require('../helpers/assert.js');
const suite = require('../helpers/suite.js');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const SWB = require('../helpers/bootstrap.js');
const {format} = SWB;

const dir = path.join(__dirname, '..', 'fixtures');
const inflate = (raw) => zlib.inflateRawSync(Buffer.from(raw));

suite.run(async () => {
  for (const name of ['sample-store.zip', 'sample-deflate.zip']) {
    const buf = new Uint8Array(fs.readFileSync(path.join(dir, name)));
    const entries = await format.readZip(buf, inflate);
    assert.ok(entries.length >= 1, `${name} 未读出文件`);
    const bundle = format.skillsFromFiles(entries);
    assert.strictEqual(bundle.skills.length, 1, `${name} 应解析出 1 个技能`);
    assert.strictEqual(bundle.skills[0].id, 'fixture-sample');
  }
  console.log('通过：fixtures 下 store / deflate ZIP 回归用例');
});

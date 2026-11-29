/* 生成 tests/fixtures 下的 ZIP 夹具（store 与 deflate-raw）。
 * 运行：node tests/helpers/make-fixtures.js */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {makeZip} = require('./zip.js');

const md = `---
id: fixture-sample
name: 夹具示例技能
node: script
kind: text
version: 1.0
tags: 夹具, 示例
---

## 说明
用于 ZIP 读取回归测试的示例技能。

## 模板
创意：{{brief}}
风格：{{style}}
`;

const dir = path.join(__dirname, '..', 'fixtures');
fs.mkdirSync(dir, {recursive: true});

const storeZip = makeZip([{name: 'skills/fixture-sample.md', text: md}], 'store');
const deflateZip = makeZip([{name: 'skills/fixture-sample.md', text: md}], 'deflate');

fs.writeFileSync(path.join(dir, 'sample-store.zip'), storeZip);
fs.writeFileSync(path.join(dir, 'sample-deflate.zip'), deflateZip);
console.log(`已写入 ${storeZip.length}B store / ${deflateZip.length}B deflate 夹具`);

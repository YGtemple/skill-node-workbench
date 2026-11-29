/* 测试运行器：node tests/run-tests.js [unit|integration]
 * 零依赖，基于 node:assert；每个测试文件在同一进程内顺序执行，失败即记录并继续。
 * 异步用例经 helpers/suite.js 登记 Promise，runner 等待全部 settle 后汇总断言数，
 * 不使用固定时长定时器排空。 */
'use strict';

const fs = require('node:fs');
const path = require('node:path');

const mode = process.argv[2] || 'all';
const groups = (mode === 'all') ? ['unit', 'integration'] : [mode];
const root = __dirname;

let passed = 0;
let failed = 0;
const failures = [];
globalThis.__SWB_ASSERTIONS__ = {count: 0};
globalThis.__SWB_SUITES__ = [];
globalThis.__SWB_FAILURES__ = [];

function loadGroup(group) {
  const dir = path.join(root, group);
  if (!fs.existsSync(dir)) return;
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.js')).sort();
  for (const file of files) {
    const full = path.join(dir, file);
    try {
      require(full);
      passed += 1;
      console.log(`  ✓ ${group}/${file}`);
    } catch (err) {
      failed += 1;
      failures.push({file: `${group}/${file}`, err});
      console.log(`  ✗ ${group}/${file}\n      ${err && err.stack ? err.stack.split('\n').slice(0, 4).join('\n      ') : err}`);
    }
  }
}

async function main() {
  for (const group of groups) loadGroup(group);

  // 等待所有登记的异步用例 Promise settle（不依赖固定等待时长）
  await Promise.allSettled(globalThis.__SWB_SUITES__);
  for (const err of globalThis.__SWB_FAILURES__) {
    failed += 1;
    failures.push({file: 'async-suite', err});
    console.log(`  ✗ async-suite\n      ${err && err.stack ? err.stack.split('\n').slice(0, 4).join('\n      ') : err}`);
  }

  const assertionCount = globalThis.__SWB_ASSERTIONS__.count;
  console.log(`\n结果：${passed} 通过，${failed} 失败；断言 ${assertionCount} 处`);
  if (failures.length) {
    for (const f of failures) console.log(`失败详情：${f.file}\n${f.err && f.err.stack || f.err}`);
  }
  process.exit(failed ? 1 : 0);
}

main();

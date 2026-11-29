/* 用例注册：把异步 IIFE 的 Promise 登记到全局集合，runner 等待全部 settle，
 * 替代固定时长定时器排空；失败原因收集到 __SWB_FAILURES__，由 runner 汇总。 */
'use strict';

globalThis.__SWB_SUITES__ = globalThis.__SWB_SUITES__ || [];
globalThis.__SWB_FAILURES__ = globalThis.__SWB_FAILURES__ || [];

function run(fn) {
  const p = Promise.resolve().then(fn);
  globalThis.__SWB_SUITES__.push(p);
  p.catch((err) => { globalThis.__SWB_FAILURES__.push(err); });
  return p;
}

module.exports = {run};

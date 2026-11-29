/* 断言计数包装：复用 node:assert，同时累加全局断言数，供 runner 输出真实断言数。 */
'use strict';

const nodeAssert = require('node:assert');

globalThis.__SWB_ASSERTIONS__ = globalThis.__SWB_ASSERTIONS__ || { count: 0 };

function increment() { globalThis.__SWB_ASSERTIONS__.count += 1; }

function wrap(fn) {
  return function (...args) {
    increment();
    return fn.apply(nodeAssert, args);
  };
}

const assert = {};
for (const key of Object.keys(nodeAssert)) {
  const value = nodeAssert[key];
  if (typeof value === 'function') assert[key] = wrap(value);
  else if (value && typeof value === 'object') {
    const sub = {};
    for (const sk of Object.keys(value)) {
      if (typeof value[sk] === 'function') sub[sk] = wrap(value[sk]);
    }
    assert[key] = sub;
  }
}

module.exports = assert;

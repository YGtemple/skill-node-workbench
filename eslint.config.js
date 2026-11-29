/* ESLint 9 flat config：CommonJS 源码 / 脚本 / 测试统一门禁。
 * 选 ESLint 9 而不是 10：10 要求 Node ^20.19 || ^22.13，放弃 Node 18；
 * 本仓库 CI 保留 Node 18 矩阵，9.x 是最后一条兼容 Node 18.18+ 的主线。
 * 零依赖静态门禁（scripts/lint.js）在所有受支持 Node 版本上独立运行。 */
'use strict';

const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  {
    ignores: ['node_modules/**', 'artifacts/**', 'coverage/**', 'baseline/**', 'tests/tmp/**'],
  },
  js.configs.recommended,
  {
    files: ['src/**/*.js', 'scripts/**/*.js', 'tests/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      sourceType: 'commonjs',
      globals: {
        ...globals.node,
        ...globals.browser,
        SWB: 'readonly',
        SWBApp: 'readonly',
      },
    },
    rules: {
      'no-unused-vars': ['warn', {args: 'none', varsIgnorePattern: '^_'}],
      'no-var': 'error',
      'prefer-const': 'error',
      eqeqeq: ['warn', 'smart'],
      'no-console': 'off',
    },
  },
];

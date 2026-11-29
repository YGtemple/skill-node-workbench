/* 零依赖静态门禁：JS 语法检查 + HTML/SW/Manifest 本地资源引用核对。
 * 不引入 ESLint/TypeScript；失败时退出码非零，可在 CI 与本地统一运行。
 * 用法：node scripts/lint.js [root] */
'use strict';
const fs = require('fs');
const path = require('path');
const {execFileSync} = require('child_process');

const root = path.resolve(process.argv[2] || path.join(__dirname, '..'));
const errors = [];
const notes = [];

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const name of fs.readdirSync(dir)) {
    const p = path.join(dir, name);
    const stat = fs.statSync(p);
    if (stat.isDirectory()) {
      if (name === 'node_modules' || name === '.git') continue;
      walk(p, out);
    } else if (name.endsWith('.js')) out.push(p);
  }
  return out;
}

/* 1. 语法检查：node --check 对每个 JS 文件做解析校验。 */
const jsFiles = [...walk(path.join(root, 'src')), ...walk(path.join(root, 'scripts')), ...walk(path.join(root, 'tests'))];
for (const file of jsFiles) {
  try {
    execFileSync(process.execPath, ['--check', file], {stdio: 'pipe'});
  } catch (e) {
    errors.push(`语法错误 ${path.relative(root, file)}：${(e.stderr || e.message).toString().split('\n')[0]}`);
  }
}
notes.push(`语法检查 ${jsFiles.length} 个 JS 文件`);

/* 2. 收集 HTML 中的本地资源引用并核对存在性。 */
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const refRe = /(?:src|href)="(\.\/[^"#?]+)"/g;
let m;
const htmlRefs = new Set();
while ((m = refRe.exec(html))) htmlRefs.add(m[1]);
for (const ref of htmlRefs) {
  const target = path.join(root, ref.replace(/^\.\//, ''));
  if (!fs.existsSync(target)) errors.push(`index.html 引用缺失资源：${ref}`);
}

/* 3. src 下 JS 必须在 index.html 与 SW 清单中登记，避免漏挂脚本。 */
const srcJs = fs.readdirSync(path.join(root, 'src')).filter((f) => f.endsWith('.js')).sort();
for (const f of srcJs) {
  if (!htmlRefs.has(`./src/${f}`)) errors.push(`index.html 未登记脚本：src/${f}`);
}

const sw = fs.readFileSync(path.join(root, 'sw.js'), 'utf8');
const shellRe = /'(\.\/[^']+)'/g;
const shellRefs = new Set();
while ((m = shellRe.exec(sw))) shellRefs.add(m[1]);
for (const f of srcJs) {
  if (!shellRefs.has(`./src/${f}`)) errors.push(`sw.js APP_SHELL 未登记：src/${f}`);
}
for (const ref of shellRefs) {
  const target = path.join(root, ref.replace(/^\.\//, ''));
  if (!fs.existsSync(target)) errors.push(`sw.js 缓存条目缺失资源：${ref}`);
}

/* 4. Manifest 图标存在性核对。 */
const manifestPath = path.join(root, 'manifest.webmanifest');
if (fs.existsSync(manifestPath)) {
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  for (const icon of (manifest.icons || [])) {
    const target = path.join(root, icon.src.replace(/^\.\//, ''));
    if (!fs.existsSync(target)) errors.push(`manifest 图标缺失：${icon.src}`);
  }
}

/* 5. 不允许指向外部 http(s) 的本地脚本/样式引用（离线优先）。 */
const extRe = /(?:src|href)="(https?:[^"]+)"/g;
while ((m = extRe.exec(html))) errors.push(`index.html 出现外部依赖：${m[1]}`);

if (errors.length) {
  console.error('门禁未通过：');
  errors.forEach((e) => console.error('  ✗ ' + e));
  process.exit(1);
}
notes.forEach((n) => console.log('  · ' + n));
console.log(`  · 资源引用核对 ${htmlRefs.size} 个 HTML 引用、${shellRefs.size} 个 SW 条目`);
console.log('门禁通过：语法 / 资源引用 / 脚本登记 / 离线依赖');

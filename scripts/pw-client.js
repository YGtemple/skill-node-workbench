/* Playwright-core 共享辅助：浏览器探测、静态服务拉起、浏览器/上下文创建。
 * 运行时页面仍零依赖；playwright-core 仅为开发期浏览器自动化（不下载浏览器，
 * 通过 executablePath 复用本机 Chromium/Chrome）。
 * 无可用浏览器时由调用方输出 skipped 并以 0 退出，不阻断 CI。 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const ROOT = path.join(__dirname, '..');

function detectBrowser() {
  if (process.env.CHROME_BIN && fs.existsSync(process.env.CHROME_BIN)) return process.env.CHROME_BIN;
  const candidates = [
    '/usr/local/bin/chromium', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome', '/usr/bin/google-chrome-stable', '/opt/google/chrome/chrome',
  ];
  for (const c of candidates) if (fs.existsSync(c)) return c;
  return null;
}

function startServer(port) {
  return spawn(process.execPath, [path.join(ROOT, 'scripts', 'serve.js'), String(port)], {
    stdio: 'ignore', env: process.env,
  });
}

async function launchBrowser(browserType) {
  const bin = detectBrowser();
  if (!bin) return null;
  return browserType.launch({
    executablePath: bin,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  });
}

module.exports = { ROOT, detectBrowser, startServer, launchBrowser };

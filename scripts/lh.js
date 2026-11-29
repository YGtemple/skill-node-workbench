/* 第六轮 Lighthouse 分类评分：性能 / 可访问性 / 最佳实践 / SEO。
 * lighthouse@12 仅为开发期审计依赖（Node >=18.16，兼容 CI 的 18/22 矩阵），
 * 不进入页面运行时，也不被 Service Worker 缓存。复用本机 Chromium，不下载浏览器。
 * 无可用浏览器时输出 skipped 并以 0 退出（CI Runner 无 Chromium 不阻断）。
 * 用法：node scripts/lh.js [输出json路径]  （LH_PORT / CHROME_BIN 可覆盖） */
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { ROOT, detectBrowser, startServer } = require('./pw-client.js');

const APP_PORT = Number(process.env.LH_PORT || process.env.E2E_PORT || 8732);
const APP = `http://127.0.0.1:${APP_PORT}/`;
const OUT = process.argv[2] || path.join(ROOT, 'artifacts', 'lighthouse-r6.json');
const CATEGORIES = ['performance', 'accessibility', 'best-practices', 'seo'];

async function main() {
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  const report = { startedAt: new Date().toISOString(), app: APP, driver: 'lighthouse', checks: [] };

  const bin = detectBrowser();
  if (!bin) {
    report.skipped = true;
    report.reason = '未检测到 Chromium/Chrome 可执行文件；Lighthouse 审计在有浏览器的环境（本机或推送后的 Runner）执行';
    fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
    console.log('Lighthouse 跳过：无可用浏览器，报告已写入', OUT);
    return;
  }

  const lighthouse = require('lighthouse');
  const chromeLauncher = require('chrome-launcher');
  const lh = lighthouse.default || lighthouse;

  let server = null;
  let chrome = null;
  try {
    server = startServer(APP_PORT);
    await new Promise((r) => setTimeout(r, 600));
    chrome = await chromeLauncher.launch({
      chromePath: bin,
      chromeFlags: ['--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
    });
    const runnerResult = await lh(APP, {
      port: chrome.port,
      output: 'json',
      onlyCategories: CATEGORIES,
      formFactor: 'desktop',
      screenEmulation: { mobile: false, width: 1280, height: 900, deviceScaleFactor: 1, disabled: false },
    }, lighthouse.desktopConfig);

    const lhr = runnerResult.lhr;
    report.fetchedUrl = lhr.finalDisplayedUrl || APP;
    report.categories = Object.fromEntries(
      Object.entries(lhr.categories).map(([key, cat]) => [key, {
        title: cat.title,
        score: cat.score == null ? null : Math.round(cat.score * 100),
      }])
    );
    const audits = lhr.audits;
    const pick = (id) => (audits[id] && typeof audits[id].numericValue === 'number'
      ? Math.round(audits[id].numericValue * 100) / 100 : null);
    report.metrics = {
      firstContentfulPaint: pick('first-contentful-paint'),
      largestContentfulPaint: pick('largest-contentful-paint'),
      totalBlockingTime: pick('total-blocking-time'),
      cumulativeLayoutShift: pick('cumulative-layout-shift'),
      speedIndex: pick('speed-index'),
    };
    report.audits = {
      failed: Object.values(audits)
        .filter((x) => x.score === 0 || x.score === null)
        .map((x) => ({ id: x.id, title: x.title, score: x.score, displayValue: x.displayValue || '' })),
    };
    report.checks = CATEGORIES.map((key) => ({
      name: `Lighthouse 分类：${report.categories[key].title}`,
      ok: report.categories[key].score != null,
      detail: { score: report.categories[key].score },
    }));
    report.summary = {
      passed: report.checks.filter((c) => c.ok).length,
      failed: report.checks.filter((c) => !c.ok).length,
    };
  } catch (err) {
    report.error = String((err && err.stack) || err);
    fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
    console.error('Lighthouse 审计失败：', report.error);
    process.exit(1);
  } finally {
    if (chrome) { try { chrome.kill(); } catch { /* 进程回收忽略 */ } }
    if (server) server.kill();
    fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
  }

  console.log(`Lighthouse 完成：${report.summary.passed} 类已评分，报告 ${OUT}`);
}

main().catch((e) => {
  console.error('Lighthouse 未捕获失败：', e && e.stack || e);
  process.exit(1);
});

/* 第六轮浏览器审计：axe-core 可访问性扫描 + 多次冷启动首屏计时 + 内存采样 + 300 长列表评估 + SW 状态。
 * Playwright-core 驱动本机 Chromium；axe-core 仅开发期注入页面，运行时页面零依赖。
 * 无可用浏览器时输出 skipped 并以 0 退出（CI Runner 无 Chromium 不阻断）。
 * 用法：node scripts/audit.js [输出json路径]  （E2E_PORT / CHROME_BIN 可覆盖） */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');
const { ROOT, detectBrowser, startServer, launchBrowser } = require('./pw-client.js');

const APP_PORT = Number(process.env.E2E_PORT || 8731);
const APP = `http://127.0.0.1:${APP_PORT}/`;
const OUT = process.argv[2] || path.join(ROOT, 'artifacts', 'audit-r6.json');
const COLD_RUNS = Number(process.env.AUDIT_COLD_RUNS || 3);
const AXE_SOURCE = fs.readFileSync(path.join(ROOT, 'node_modules', 'axe-core', 'axe.min.js'), 'utf8');

async function navTiming(page) {
  return page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0] || {};
    const res = performance.getEntriesByType('resource');
    const bytes = res.reduce((s, r) => s + (r.transferSize || r.encodedBodySize || 0), 0);
    const memory = performance.memory ? {
      usedJSHeapSize: performance.memory.usedJSHeapSize,
      totalJSHeapSize: performance.memory.totalJSHeapSize,
    } : null;
    return {
      domInteractive: Math.round(nav.domInteractive || 0),
      domContentLoaded: Math.round(nav.domContentLoadedEventEnd || 0),
      load: Math.round(nav.loadEventEnd || 0),
      resourceCount: res.length,
      resourceBytes: bytes,
      navTransferSize: nav.transferSize || 0,
      memory,
    };
  });
}

function stats(values) {
  if (!values.length) return null;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  const median = s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  return {
    min: Math.round(s[0]),
    median: Math.round(median),
    max: Math.round(s[s.length - 1]),
    avg: Math.round(values.reduce((x, y) => x + y, 0) / values.length),
    samples: values.map(Math.round),
  };
}

function aggregate(samples) {
  const pick = (k) => samples.map((s) => s[k]).filter((v) => typeof v === 'number' && Number.isFinite(v));
  const mem = samples.map((s) => s.memory && s.memory.usedJSHeapSize).filter(Boolean);
  const memSorted = [...mem].sort((a, b) => a - b);
  return {
    load: stats(pick('load')),
    domContentLoaded: stats(pick('domContentLoaded')),
    domInteractive: stats(pick('domInteractive')),
    memory: mem.length ? {
      usedJSHeapSize: {
        min: memSorted[0],
        median: memSorted[Math.floor((memSorted.length - 1) / 2)],
        max: memSorted[memSorted.length - 1],
      },
      samples: mem,
    } : null,
  };
}

async function main() {
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  const report = { startedAt: new Date().toISOString(), app: APP, driver: 'playwright-core', checks: [], pageErrors: [], consoleErrors: [] };

  if (!detectBrowser()) {
    report.skipped = true;
    report.reason = '未检测到 Chromium/Chrome 可执行文件；浏览器审计在有浏览器的环境（本机或推送后的 Runner）执行';
    fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
    console.log('审计跳过：无可用浏览器，报告已写入', OUT);
    return;
  }

  let server = null;
  let browser = null;
  try {
    server = startServer(APP_PORT);
    browser = await launchBrowser(chromium);
    if (!browser) throw new Error('浏览器启动失败');
    /* 1. 多次冷启动：每次全新上下文首航，采样计时与堆内存并汇总 min/median/max/avg */
    const coldSamples = [];
    for (let i = 0; i < COLD_RUNS; i += 1) {
      const coldCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      const coldPage = await coldCtx.newPage();
      coldPage.on('pageerror', (e) => report.pageErrors.push(String((e && e.stack) || e)));
      coldPage.on('console', (m) => { if (m.type() === 'error') report.consoleErrors.push(m.text()); });
      await coldPage.addInitScript({ content: AXE_SOURCE });
      await coldPage.goto(APP, { waitUntil: 'load' });
      await coldPage.waitForSelector('.skill-card', { state: 'attached', timeout: 5000 });
      coldSamples.push(await navTiming(coldPage));
      await coldCtx.close();
    }
    report.coldSamples = coldSamples;
    report.coldStats = aggregate(coldSamples);
    const byLoad = [...coldSamples].sort((a, b) => a.load - b.load);
    report.coldStart = byLoad[Math.floor(byLoad.length / 2)];

    /* 2. 暖启动（最终上下文同页重载对照） */
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await context.newPage();
    page.on('pageerror', (e) => report.pageErrors.push(String((e && e.stack) || e)));
    page.on('console', (m) => { if (m.type() === 'error') report.consoleErrors.push(m.text()); });
    /* axe-core 经 init script 在文档创建前注入；页面自身 CSP script-src 'self' 不阻断 CDP 注入脚本。 */
    await page.addInitScript({ content: AXE_SOURCE });
    await page.goto(APP, { waitUntil: 'load' });
    await page.waitForSelector('.skill-card', { state: 'attached', timeout: 5000 });
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('.skill-card', { state: 'attached', timeout: 5000 });
    report.warmStart = await navTiming(page);

    report.version = await page.evaluate(() => (window.SWB && window.SWB.config ? window.SWB.config.APP_VERSION : null));

    /* 3. axe-core 可访问性扫描 */
    const axeResult = await page.evaluate(async () => {
      const res = await window.axe.run(document, { resultTypes: ['violations', 'incomplete'] });
      return {
        violations: res.violations.map((v) => ({
          id: v.id, impact: v.impact, help: v.help,
          nodes: v.nodes.map((n) => ({ target: n.target.join(' '), failureSummary: n.failureSummary.slice(0, 240) })),
        })),
        passes: res.passes.length,
        incomplete: res.incomplete.map((i) => ({
          id: i.id, impact: i.impact, help: i.help,
          nodes: i.nodes.map((n) => ({ target: n.target.join(' '), failureSummary: n.failureSummary.slice(0, 240) })),
        })),
      };
    });
    report.axe = {
      violationCount: axeResult.violations.length,
      seriousOrCritical: axeResult.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical'),
      passes: axeResult.passes,
      incomplete: axeResult.incomplete,
      violations: axeResult.violations,
    };

    /* 4. 手工无障碍采样：控件可访问名、图片 alt、地标、对话框标注、焦点可见与动效降级 */
    report.a11y = await page.evaluate(() => {
      const controls = [...document.querySelectorAll('button, a[href], input, select, textarea, [role="button"]')];
      const unnamed = [];
      for (const el of controls) {
        let name = (el.getAttribute('aria-label') || '').trim();
        if (!name && el.getAttribute('aria-labelledby')) {
          const t = document.getElementById(el.getAttribute('aria-labelledby'));
          name = t ? t.textContent.trim() : '';
        }
        if (!name && ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName) && el.id) {
          const lab = document.querySelector('label[for="' + el.id + '"]');
          name = lab ? lab.textContent.trim() : '';
        }
        if (!name) name = (el.textContent || el.getAttribute('placeholder') || '').trim();
        if (!name) unnamed.push({ tag: el.tagName, id: el.id || '', cls: (el.className || '').toString().slice(0, 40) });
      }
      const imgs = [...document.querySelectorAll('img')];
      const imgsNoAlt = imgs.filter((i) => !i.hasAttribute('alt')).map((i) => i.getAttribute('src'));
      const dialogs = [...document.querySelectorAll('dialog')].map((d) => ({
        labelledby: d.getAttribute('aria-labelledby'),
        labelled: !!document.getElementById(d.getAttribute('aria-labelledby') || ''),
      }));
      const landmarks = {
        skipLink: !!document.querySelector('.skip-link'),
        main: !!document.querySelector('main#main'),
        navLabelled: !!document.querySelector('nav[aria-label]'),
        statusRegions: document.querySelectorAll('[role="status"]').length,
      };
      let focusStyle = false, reducedMotion = false;
      for (const sheet of document.styleSheets) {
        let rules;
        try { rules = sheet.cssRules; } catch { continue; }
        for (const r of rules) {
          if (r.selectorText && /:focus(-visible)?/.test(r.selectorText)) focusStyle = true;
          if (r.media && /prefers-reduced-motion/.test(r.media.mediaText)) reducedMotion = true;
        }
      }
      return { controlCount: controls.length, unnamed, imgsNoAlt, dialogs, landmarks, focusStyle, reducedMotion };
    });

    /* 5. 300 条合成技能长列表：整库渲染、精确筛选、渲染后内存 */
    report.longList = await page.evaluate(async () => {
      const st = window.SWBApp.store;
      const NODES = window.SWB.config.SKILL_NODE_IDS;
      let injected = 0;
      for (let i = 0; i < 300; i += 1) {
        const skill = { id: 'audit-' + i, name: '审计压测技能 ' + i, node: NODES[i % NODES.length],
          kind: 'text', version: '1.0', order: i, tags: ['审计'], summary: '长列表审计条目 ' + i,
          system: '你是助手', template: '创意：{{brief}}' };
        const r = st.upsertSkill(skill);
        if (r.ok) injected += 1;
      }
      window.SWBApp.views.showView('library');
      const t0 = performance.now();
      window.SWBApp.views.renderLibrary();
      const renderMs = performance.now() - t0;
      const totalCards = document.querySelectorAll('.skill-card').length;
      document.getElementById('libSearch').value = '审计压测技能 299';
      const t1 = performance.now();
      window.SWBApp.views.renderLibrary();
      const filterMs = performance.now() - t1;
      const filtered = document.querySelectorAll('.skill-card').length;
      const memory = performance.memory ? { usedJSHeapSize: performance.memory.usedJSHeapSize } : null;
      return { injected, totalCards, renderMs: Number(renderMs.toFixed(2)), filtered, filterMs: Number(filterMs.toFixed(2)), memory };
    });

    /* 6. Service Worker 注册与应用壳缓存 */
    report.serviceWorker = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return { supported: false };
      const reg = await navigator.serviceWorker.getRegistration();
      const keys = await caches.keys();
      let cachedCount = 0;
      if (keys.length) { const c = await caches.open(keys[0]); cachedCount = (await c.keys()).length; }
      return { supported: true, registered: !!reg, controller: !!navigator.serviceWorker.controller, cacheNames: keys, cachedCount };
    });

    const a11y = report.a11y;
    report.checks = [
      { name: '首屏资源可计量', ok: report.coldStart.resourceCount > 0 },
      { name: '多次冷启动 load 中位数可控（< 1000ms）', ok: report.coldStats.load && report.coldStats.load.median < 1000, detail: report.coldStats.load },
      { name: 'axe 无 serious/critical 违规', ok: report.axe.seriousOrCritical.length === 0, detail: report.axe.seriousOrCritical.map((v) => v.id) },
      { name: '所有控件具备可访问名', ok: a11y.unnamed.length === 0, detail: a11y.unnamed },
      { name: '图片均带 alt', ok: a11y.imgsNoAlt.length === 0, detail: a11y.imgsNoAlt },
      { name: '对话框均由 aria-labelledby 标注', ok: a11y.dialogs.every((d) => d.labelled) },
      { name: '地标齐全（跳转链接 / main / 导航标注 / 状态区）', ok: a11y.landmarks.skipLink && a11y.landmarks.main && a11y.landmarks.navLabelled && a11y.landmarks.statusRegions > 0 },
      { name: '存在焦点可见样式', ok: a11y.focusStyle },
      { name: '存在减少动效适配', ok: a11y.reducedMotion },
      { name: '300 长列表整库渲染可控（< 100ms）', ok: report.longList.renderMs < 100, detail: { renderMs: report.longList.renderMs, totalCards: report.longList.totalCards } },
      { name: '300 长列表精确筛选收窄正确', ok: report.longList.filtered === 1, detail: { filtered: report.longList.filtered } },
      { name: 'SW 已注册且应用壳入缓存', ok: report.serviceWorker.supported && report.serviceWorker.registered && report.serviceWorker.cachedCount >= 22 },
      { name: '全程无未捕获异常', ok: report.pageErrors.length === 0, detail: report.pageErrors },
      { name: '全程无控制台错误', ok: report.consoleErrors.length === 0, detail: report.consoleErrors },
    ];
    report.summary = {
      passed: report.checks.filter((c) => c.ok).length,
      failed: report.checks.filter((c) => !c.ok).length,
    };
  } finally {
    fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
    if (browser) await browser.close().catch(() => {});
    if (server) server.kill();
  }

  console.log(`审计完成：${report.summary.passed} 通过 / ${report.summary.failed} 失败，报告 ${OUT}`);
  if (report.summary.failed > 0 || report.pageErrors.length > 0 || report.consoleErrors.length > 0) process.exit(1);
}

main().catch((e) => {
  console.error('审计失败：', e && e.stack || e);
  process.exit(1);
});

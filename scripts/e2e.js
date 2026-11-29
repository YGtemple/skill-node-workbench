/* 第六轮真实浏览器 E2E：Playwright-core 驱动本机 Chromium，覆盖
 * 弹窗（通道/确认/编辑器/引导）、剪贴板（权限授予后回读）、下载事件与 Blob 内容、
 * 真实 file input 集合导入、UI 绑定往返、Service Worker 注册/缓存、390 视口触控命中、
 * 断网重载、未捕获异常与控制台错误采集。
 * 等待均为轮询式断言（自实现 waitFor 轮询 / waitForSelector），任一检查失败或出现未捕获异常
 * 即以非零退出。无可用浏览器时输出 skipped 并以 0 退出（CI Runner 无 Chromium 不阻断）。
 * 用法：node scripts/e2e.js [输出json路径]  （E2E_PORT / CHROME_BIN 可覆盖） */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright-core');
const { ROOT, detectBrowser, startServer, launchBrowser } = require('./pw-client.js');

const APP_PORT = Number(process.env.E2E_PORT || 8731);
const APP = `http://127.0.0.1:${APP_PORT}/`;
const OUT_DIR = path.join(ROOT, 'artifacts');
const OUT = process.argv[2] || path.join(OUT_DIR, 'e2e-r6.json');
const SHOT_DESKTOP = path.join(OUT_DIR, 'e2e-desktop-r6.png');
const SHOT_MOBILE = path.join(OUT_DIR, 'e2e-mobile-r6.png');

const results = [];
function check(name, ok, detail) {
  results.push({name, ok: Boolean(ok), detail: detail == null ? null : detail});
  if (!ok) console.error(`  ✗ ${name}`);
}

async function readDownload(download) {
  const stream = await download.createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  return Buffer.concat(chunks).toString('utf8');
}

/* 轮询式等待：CSP script-src 'self' 禁用 unsafe-eval，不使用 waitForFunction 的字符串求值，
 * 改由 page.evaluate（callFunctionOn）反复断言谓词。 */
async function waitFor(page, fn, opts = {}) {
  const timeout = opts.timeout || 2000;
  const poll = opts.poll || 120;
  const start = Date.now();
  let ok = false;
  while (!ok && Date.now() - start <= timeout) {
    ok = await page.evaluate(fn);
    if (!ok) await page.waitForTimeout(poll);
  }
  if (!ok) throw new Error('等待条件超时：' + fn.toString().slice(0, 80));
}

async function main() {
  fs.mkdirSync(OUT_DIR, {recursive: true});
  const report = {startedAt: new Date().toISOString(), app: APP, driver: 'playwright-core', results: [], pageErrors: [], consoleErrors: [], snapshots: {}};

  if (!detectBrowser()) {
    report.skipped = true;
    report.reason = '未检测到 Chromium/Chrome 可执行文件；E2E 在有浏览器的环境（本机或推送后的 Runner）执行';
    fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
    console.log('E2E 跳过：无可用浏览器，报告已写入', OUT);
    return;
  }

  let server = null;
  let browser = null;
  try {
    server = startServer(APP_PORT);
    browser = await launchBrowser(chromium);
    if (!browser) throw new Error('浏览器启动失败');

    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: APP });
    const page = await context.newPage();

    page.on('pageerror', (e) => report.pageErrors.push(String((e && e.stack) || e)));
    page.on('console', (m) => { if (m.type() === 'error') report.consoleErrors.push(m.text()); });

    const gotoView = (name) => page.evaluate((v) => window.SWBApp.views.showView(v), name);

    await page.goto(APP, { waitUntil: 'load' });
    await page.waitForSelector('.skill-card', { state: 'attached', timeout: 5000 });

    /* 1. 启动状态 */
    const boot = await page.evaluate(() => ({
      cards: document.querySelectorAll('.skill-card').length,
      nodes: document.querySelectorAll('.flow-node').length,
      banner: document.getElementById('bannerMeta').textContent,
      hasApp: !!window.SWBApp,
      skills: window.SWBApp ? window.SWBApp.store.state.skills.length : 0,
    }));
    report.snapshots.boot = boot;
    check('首屏载入：技能卡片与节点画布', boot.cards >= 9 && boot.nodes === 9 && boot.hasApp, boot);

    /* 2. 上手引导：首访自动弹出 → 关闭 → 按钮可重新打开 */
    const guide = await page.evaluate(() => {
      const dlg = document.getElementById('guideDialog');
      const wasOpen = !!(dlg && dlg.open);
      if (dlg && dlg.open) { const ok = document.getElementById('guideOk'); if (ok) ok.click(); else dlg.close(); }
      return { wasOpen };
    });
    report.snapshots.guide = guide;
    await page.click('#guideBtn');
    await waitFor(page, () => document.getElementById('guideDialog').open, { timeout: 2000 });
    const guideReopens = await page.evaluate(() => document.getElementById('guideDialog').open);
    await page.click('#guideOk');
    await waitFor(page, () => !document.getElementById('guideDialog').open, { timeout: 2000 });
    check('上手引导弹窗可由按钮打开', guideReopens === true, guide);

    /* 3. 通道弹窗打开/关闭 */
    await page.click('#channelBtn');
    await waitFor(page, () => document.getElementById('channelDialog').open, { timeout: 2000 });
    const chOpen = await page.evaluate(() => document.getElementById('channelDialog').open);
    check('通道弹窗可打开', chOpen === true);
    await page.click('#channelClose');
    await waitFor(page, () => !document.getElementById('channelDialog').open, { timeout: 2000 });
    check('通道弹窗可关闭', true);

    /* 4. 确认弹窗：取消不改，确定恢复（技能库视图） */
    await gotoView('library');
    const beforeCount = await page.evaluate(() => window.SWBApp.store.state.skills.length);
    await page.click('#restoreBtn');
    await waitFor(page, () => document.getElementById('confirmDialog').open, { timeout: 2000 });
    const confirmOpen = await page.evaluate(() => ({
      open: document.getElementById('confirmDialog').open,
      text: document.getElementById('confirmText').textContent,
    }));
    check('恢复确认弹窗弹出且文案正确', confirmOpen.open === true && /恢复/.test(confirmOpen.text), confirmOpen.text);
    await page.click('#confirmNo');
    await waitFor(page, () => !document.getElementById('confirmDialog').open, { timeout: 2000 });
    const afterCancel = await page.evaluate(() => ({
      closed: !document.getElementById('confirmDialog').open,
      count: window.SWBApp.store.state.skills.length,
    }));
    check('取消确认后弹窗关闭且技能数不变', afterCancel.closed && afterCancel.count === beforeCount, afterCancel);
    await page.click('#restoreBtn');
    await waitFor(page, () => document.getElementById('confirmDialog').open, { timeout: 2000 });
    await page.click('#confirmYes');
    await waitFor(page, () => /内置技能已恢复/.test(document.getElementById('toast').textContent), { timeout: 2000 });
    const toastRestore = await page.evaluate(() => document.getElementById('toast').textContent);
    check('确定后执行恢复并提示', /内置技能已恢复/.test(toastRestore), toastRestore);

    /* 5. 本地装配一次运行，供复制/下载使用 */
    await page.evaluate(async () => {
      const st = window.SWBApp.store;
      await window.SWB.orchestrator.runPipeline(st, {
        mode: 'assemble',
        inputs: { brief: 'E2E 本机创意 第五轮', style: '产品科普', ratio: '9:16', duration: 45, sceneCount: 6 },
      });
    });
    await waitFor(page, () => window.SWBApp.store.state.run && window.SWBApp.store.state.run.steps.length === 8, { timeout: 3000 });
    const assembled = await page.evaluate(() => ({
      steps: window.SWBApp.store.state.run.steps.length,
      mode: window.SWBApp.store.state.run.mode,
    }));
    report.snapshots.assembled = assembled;
    check('本地装配流水线完成', assembled.steps === 8 && assembled.mode === 'assemble', assembled);

    /* 6. 剪贴板：结果视图内复制全部提示词，权限授予后尝试回读 */
    await gotoView('run');
    await page.click('#copyAllBtn');
    await waitFor(page, () => /已复制/.test(document.getElementById('toast').textContent), { timeout: 2000 });
    const copyToast = await page.evaluate(() => document.getElementById('toast').textContent);
    let clipboardLength = null;
    let clipboardRead = 'denied';
    try {
      const text = await page.evaluate(() => navigator.clipboard.readText());
      clipboardLength = text ? text.length : 0;
      clipboardRead = clipboardLength > 0 ? 'ok' : 'empty';
    } catch { clipboardRead = 'denied'; }
    report.snapshots.clipboard = { toast: copyToast, clipboardLength, clipboardRead };
    check('复制全部提示词走通并提示', /已复制/.test(copyToast), report.snapshots.clipboard);
    check('剪贴板在授权环境可回读非空内容', clipboardRead === 'ok', report.snapshots.clipboard);

    /* 7. 下载：Playwright download 事件捕获任务包与集合 Blob 内容 */
    const [packDl] = await Promise.all([
      page.waitForEvent('download', { timeout: 3000 }),
      page.click('#downloadRunBtn'),
    ]);
    await gotoView('library');
    const [collectionDl] = await Promise.all([
      page.waitForEvent('download', { timeout: 3000 }),
      page.click('#exportAllBtn'),
    ]);
    const packText = await readDownload(packDl);
    const collectionText = await readDownload(collectionDl);
    let collectionSkills = null;
    try { collectionSkills = JSON.parse(collectionText).skills.length; } catch { collectionSkills = null; }
    report.snapshots.downloads = [
      { name: collectionDl.suggestedFilename(), size: collectionText.length, skills: collectionSkills },
      { name: packDl.suggestedFilename(), size: packText.length },
    ];
    check('集合下载：JSON 可解析且含技能', collectionSkills && collectionSkills >= 9, report.snapshots.downloads[0]);
    check('任务包下载：产物非空', packText.length > 100, report.snapshots.downloads[1]);

    /* 8. 集合导入（真实 file input）与绑定回写 */
    const coll = {
      version: '2.0',
      skills: [{ id: 'e2e-skill-r6', name: 'E2E 往返技能', node: 'script', kind: 'text', version: '1.0', system: '你是编剧', template: '创意：{{brief}}' }],
      bindings: { script: ['e2e-skill-r6'] },
    };
    await page.setInputFiles('#fileInput', {
      name: 'e2e-coll.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(coll)),
    });
    await waitFor(page, () => !!window.SWBApp.store.getSkill('e2e-skill-r6'), { timeout: 3000 });
    const importResult = await page.evaluate(() => ({
      skill: !!window.SWBApp.store.getSkill('e2e-skill-r6'),
      binding: window.SWBApp.store.state.bindings.script,
    }));
    report.snapshots.importResult = importResult;
    check('集合导入：技能入库且绑定回写', importResult.skill && importResult.binding.includes('e2e-skill-r6'), importResult);

    /* 9. UI 绑定按钮往返（技能库视图） */
    await page.waitForSelector('[data-lib="bind"][data-id="e2e-skill-r6"]', { state: 'attached', timeout: 2000 });
    const bindRoundtrip = await page.evaluate(async () => {
      const sel = '[data-lib="bind"][data-id="e2e-skill-r6"]';
      const before = document.querySelector(sel).textContent;
      document.querySelector(sel).click();
      await new Promise((r) => setTimeout(r, 120));
      const afterUnbind = document.querySelector(sel).textContent;
      document.querySelector(sel).click();
      await new Promise((r) => setTimeout(r, 120));
      const afterRebind = document.querySelector(sel).textContent;
      return { before, afterUnbind, afterRebind };
    });
    report.snapshots.bindRoundtrip = bindRoundtrip;
    check('UI 绑定/解绑/重绑往返',
      /取消绑定/.test(bindRoundtrip.before) && /绑定到节点/.test(bindRoundtrip.afterUnbind) && /取消绑定/.test(bindRoundtrip.afterRebind),
      bindRoundtrip);

    /* 10. 编辑器弹窗打开/取消 */
    await page.click('[data-lib="edit"][data-id="e2e-skill-r6"]');
    await waitFor(page, () => document.getElementById('editDialog').open, { timeout: 2000 });
    const editOpen = await page.evaluate(() => ({
      open: document.getElementById('editDialog').open,
      title: document.getElementById('editTitle').textContent,
    }));
    check('编辑器弹窗打开并回显技能', editOpen.open === true && /E2E 往返技能/.test(editOpen.title), editOpen);
    await page.click('#editCancel');
    await waitFor(page, () => !document.getElementById('editDialog').open, { timeout: 2000 });
    check('编辑器弹窗可取消关闭', true);

    /* 11. Service Worker 注册与应用壳缓存 */
    await waitFor(page, () => ('serviceWorker' in navigator) && !!navigator.serviceWorker.controller, { timeout: 4000 });
    const sw = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return { supported: false };
      const reg = await navigator.serviceWorker.getRegistration();
      const keys = await caches.keys();
      let cachedCount = 0;
      if (keys.length) { const c = await caches.open(keys[0]); cachedCount = (await c.keys()).length; }
      return { supported: true, registered: !!reg, controller: !!navigator.serviceWorker.controller, cacheNames: keys, cachedCount };
    });
    report.snapshots.sw = sw;
    check('SW 已注册且应用壳入缓存', sw.supported && sw.registered && sw.controller && sw.cachedCount >= 22, sw);

    /* 桌面截图 */
    await page.screenshot({ path: SHOT_DESKTOP, fullPage: false });

    /* 12. 390×844 移动视口触控命中高度 */
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(200);
    const touchMobile = await page.evaluate(() => {
      const vis = [...document.querySelectorAll('button')].filter((b) => {
        const r = b.getBoundingClientRect(); return r.width > 0 && r.height > 0;
      });
      const groups = {};
      for (const b of vis) {
        const cls = b.className.split(' ').find((c) => ['nav-btn', 'small', 'mini', 'primary'].includes(c)) || 'other';
        const h = Math.round(parseFloat(getComputedStyle(b).minHeight) || b.getBoundingClientRect().height);
        groups[cls] = groups[cls] || { n: 0, minHeight: 999 };
        groups[cls].n += 1; groups[cls].minHeight = Math.min(groups[cls].minHeight, h);
      }
      return groups;
    });
    report.snapshots.touchMobile390 = touchMobile;
    const touchFail = Object.entries(touchMobile).filter(([, g]) => g.minHeight < 44);
    check('390 视口全部按钮触控命中 ≥44px', touchFail.length === 0, touchMobile);
    await page.screenshot({ path: SHOT_MOBILE, fullPage: false });
    await page.setViewportSize({ width: 1280, height: 900 });

    /* 13. 断网：离线重载仍由 SW/本地状态呈现 */
    await context.setOffline(true);
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('.skill-card', { state: 'attached', timeout: 4000 });
    const offline = await page.evaluate(() => ({
      cards: document.querySelectorAll('.skill-card').length,
      banner: document.getElementById('bannerMeta').textContent,
    }));
    report.snapshots.offline = offline;
    check('断网重载仍可展示本地技能库', offline.cards >= 9, offline);
    await context.setOffline(false);

    check('全程无未捕获异常', report.pageErrors.length === 0, report.pageErrors);
    check('全程无控制台错误', report.consoleErrors.length === 0, report.consoleErrors);
  } finally {
    report.results = results;
    report.summary = { passed: results.filter((r) => r.ok).length, failed: results.filter((r) => !r.ok).length };
    fs.writeFileSync(OUT, JSON.stringify(report, null, 2));
    if (browser) await browser.close().catch(() => {});
    if (server) server.kill();
  }

  console.log(`E2E 完成：${report.summary.passed} 通过 / ${report.summary.failed} 失败，报告 ${OUT}`);
  if (report.summary.failed > 0 || report.pageErrors.length > 0 || report.consoleErrors.length > 0) process.exit(1);
}

main().catch((e) => {
  console.error('E2E 失败：', e && e.stack || e);
  process.exit(1);
});

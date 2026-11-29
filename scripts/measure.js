/* 性能实测：解析/载入/装配耗时、任务包与集合产物体积、源码体积。
 * 运行：node scripts/measure.js [输出json路径]
 * 无外部依赖，数值为本机真实测量，不做估算。 */
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const SWB = require('../tests/helpers/bootstrap.js');
const {store, orchestrator, exporter, catalog, format, config} = SWB;

function bench(fn, iterations) {
  let min = Infinity;
  let total = 0;
  for (let i = 0; i < iterations; i += 1) {
    const t0 = process.hrtime.bigint();
    fn();
    const d = Number(process.hrtime.bigint() - t0) / 1e6;
    total += d;
    if (d < min) min = d;
  }
  return {minMs: Number(min.toFixed(3)), avgMs: Number((total / iterations).toFixed(3)), iterations};
}

async function main() {
  const mem = store.memoryStorage();
  const st = store.createStore({storage: mem});
  st.load();

  const parseBench = bench(() => catalog.BUILTIN_SKILL_MD.map((md) => format.parseSkillMd(md, 'b')), 1000);
  const loadBench = bench(() => {
    const s = store.createStore({storage: store.memoryStorage()});
    s.load();
  }, 100);

  const inputs = {brief: '性能实测创意', style: '产品科普', ratio: '9:16', duration: 45, sceneCount: 6};
  const runBench = await (async () => {
    let min = Infinity; let total = 0; const n = 200;
    for (let i = 0; i < n; i += 1) {
      const s = store.createStore({storage: store.memoryStorage()});
      s.load();
      const t0 = process.hrtime.bigint();
      await orchestrator.runPipeline(s, {mode: 'assemble', inputs});
      const d = Number(process.hrtime.bigint() - t0) / 1e6;
      total += d; if (d < min) min = d;
    }
    return {minMs: Number(min.toFixed(3)), avgMs: Number((total / n).toFixed(3)), iterations: n};
  })();

  /* 长列表筛选：合成 60 份技能，测量库内节点 + 关键词筛选耗时 */
  const crowd = Array.from({length: 60}, (_, i) => ({
    id: `crowd-${i}`, name: `候选技能 ${i}`, node: config.SKILL_NODE_IDS[i % config.SKILL_NODE_IDS.length],
    kind: 'text', version: '1.0', order: i, tags: ['批量'], summary: '性能长列表合成技能', system: '', template: '{{brief}}',
  }));
  const filterBench = bench(() => orchestrator.libraryFilter(crowd, {}, 'script', '候选'), 500);

  /* 压测长列表：300 份合成技能的筛选、模板渲染与集合序列化体积 */
  const crowd300 = Array.from({length: 300}, (_, i) => ({
    id: `crowd300-${i}`, name: `压测技能 ${i} 关键词`, node: config.SKILL_NODE_IDS[i % config.SKILL_NODE_IDS.length],
    kind: 'text', version: '1.0', order: i, tags: ['压测'], summary: `长列表压测条目 ${i}，用于验证筛选与渲染量级。`, system: '你是助手', template: '创意：{{brief}}，编号 {{id}}',
  }));
  const crowd300FilterBench = bench(() => orchestrator.libraryFilter(crowd300, {}, 'script', '压测'), 200);
  const crowd300TemplateBench = bench(() => crowd300.map((s) => format.renderTemplate(s.template, {brief: '压测', id: s.id})), 20);
  const crowd300CollectionJson = exporter.collectionToJSON({state: {skills: crowd300, bindings: {}, channel: {}, params: {}, brief: ''}});
  const crowd300CollectionBytes = Buffer.byteLength(crowd300CollectionJson, 'utf8');

  const run = await orchestrator.runPipeline(st, {mode: 'assemble', inputs});
  const pack = exporter.buildPack(st, run);
  const packJson = exporter.packToJSON(pack);
  const collectionJson = exporter.collectionToJSON(st);

  const srcDir = path.join(__dirname, '..', 'src');
  const srcFiles = fs.readdirSync(srcDir).filter((f) => f.endsWith('.js'));
  const srcBytes = srcFiles.reduce((sum, f) => sum + fs.statSync(path.join(srcDir, f)).size, 0);
  const htmlBytes = fs.statSync(path.join(__dirname, '..', 'index.html')).size;
  const cssBytes = fs.statSync(path.join(__dirname, '..', 'styles.css')).size;
  const assetsDir = path.join(__dirname, '..', 'assets');
  const assetFiles = fs.existsSync(assetsDir) ? fs.readdirSync(assetsDir) : [];
  const assetBytes = assetFiles.reduce((sum, f) => sum + fs.statSync(path.join(assetsDir, f)).size, 0);

  const result = {
    measuredAt: new Date().toISOString(),
    node: process.version,
    builtinSkills: catalog.BUILTIN_SKILL_MD.length,
    nodes: config.SKILL_NODES.length,
    parseBuiltin: parseBench,
    storeLoad: loadBench,
    assemblePipeline: runBench,
    libraryFilter60: filterBench,
    crowd300Filter: crowd300FilterBench,
    crowd300TemplateRender: crowd300TemplateBench,
    crowd300CollectionBytes,
    artifacts: {
      taskPackBytes: Buffer.byteLength(packJson, 'utf8'),
      taskPackSteps: pack.steps.length,
      skillCollectionBytes: Buffer.byteLength(collectionJson, 'utf8'),
      skillsInCollection: JSON.parse(collectionJson).skills.length,
    },
    source: {
      srcJsBytes: srcBytes,
      srcJsFiles: srcFiles.length,
      indexHtmlBytes: htmlBytes,
      stylesCssBytes: cssBytes,
      assetBytes,
      assetFiles: assetFiles.length,
      totalAppBytes: srcBytes + htmlBytes + cssBytes + assetBytes,
    },
  };

  const out = process.argv[2] || path.join(__dirname, '..', '..', 'artifacts', 'performance.json');
  fs.mkdirSync(path.dirname(out), {recursive: true});
  fs.writeFileSync(out, JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
}

main().catch((e) => { console.error(e); process.exit(1); });

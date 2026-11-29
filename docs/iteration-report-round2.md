# 第二轮修复迭代报告 · skill-node-workbench（2.1.0）

- 源码路径：`/home/user/.doubao/agent_mode/workspace/.sessions/38457076577998850/agents/s_000KzStgzcK/workspace/skill-node-workbench/`
- 首轮快照（复制自中断时工作区，保留首轮 + 半成品状态证据）：`/home/user/.doubao/agent_mode/workspace/.sessions/38457076577998850/agents/s_000KFcp7T2b/workspace/skill-node-workbench-round1-snapshot/`
- 首轮报告：`agents/s_000KzStgzcK/artifacts/iteration-report.md`（未覆盖）
- 首轮评审（8.17）：`agents/s_000KbmuLBQF/artifacts/review-round1.md`
- 本轮动作：仅本地修复与复测；**未写 GitHub、未建分支/PR**，等复评。
- 环境：Node v22.23.4，Headless Chromium（`--headless=new`，远程调试 9333），本地静态服务器 `127.0.0.1:8731`。

## 1. 中断状态核对

接续前先通读首轮报告、评审报告与全部源码。工作区在中断前已有一轮**半成品修改**（文件 mtime 晚于首轮报告），逐项核对后：

**保留的有效半成品工作**（已并入本轮基线，复测通过）：
- `tests/helpers/assert.js`：断言计数包装；`tests/helpers/bootstrap.js` 改为加载视图模块。
- `src/channel.js`：通道响应大小上限骨架。
- `src/importer.js` + `src/store.js`：集合导入后按节点回写 bindings、`replaceBindings` 校验丢弃缺失技能。
- `src/format.js`：ZIP 条目数量 / 解压大小 / CRC32 / 长度核对骨架。
- `tests/unit/test-channel.js`：超限用例；集成测试 3b/3c 绑定往返用例。

**复测中发现并修复的半成品缺陷**（原工作区直接跑会失败）：
1. 集成测试断言辅助文件 require 路径错误（`../../helpers/assert.js` → `../helpers/assert.js`）。
2. 任务包识别误判：`looksLikePack` 用「无 `skills` 数组」区分包/集合，但任务包本就携带技能清单，导致带清单的包被当成集合；改为优先按包 `kind` 字段识别。
3. live 模式判定只看 `store.channelReady()`，测试注入的桩通道不被采纳，live 用例退回装配；改为「注入通道或已配置通道」任一即生效。
4. 通道失败占位只写进产出表 `run.outputs`，未回写 `step.output`，失败占位断言落空；已同时回写。
5. `importPack` 成功分支不返回 `errors` 数组，断言消息取值抛 `undefined.join`；补 `errors: []` 并在测试侧做防御取值。
6. runner 在异步 IIFE 完成前就汇总计数，集成断言计数为 0；改为排空事件循环后再统计。

## 2. 第二轮改动清单（对应评审 P0/P1）

### P0-1 集合导出/导入恢复 bindings 并有往返测试
- `src/exporter.js`：集合 JSON 输出 `bindings`（节点 → 技能 id 有序数组）。
- `src/importer.js`：采纳技能后调用 `store.replaceBindings(nodeId, pkgBindings[nodeId] || [])`；包内引用但未采纳成功的条目由 `replaceBindings` 校验丢弃，不写死引用。
- 测试：
  - 集成 `tests/integration/test-flow-roundtrip.js` 用例 3b（导出集合带 bindings）、3c（导入新库后 bindings 逐节点一致）。
  - 单元 `tests/unit/test-importer.js` 覆盖 md/json/zip/包四种来源与替换确认。
  - 浏览器内复测：自定义技能绑定到 `script` 节点 → 导出集合 → 载入内存新库导入，绑定数组与技能恢复一致（见第 3 节）。

### P0-2 视图与关键交互可重复自动化测试；runner 真实断言数；可用 CI
- 新增 `tests/unit/test-views.js`（jsdom，唯一测试侧开发依赖，运行时仍零第三方依赖），覆盖：
  1. 首屏渲染：10 张技能卡片、9 个流程节点、`8/8` 绑定横幅、本地装配提示。
  2. 导航切换：流水线 / 技能库 / 拆解结果三视图显隐与空状态。
  3. 节点面板：点击剧本节点显示当前绑定技能名。
  4. 库内搜索：关键词收窄卡片且命中关键词。
  5. 库内绑定/解绑：按钮状态与 store 绑定同步往返。
  6. 上传采纳：Markdown 技能入库，卡片数 10 → 11。
  7. 结果渲染：装配跑完后结果步骤数与流水线一致。
  8. 用户内容转义：技能名中的 `<img onerror>` 不生成活标签。
- `tests/run-tests.js`：经 `helpers/assert.js` 累加真实断言数；异步用例排空后汇总；输出「N 通过，M 失败；断言 K 处」。
- 新增 `.github/workflows/ci.yml`：Node 18 / 22 矩阵，`npm ci` → `npm test` → `node scripts/measure.js`。

### P0-3 README 命令 / 未发布 URL；MIT LICENSE
- 新增 `scripts/serve.js`：零依赖 Node 静态服务器（路径越权防护、SPA 回退、MIME 表），`node scripts/serve.js [端口]`，默认 8731。
- README：删除不存在的服务器命令；在线预览 URL 标注「部署推送后生效，当前未发布」；明示通道固定参数（temperature 0.7、未设 max_tokens、5MB 响应上限、非流式）；补 `npm install`（仅装 jsdom）与 CI 说明；订正「9 个技能槽位」为「9 节点、8 个技能槽位」。
- 新增 `LICENSE`：MIT，Copyright (c) 2026 YGtemple；`package.json` `license: MIT`。

### P1-4 通道上限 / 取消停止 / ZIP 完整性
- 通道响应上限：`CHANNEL.maxResponseBytes = 5MB`；响应体按 **UTF-8 字节**口径（`TextEncoder`）判定，不只看 UTF-16 字符数；超限拒绝载入，不整体进内存；附超限桩用例。
- 取消停止：编排循环在取消信号下 `break` 提前结束，不把剩余节点压成取消占位步骤；用例断言 `cancelled === true` 且步骤数为 0。
- ZIP 完整性：条目数量上限、解压后大小上限、CRC32 校验、解压长度核对；损坏/截断/坏 CRC 夹具回归。

### P1-5 PWA PNG / CSP / 性能证据 / 字节口径
- PNG 图标：新增 `scripts/make-icons.js`（手写最小 PNG 编码 + `zlib`，零依赖），生成 `assets/icon-192.png`（192×192）与 `assets/icon-512.png`（512×512，any + maskable）；manifest 与 SW 预缓存清单同步；`index.html` 补 192 PNG favicon 链接。
- CSP：`index.html` 部署基线 meta `Content-Security-Policy`（`default-src 'self'`；脚本同源；样式同源+内联；图片同源+data:；连接同源+https+本地回环；禁 base-uri 外跳与表单提交）；`SECURITY.md` 说明 meta 边界与托管侧响应头补充建议。
- 性能证据：装配基准迭代 20 → 200；新增 60 条技能长列表筛选基准 500 次；浏览器首屏耗时存档（见下）。
- 字节口径：通道计数用字节；`measure.js` 产物与源码体积均按 `fs.statSync` 真实字节输出，报告数字取自 JSON 实测值，不估算。

## 3. 复测证据（真实重跑，非引用首轮）

### 3.1 Node 测试
| 套件 | 结果 | 断言 | 日志 |
|---|---|---|---|
| 全量（单元 + 集成） | 10 通过 / 0 失败 | 326 | `artifacts/test-run-r2.log` |
| 单元 | 9 通过 / 0 失败 | 292 | `artifacts/test-unit-r2.log` |
| 集成 | 1 通过 / 0 失败 | 34 | `artifacts/test-integration-r2.log` |
| 首轮基线回归 | 10 内置技能解析/序列化/渲染/ZIP 通过 | — | `artifacts/baseline-r2.log` |

### 3.2 性能实测（`artifacts/performance-r2.json`，Node v22.23.4）
- 内置技能解析：min 0.044ms / avg 0.067ms × 1000 次
- 仓库载入：min 0.052ms / avg 0.111ms × 100 次
- 装配流水线：min 0.023ms / avg 0.042ms × 200 次
- 60 条技能库筛选：min 0.004ms / avg 0.005ms × 500 次
- 产物：任务包 17621 B / 8 步骤；技能集合 10092 B / 10 技能
- 源码体积（真实字节）：src JS 84155 B（11 文件）、index.html 8717 B、styles.css 12410 B、assets 4620 B（4 文件），合计 109902 B

### 3.3 浏览器关键流程（`artifacts/browser-review-r2.json`，CDP 直连 Headless Chromium）
- 首屏：10 卡片、9 节点、横幅「10 个技能 · 8/8 个节点已绑定」；**页面异常 0、控制台报错 0**。
- 装配 → 任务包回读：8 步骤，包 JSON 12237 B，回读成功，还原 8 步骤。
- 集合绑定往返（浏览器内）：导出绑定 `["browser-roundtrip"]` → 新内存库导入后绑定数组一致、技能恢复、added 11 / skipped 0。
- 凭据脱敏：任务包与集合 JSON 均不含 `sk-review-secret-9999`。
- manifest：200，4 枚图标（PNG 192 any、PNG 512 any+maskable、SVG any、SVG maskable）。
- Service Worker：已注册、已接管；缓存 `skill-node-workbench.v2.1.0`，预缓存 19 条。
- 首屏耗时：DOM Interactive 201ms，DOMContentLoaded 214ms，Load 276ms；16 个资源，传输 102890 B。
- 离线复测：断网重载后 10 卡片、横幅完好、标题正常。
- 原始 CDP 日志：`artifacts/cdp-run-r2.log`；驱动脚本：`artifacts/cdp-check-r2.js`。

### 3.4 移动端 390×844（`artifacts/mobile-review-r2.json`）
- 导航无横向溢出：scrollWidth 358 = clientWidth 358；4 个按钮可见，最右按钮 right=368 ≤ 390。
- 技能库单列网格（`1fr`），10 卡片。
- 触控高度：导航按钮 40px、主按钮 42px、常规 42px；mini 30px、small 32px（已知偏低，见未解决项）。
- 截图：`artifacts/smoke-desktop-r2.png`（1280×1000）、`artifacts/smoke-mobile-r2.png`（390×844）；驱动脚本 `artifacts/mobile-check-r2.js`。

## 4. 未解决项 / 延后项

1. **流式输出**：通道仍为一次性请求/响应，SSE/流式扩展口未实现（评审 P2）。
2. **拖拽排序**：节点内技能仅支持上移/下移/解绑，未做拖拽（评审 P2）。
3. **长列表虚拟化**：未实现；当前 60 条筛选 avg 0.006ms，规模可控，待技能量增长后再评估。
4. **移动端小按钮触控高度**：mini 30px、small 32px，低于 44px 推荐值；本轮未改样式体系，留待下轮视觉走查。
5. **任务包导入策略**：保持只读快照，不把包内技能回灌技能库（刻意决策，README 与本报告已说明）。
6. **导入校验反馈**：错误经摘要返回，未做逐字段可视化面板（评审 P2）。
7. **CSP 托管头**：meta 已部署，但 `frame-ancestors`、`report-uri` 等指令需服务器响应头补充。
8. **CI 未在真实远端跑过**：工作流文件已就位，但本轮未推送 GitHub，未在 Actions 上实测；`npm ci` 依赖 lockfile 与 jsdom 开发依赖。
9. **快照 schema 自动迁移**：未实现；未来字段演进需补版本迁移策略（评审 P2）。
10. **单文件打包产物**：未做（评审 P2）。

## 5. 证据文件清单（本代理 artifacts）

| 文件 | 内容 |
|---|---|
| `iteration-round2.md` | 本报告 |
| `test-run-r2.log` / `test-unit-r2.log` / `test-integration-r2.log` | Node 测试日志与断言计数 |
| `baseline-r2.log` | 首轮基线回归日志 |
| `performance-r2.json` / `measure-r2.log` | 性能实测 JSON 与控制台输出 |
| `browser-review-r2.json` / `cdp-run-r2.log` | 桌面浏览器关键流程、PWA 离线、耗时证据 |
| `mobile-review-r2.json` | 移动视口布局与触控尺寸证据 |
| `smoke-desktop-r2.png` / `smoke-mobile-r2.png` | 桌面 / 移动截图 |
| `cdp-check-r2.js` / `mobile-check-r2.js` | CDP 复测驱动脚本（可重复执行） |

仓库内副本：`docs/iteration-report-round2.md`；首轮报告 `docs/iteration-report.md` 保持原样未覆盖。

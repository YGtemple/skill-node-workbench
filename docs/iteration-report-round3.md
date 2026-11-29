# 第三轮修复迭代报告 · skill-node-workbench（2.2.0）

- 源码路径：`/home/user/.doubao/agent_mode/workspace/.sessions/38457076577998850/agents/s_000KzStgzcK/workspace/skill-node-workbench/`
- 二轮复评（8.58，未达标）：`agents/s_000KbmuLBQF/artifacts/review-round2.md`
- 二轮报告：`agents/s_000KFcp7T2b/artifacts/iteration-round2.md`（未覆盖）；首轮报告 `docs/iteration-report.md` 保持原样。
- 本轮动作：仅本地修复与复测；**未写 GitHub、未建分支/PR、未推送远端**，等第三轮复评。
- 环境：Node v22.23.4，npm 10.9.9，Headless Chromium 146.0.7680.31，本地静态服务器 `127.0.0.1:8731`，CDP 9333。

## 1. 复核问题 → 本轮修复映射

| 二轮复核问题（review-round2.md §四/§五） | 级别 | 本轮处置 | 证据 |
| --- | --- | --- | --- |
| 5MB 上限先 `res.text()` 全量缓冲再判定，非流式限流 | P0-2 | 改为 `content-length` 预检 + `ReadableStream` 逐块按 UTF-8 字节累计，超限 `reader.cancel()` + `controller.abort()`；补流式拼合、流式超限取消流、流式中途外部中断用例；错误信息对已知 Key 掩码 | `tests/unit/test-channel.js`；`artifacts/test-run-r3.log` |
| CI 未在真实环境执行过；仅静态核验工作流 | P0-1 | 在全新干净目录仅复制候选 tracked 文件（剔除 `node_modules`、`*.log`、临时目录、本地证据），按 `npm ci && npm test && node scripts/measure.js` 模拟 CI 步骤并留完整日志；**真实 GitHub Actions 仍须达标推送后才会在 Runner 执行，文档未宣称已在 Runner 跑过** | `artifacts/ci-clean-install.log`、`ci-clean-test.log`、`ci-clean-measure.log`、`ci-clean-baseline.log` |
| `views.js` 481 行大模块；对话框/剪贴板/下载/SW 无自动化；runner 固定 400ms 排空 | P1-3 | 视图拆为 common/feedback/pipeline/library/run + 装配入口；runner 改为等待登记的用例 Promise 集合 settle；新增弹窗/剪贴板/下载/SW 三分支自动化 | `src/views-*.js`、`tests/helpers/suite.js`、`tests/unit/test-interactions.js` |
| mini 30px、small 32px 触控偏低；长列表/长步骤无压测 | P1-4 | 导航/主按钮 40px，small/mini 36px；新增 300 技能 jsdom 渲染与筛选用例；`measure.js` 补 300 条目筛选、模板渲染、集合体积基准 | `styles.css`、`tests/unit/test-longlist.js`、`artifacts/performance-r3.json` |
| 发布语义不清；artifacts 入库策略不明；CSP 缺托管头与 `frame-ancestors`；预览 URL 易误点 | P2-5 | README 增「发布语义与入库策略」小节；SECURITY 补托管侧 CSP 响应头示例与 `frame-ancestors 'self'`；预览 URL 维持「部署推送后生效」标注 | `README.md`、`SECURITY.md` |

## 2. 本轮改动清单

### 2.1 通道流式限流（`src/channel.js`）
- `concatBytes`：拼接 `Uint8Array` 分块；`readLimitedBody`：
  1. `content-length` 预检，声明长度已超限直接拒绝；
  2. 有 `res.body.getReader()` 时逐块 `reader.read()`，累计 `byteLength`，超过上限先 `reader.cancel().catch(()=>{})`，再 `controller.abort()` 并抛 `sizeLimitError`；
  3. 无流环境（旧环境/测试桩）回退 `res.text()`，仍按 `TextEncoder` UTF-8 字节口径判定。
- 非 ok 分支构造错误前，把响应片段中的已知 `cfg.api_key` 替换为 `maskKey` 掩码，401/5xx 错误信息不回显完整密钥。
- 测试桩 fetch 改为信号感知：监听 `abort` 并 reject 命名 `AbortError`，覆盖超时/外部取消/流式中断三条路径。

### 2.2 视图层拆分（`src/`）
- `views-common.js`：`esc()` 转义与子模块共享上下文（doc/nav/查询函数/状态/actions/render 槽位）。
- `views-feedback.js`：提示条、确认弹窗、剪贴板（主通道 + `execCommand` 降级）、文本下载。
- `views-pipeline.js`：横幅、节点画布、节点面板与上移/下移/解绑/编辑动作。
- `views-library.js`：技能库网格、节点/关键词筛选与库内动作。
- `views-run.js`：结果视图、编辑器、文件导入、运行控制、通道弹窗与全部事件绑定。
- `views.js`：装配入口，组合上述子模块并回填 `ctx.render` / `ctx.actions` 槽位。
- `index.html` 脚本顺序、`tests/helpers/bootstrap.js` 同步加入五个子模块；SW 预缓存清单补齐新模块。

### 2.3 测试运行机制（`tests/helpers/suite.js`、`tests/run-tests.js`）
- 异步用例经 `suite.run(fn)` 登记 Promise 到全局集合；runner `Promise.allSettled` 全部 settle 后再汇总断言与失败，不再使用固定 400ms 定时器排空。
- 失败原因收集到 `__SWB_FAILURES__`，由 runner 计入失败并打印堆栈。

### 2.4 新增自动化回归
- `tests/unit/test-interactions.js`（jsdom）：
  - 确认弹窗：确定 → `true`，取消 → `false`，`cancel` 事件（ESC）→ `false` 且弹窗关闭；
  - 剪贴板：`navigator.clipboard.writeText` 主通道写入一致；无 clipboard 时走 `execCommand` 降级，临时 textarea 用完移除；
  - 下载：生成 `download` 属性锚点、href 指向对象 URL，延时后回收对象 URL；
  - SW 守卫：不支持 `serviceWorker` 返回 false；`file:` 协议不注册；`https:` 下等待 load 后注册一次 `./sw.js`。
- `tests/unit/test-longlist.js`：合成 300 份技能入库，断言卡片总数与精确关键词筛选收窄，打印页面内渲染耗时。
- `src/app.js`：`registerServiceWorker(navigator, location, window)` 改为可注入参数，便于覆盖三分支守卫；boot 仍在 DOMContentLoaded 后组装。

### 2.5 触控与压测
- `styles.css`：`.nav-btn` 36→40px，`.btn` 38→40px，`.btn.small` 32→36px，`.mini` 30→36px。
- `scripts/measure.js`：新增 `crowd300Filter`（200 次）、`crowd300TemplateRender`（20 次 × 300 条）、`crowd300CollectionBytes`。

### 2.6 文档与发布收尾
- `package.json` / `package-lock.json` / `src/config.js` / `sw.js` 版本升至 `2.2.0`；SW 缓存名 `skill-node-workbench.v2.2.0`，旧缓存在 activate 时清理。
- README：版本与三轮报告引用；通道流式措辞；目录结构反映拆分后模块；新增「发布语义与入库策略」。
- SECURITY：托管侧 CSP 响应头示例（含 `frame-ancestors 'self'`）；通道上限改为流式措辞。
- CHANGELOG：新增 2.2.0 条目。

## 3. 复测证据（本机真实重跑，非沿用二轮）

### 3.1 Node 测试（`artifacts/`）
| 套件 | 结果 | 断言 | 日志 |
| --- | --- | --- | --- |
| 全量（单元 + 集成） | 12 通过 / 0 失败 | 357 | `test-run-r3.log` |
| 单元 | 11 通过 / 0 失败 | 323 | `test-unit-r3.log` |
| 集成 | 1 通过 / 0 失败 | 34 | `test-integration-r3.log` |
| 首轮基线回归 | 10 内置技能解析/序列化/渲染/ZIP 通过 | — | `baseline-r3.log` |

### 3.2 干净目录模拟 CI（`scratch/ci-clean-r3/`，证据日志在 `artifacts/`）
- 目录构建：全新空目录，仅复制纳入版本管理的候选文件；排除 `node_modules/`、`*.log`、`.DS_Store`、`tests/tmp/`、`dist/`、`.env*`、`baseline/tests/tmp/`、`artifacts/`，共 67 个候选文件。
- `npm ci --no-audit --no-fund`：exit 0，安装 28 个包（`ci-clean-install.log`）。
- `npm test`：exit 0，12 通过 / 0 失败，断言 357（`ci-clean-test.log`）。
- `node scripts/measure.js artifacts/performance-ci.json`：exit 0（`ci-clean-measure.log`）。
- `node baseline/tests/test-skill-format.js`：exit 0（`ci-clean-baseline.log`）。
- **声明边界**：以上为本机干净目录模拟；`.github/workflows/ci.yml` 的 Node 18/22 矩阵尚未在真实 GitHub Runner 执行，需达标首次推送后由 Actions 跑出绿。

### 3.3 性能实测（`artifacts/performance-r3.json`，Node v22.23.4）
| 指标 | min / avg | 迭代 |
| --- | ---: | ---: |
| 解析 10 份内置技能 | 0.043 / 0.070 ms | 1000 |
| store 载入 | 0.049 / 0.065 ms | 100 |
| 装配流水线（8 节点） | 0.023 / 0.044 ms | 200 |
| 60 技能库筛选 | 0.003 / 0.005 ms | 500 |
| 300 技能筛选 | 0.012 / 0.017 ms | 200 |
| 300 条模板渲染 | 0.222 / 0.326 ms | 20 |
| 300 条目集合 JSON | 116843 B | — |
| 任务包 / 技能集合 | 17621 B / 8 步；10092 B / 10 技能 | — |
| 源码体积（真实字节） | JS 91748 B / 16 文件；HTML 8959 B；CSS 12410 B；资产 4620 B / 4 文件；合计 117737 B | — |

### 3.4 浏览器关键流程（`artifacts/browser-review-r3.json`，CDP 直连）
- 首屏：10 卡片、9 节点、横幅「10 个技能 · 8/8 个节点已绑定」；**未捕获异常 0、控制台消息 0**。
- 装配 → 任务包回读：8 步骤，包 JSON 12237 B，回读成功，还原 8 步骤。
- 集合绑定往返（浏览器内）：导出绑定 `["browser-roundtrip-r3"]` → 新内存库导入后一致，技能恢复，added 11 / skipped 0。
- 凭据脱敏：任务包与集合 JSON 均不含完整密钥。
- manifest：200，4 枚图标（192 PNG any、512 PNG any+maskable、SVG any、SVG maskable）。
- Service Worker：已注册、已接管；缓存 `skill-node-workbench.v2.2.0`，预缓存 24 条。
- 页面内长列表：注入 300 份技能后 311 卡片，精确关键词收窄到 1 条，渲染 14.6ms。
- 首屏计时：DOM Interactive 421ms，DOMContentLoaded 436ms，Load 537ms；21 个资源，传输 111983 B（本轮为冷启动 + SW 安装首跑，数值含冷启动噪声）。
- 离线复测：断网重载后 10 卡片、横幅完好、标题正常。
- 桌面触控实测：导航 40px、主按钮 40px、常规 40px、mini 36px、small 36px。
- 原始日志 `scratch/cdp-run-r3.log`；驱动脚本 `scratch/cdp-check-r3.js`；截图 `artifacts/smoke-desktop-r3.png`。

### 3.5 移动端 390×844（`artifacts/mobile-review-r3.json`）
- 导航无横向溢出：scrollWidth 358 = clientWidth 358；4 按钮在屏内，末按钮 right=368 ≤ 390。
- 技能库单列网格（`1fr`），10 卡片。
- 触控高度：导航 40px、主按钮 42px、常规 42px、mini 36px、small 36px。
- 截图 `artifacts/smoke-mobile-r3.png`；驱动脚本 `scratch/mobile-check-r3.js`。

## 4. 未解决项 / 延后项（沿用二轮决策，本轮清单未要求推翻）

1. **SSE 流式输出未实现**：本轮限流改为流式读取响应，但接口仍是一次性请求/响应，未做增量输出渲染。
2. **拖拽排序未做**：节点内技能仅上移/下移/解绑，无触摸拖拽。
3. **列表虚拟化未做**：当前 300 条目筛选 avg 0.017ms、页面内渲染约 15ms，规模可控；技能量继续增长后再评估。
4. **导入逐字段校验面板未做**：错误经摘要返回并 toast，未做逐字段可视化面板。
5. **快照 schema 自动迁移未做**：未来字段演进需补版本迁移策略。
6. **单文件打包产物未做**。
7. **真实 Actions Runner / 真实模型接口 / Lighthouse / 真机手势**：本轮均未执行；live 路径仍以桩通道验证。
8. **任务包为只读快照**：不把包内技能回灌技能库（刻意决策，文档已写明）。

## 5. 证据文件清单（本代理 artifacts）

| 文件 | 内容 |
| --- | --- |
| `iteration-round3.md` | 本报告副本 |
| `test-run-r3.log` / `test-unit-r3.log` / `test-integration-r3.log` | Node 测试日志与断言计数 |
| `baseline-r3.log` | 首轮基线回归日志 |
| `ci-clean-install.log` / `ci-clean-test.log` / `ci-clean-measure.log` / `ci-clean-baseline.log` | 干净目录模拟 CI 完整日志 |
| `performance-r3.json` / `measure-r3.log` | 性能实测 JSON 与控制台输出 |
| `browser-review-r3.json` / `cdp-run-r3.log` | 桌面流程、PWA 离线、长列表、耗时证据 |
| `mobile-review-r3.json` | 移动视口布局与触控尺寸证据 |
| `smoke-desktop-r3.png` / `smoke-mobile-r3.png` | 桌面 / 移动截图 |
| `cdp-check-r3.js` / `mobile-check-r3.js` | CDP 复测驱动脚本（可重复执行，位于 scratch） |

仓库内副本：`docs/iteration-report-round3.md`；一、二轮报告保持原样未覆盖。

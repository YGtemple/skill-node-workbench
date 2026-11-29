# 更新日志

## 2.5.0 — 第六轮：视图处理器测试 / ESLint 9 门禁 / 对比度复核 / 多次冷启动与 Lighthouse 评分

### 修复与增强
- **视图处理器级测试**：新增 `tests/unit/test-view-handlers.js`，经 jsdom 真实触发 DOM 事件，覆盖运行控制（busy 早退、空创意聚焦、本地装配 / live / 强制装配分支、取消中断、通道弹窗回填）、编辑器（空技能早退、回填、校验失败不回写、校验通过回写）、运行结果（空状态、异常 / 产出分列、复制守卫与回写、任务包 / 集合导出、恢复确认往返、通道保存 / 清除 / 测试、导航与引导、参数输入、扩展名拒绝、任务包还原、解压能力降级）。全量 **13 个测试文件 / 444 处断言**。
- **覆盖率门槛上调**：c8 门槛语句 / 行 ≥90、函数 ≥80、分支 ≥68；实测语句 95.65%、行 95.65%、函数 86.47%、分支 71.55%。`views-runcontrol` 语句 100% / 分支 84%，`views-editor` 语句 100% / 分支 69.23%，`views-run` 语句 98.92% / 分支 75.6%。
- **ESLint 9 静态门禁**：由 ESLint 8.57 legacy `.eslintrc.json` 迁移到 ESLint 9.39.5 flat `eslint.config.js`。选 9.x 而非 10：ESLint 10 要求 Node ^20.19 || ^22.13，放弃 Node 18；本仓库 CI 保留 Node 18 矩阵，9.x 是最后一条兼容 Node 18.18+ 的主线。`@eslint/js`、`globals` 声明为直接开发依赖；`no-var` / `prefer-const` 为 error，`eqeqeq` / `no-unused-vars` 为 warn；零依赖 `scripts/lint.js` 门禁串联保留。
- **对比度复核**：浅底 11px 徽章文字加深——节点紫 `#5240cf` / `#efeaff` 5.97:1、分类青 `#14706b` / `#e6f7f5` 5.33:1、内置金 `#7c5210` / `#fff3e0` 6.23:1、自定义蓝 `#274f9c` / `#eaf1ff` 6.90:1、默认灰 `#6d64a8` / `#f4f2fc` 4.69:1，均达 WCAG AA 小字 4.5:1；渐变主按钮白字两端点 `#6a58e8` 5.03:1、`#5046d6` 6.59:1。
- **多次冷启动采样**：`audit.js` 每次全新上下文首航，默认 3 次（`AUDIT_COLD_RUNS` 可调），汇总 min / median / max / avg 与堆内存。
- **Lighthouse 分类评分**：新增 `scripts/lh.js` 与 `npm run lh`，接入 `lighthouse@12.8.2`（Node ≥18.16，兼容 18 / 22 矩阵），桌面形态评分性能 / 可访问性 / 最佳实践 / SEO；无浏览器时输出 skipped 并以 0 退出，不阻断流水线。
- **CI 工件**：浏览器任务补 Lighthouse 步骤，归档 audit / e2e / lighthouse JSON 与 r6 截图；E2E 夹具 id 更新为 `e2e-skill-r6`。
- **版本统一升至 2.5.0**：`package.json` / `package-lock.json` / `src/config.js` 的 `APP_VERSION` / `sw.js` 缓存名 / `index.html` 版本标签同步。

### 测试与证据（本机洁净目录模拟，非远端 Runner）
- 洁净目录 `npm ci`（added 333 packages）→ lint → test（13 通过 / 0 失败，444 断言）→ coverage（门槛通过）→ measure → baseline → audit → lh → e2e 全链路 exit 0。
- audit-ci：**14 通过 / 0 失败**；axe 违规 0、serious / critical 0、passes 19；唯一 incomplete `color-contrast` 定位 `#guideOk`（渐变背景 axe 无法测算，静态端点比值已达 AA）；冷启动 load min 309 / median 431 / max 516 / avg 419ms，暖启动 193ms；300 长列表 310 卡片渲染 49.9ms、筛选收窄到 1 条；SW 缓存 `skill-node-workbench.v2.5.0` 26 条。
- lighthouse-ci：**性能 99 / 可访问性 100 / 最佳实践 100 / SEO 100**；FCP 327.0ms、LCP 452.3ms、TBT 0ms、CLS 0.06、SI 456.4ms。
- e2e-ci：**21 通过 / 0 失败**，未捕获异常 0、控制台错误 0；剪贴板回读 2066 字符；集合 7190B / 10 技能，任务包 12249B；离线重载 11 张卡片；390 视口可见按钮高度均 ≥44px。
- 边界声明：真实 GitHub Actions Runner 仍未执行（受「达标后再推送」顺序约束）；Node 18 矩阵仅在本机 Node 22 模拟；以上为本地全新干净目录结果，不等同远端流水线已绿。

### 已知保留 / 延后
- Lighthouse 建议项：未压缩 JS（约 9KiB）、文本压缩（约 68KiB，由托管侧 gzip / br 负责）、渲染阻断资源提示；本项目保持零构建，未引入打包压缩步骤。
- SSE 增量输出、通道参数（temperature / max_tokens）入 UI、触摸拖拽排序、列表虚拟化、集合导入逐字段可视化面板、通道响应内容结构校验：均为既定延后项。
- 无 APK：这是浏览器 / PWA 工作台，属既定产品边界。

## 2.4.0 — 第五轮：成熟驱动浏览器回归 / axe 审计 / ESLint 与覆盖率门槛

### 修复与增强
- **浏览器回归迁移到 Playwright-core**：删除自研 CDP 辅助 `scripts/cdp-client.js`，新增 `scripts/pw-client.js` 与基于 `playwright-core@1.49` 的 `scripts/e2e.js`；复用本机已安装的 Chromium（`executablePath` 探测，不下载浏览器）。覆盖通道/确认/编辑器/引导弹窗、授权环境剪贴板写入与回读、`download` 事件捕获集合与任务包 Blob、真实 `file input` 集合导入、UI 绑定/解绑/重绑往返、SW 注册与应用壳缓存、390 视口触控命中、`context.setOffline` 断网重载；等待为自实现轮询断言（规避 CSP `unsafe-eval` 限制），任一检查失败或出现未捕获异常/控制台错误即以非零退出。
- **axe-core 可访问性审计**：`scripts/audit.js` 经 init script 注入 `axe-core@4.14`，输出违规规则/影响级别/节点与失败摘要；保留控件可访问名、图片 alt、地标、对话框标注、焦点可见、减少动效等手工采样。修复 1 处 `serious` 对比度违规：品牌紫 `#7c6cf0`（白底 3.99:1）加深为 `#6a58e8`（5.03:1），theme-color/manifest 同步。
- **性能与内存采样**：审计记录冷启动（全新上下文首次导航）与暖启动（同页重载）两组 `navigation` 计时、`performance.memory` 堆内存，以及 300 条合成技能长列表渲染/筛选耗时与渲染后堆内存；`measure.js` 继续输出解析/载入/装配/筛选/模板渲染/产物体积基准。
- **ESLint 接入**：新增 `.eslintrc.json` / `.eslintignore`（ESLint 8.57，legacy 配置），`npm run lint` 串联零依赖静态门禁与 `eslint src scripts tests`；修复 1 处不规则空白（`format.js` 正则内字面 BOM 改为 `\uFEFF` 转义）与 1 处未使用变量。
- **覆盖率门槛**：新增 `c8@9.1` 采集 `src/**` 覆盖率，`npm run test:coverage` 带门槛（语句/行 ≥85、函数 ≥60、分支 ≥60）；视图事件绑定类未覆盖分支由浏览器 E2E 补充，门槛按逻辑层实测设定，不为拆模块而拆。
- **CSP 修正**：移除 `connect-src` 中两条格式错误、被浏览器忽略的 `http://localhost:` / `http://127.0.0.1:` 源；`connect-src` 收敛为 `'self' https:`；`SECURITY.md` 说明 http 本机/LAN 通道需在托管响应头按 scheme+host+端口显式放行。
- **CI 纳入**：`.github/workflows/ci.yml` 的测试矩阵加入覆盖率步骤，浏览器任务沿用 audit/E2E 并上传 JSON 与截图工件；脚本与证据产物命名更新为 r5。
- **版本统一升至 2.4.0**：`package.json` / `package-lock.json` / `src/config.js` 的 `APP_VERSION` / `sw.js` 缓存名 / `index.html` 版本标签同步。

### 测试与证据（本机洁净目录模拟，非远端 Runner）
- 单元 11 文件 + 集成 1 文件，**376 处断言**全部通过（单元 342 + 集成 34）；覆盖率：语句 91.14%、行 91.14%、函数 73.37%、分支 68.64%，均达门槛。
- 本机 Headless Chromium 146：E2E **21 通过 / 0 失败**，未捕获异常 0、控制台错误 0；剪贴板回读 2066 字符；集合下载 7190B / 10 技能，任务包 12249B；离线重载 11 张技能卡片；390 视口可见按钮最小高度均 44px。
- 审计 **13 通过 / 0 失败**：axe 违规 0（serious/critical 0，passes 19，incomplete 1 条 `color-contrast` 为隐藏元素不可测算）；冷启动 load 439ms、暖启动 188ms，冷启动堆 6.49MB、暖启动 10.36MB、长列表渲染后 16.63MB；300 长列表整库渲染 14.0ms、精确筛选收窄到 1 条；SW 缓存 `skill-node-workbench.v2.4.0` 26 条。
- 边界声明：真实 GitHub Actions Runner 仍未执行（受「达标后再推送」顺序约束）；以上为本地全新干净目录 `npm ci` 后的模拟结果，不等同远端流水线已绿。

## 2.3.0 — 第四轮：真实浏览器 E2E / 审计门禁 / 上手引导

### 修复与增强
- **真实浏览器 E2E 回归**：新增 `scripts/cdp-client.js`（CDP 直连、拉起静态服务与 headless Chromium，零 npm 浏览器依赖）与 `scripts/e2e.js`，在真实 Chromium 中覆盖通道/确认/编辑器弹窗、剪贴板、下载锚点与 Blob 内容捕获、真实 `file input` 集合导入、UI 绑定/解绑/重绑往返、SW 注册与应用壳缓存、390 视口触控命中、断网重载与未捕获异常采集；无可用浏览器时输出 `skipped` 并以 0 退出，不阻断流水线。
- **修复浏览器 File 读取缺陷**：浏览器 `File.text` 是异步方法，原 `file.text || await file.text()` 因方法引用为真值而从未调用，导致 JSON/Markdown 导入在真实浏览器解析失败（jsdom 桩上无该方法，单测未暴露）；改为 `readText()` 统一判定「方法则调用、否则取字符串」，md/json 共用；补方法式 `text` 的回归用例。
- **浏览器审计脚本** `scripts/audit.js`：真实 Chromium 采样首屏计时与资源体积、无障碍检查项（控件可访问名、图片 alt、地标、对话框 `aria-labelledby`、焦点可见样式、减少动效适配）、300 条合成技能长列表整库渲染/精确筛选耗时与 SW 状态，输出结构化 JSON。
- **门禁与脚本纳入 npm / CI**：新增 `npm run lint`（零依赖静态门禁）、`npm run audit`、`npm run e2e`；`.github/workflows/ci.yml` 挂载 lint → test → measure，并新增浏览器 audit 与 E2E 任务，证据 JSON/截图留存为工件。
- **触控命中统一 44px**：`nav-btn` / `btn` / `btn.small` / `mini` 最小高度全部 44px，390 视口实测无低于 44px 的可见按钮。
- **上手引导**：首次访问自动弹出四步引导（写创意 → 看绑定 → 装配/拆解 → 导出交接），可随时经「上手引导」按钮重开；品牌区展示当前版本号。
- **版本统一升至 2.3.0**：`package.json` / `package-lock.json` / `src/config.js` 的 `APP_VERSION` / `sw.js` 缓存名同步；旧缓存 activate 时清理。

### 测试与证据
- 单元 11 文件 + 集成 1 文件，**376 处断言**全部通过（单元 342 + 集成 34）；洁净目录 `npm ci` 安装 28 包，lint / test / measure / audit / E2E 均 exit 0。
- 真实 Headless Chromium 146：E2E **19 通过 / 0 失败**，未捕获异常 0、控制台报错 0；审计 **11 通过 / 0 失败**；300 长列表整库渲染约 14.5ms，精确关键词筛选收窄到 1 条。
- 边界声明：真实 GitHub Actions Runner 仍未执行（受「达标后再推送」顺序约束）；CI 中 audit/e2e 在 Runner 未装浏览器时按 skipped 处理，不等同远端流水线已绿。

## 2.2.0 — 第三轮修复（二轮复评 8.58 未达标项闭环）

### 修复
- **通道流式限流**：响应体改用 `res.body.getReader()` 逐块读取并按 UTF-8 字节累计；`content-length` 预检超限、流式累计超限均立即 `reader.cancel()` 并 `controller.abort()`，不把整段响应读入内存；无流环境回退 `res.text()` 仍按字节判定。错误信息对已知 API Key 做掩码替换，不回显完整密钥。
- **干净目录模拟 CI**：在全新目录仅复制纳入版本管理的候选文件（剔除 `node_modules`、`*.log`、临时目录与本地证据），按 `npm ci && npm test && node scripts/measure.js` 模拟 CI 步骤并留存完整日志。真实 GitHub Actions 需达标推送后才会在 Runner 上运行，文档未宣称已在 Runner 执行。
- **视图层拆分**：原 481 行 `views.js` 单模块拆为 `views-common`（上下文/转义）、`views-feedback`（提示条/弹窗/剪贴板/下载）、`views-pipeline`（横幅/画布/节点面板）、`views-library`（库网格与动作）、`views-run`（结果/编辑器/导入/运行控制/事件绑定）与 `views.js` 装配入口。
- **测试运行机制**：runner 不再用固定 400ms 定时器排空；异步用例经 `tests/helpers/suite.js` 登记 Promise 集合，`Promise.allSettled` 全部 settle 后再汇总断言与失败。
- **交互自动化回归**：新增 `test-interactions.js`，覆盖确认弹窗确定/取消/ESC cancel、剪贴板 `navigator.clipboard` 主通道与 `execCommand` 降级、下载锚点属性与对象 URL 回收、Service Worker 注册三分支守卫（不支持 / `file:` / `http(s)`）。
- **触控与长列表**：导航与主按钮最小高度提到 40px，`small`/`mini` 提到 36px；新增 300 份合成技能的长列表 jsdom 渲染与筛选用例，`measure.js` 增加 300 条目筛选、模板渲染与集合体积基准。
- **文档收尾**：说明 `private: true`（不发布 npm）与 MIT 许可并存的发布语义；列明入库文件与本地证据（`artifacts/`、日志）忽略策略；SECURITY 补充托管侧 CSP 响应头示例与 `frame-ancestors 'self'` 说明。

### 测试与证据
- 单元 11 文件 + 集成 1 文件，357 处断言全部通过；干净目录 `npm ci` 安装 28 个包、`npm test` 12 通过 0 失败、`measure` 与 baseline 格式校验均通过。
- 长列表基准：300 条目筛选均值 0.017ms、模板渲染 300 份均值 0.321ms、集合 JSON 116843B；应用壳总览 117737B / 16 个 JS 文件。

## 2.1.0 — 第二轮修复（评审 P0/P1 闭环）

### 修复
- **集合导出/导入绑定往返**：集合 JSON 携带 `bindings`；导入时按节点回写包内绑定，缺失条目跳过并在摘要中标注；新增单元与集成往返断言。
- **视图层自动化测试**：新增 `tests/unit/test-views.js`（jsdom），覆盖首屏渲染、导航切换、节点面板、库内绑定/解绑、搜索筛选、上传采纳、结果渲染与用户内容转义。
- **测试断言计数**：runner 经 `tests/helpers/assert.js` 包装 `node:assert`，输出真实断言数；异步用例先排空事件循环再汇总。
- **CI**：新增 `.github/workflows/ci.yml`，Node 18 / 22 矩阵执行测试与性能测量。
- **文档与许可证**：补齐零依赖本地服务器 `scripts/serve.js`；README 更正启动命令、标注在线预览需部署后生效、明示通道固定参数（temperature 0.7、无 max_tokens、5MB 响应上限、非流式）；新增 MIT `LICENSE`。
- **PWA 图标**：新增 192 / 512 PNG 图标（`scripts/make-icons.js` 零依赖生成），manifest 与 Service Worker 缓存清单同步更新。
- **CSP**：`index.html` 部署基线 `Content-Security-Policy` meta；`SECURITY.md` 说明托管侧可再下发等价响应头。
- **通道响应上限**：响应体按 UTF-8 字节口径上限 5MB，超出拒绝载入；补充超限用例。
- **取消停止**：编排循环收到取消信号后提前终止，不再把剩余节点压成取消占位步骤。
- **ZIP 完整性**：条目数量、解压后大小、CRC32 与解压长度核对，损坏夹具回归。
- **任务包识别**：`looksLikePack` 依据包 `kind` 字段识别，避免携带技能清单的任务包被误判为集合。
- **失败占位回写**：通道失败时失败占位同时写入步骤输出与下游产出表。

### 测试与证据
- 单元 9 文件 + 集成 1 文件，326 处断言全部通过；装配基准迭代数 20 → 200，新增 60 条技能长列表筛选基准（500 次）。
- Headless Chromium 复测：0 页面异常、0 控制台报错；集合绑定浏览器内往返一致；离线重装 10 卡片与横幅完好。

## 2.0.0 — 重构版（本地无密钥可跑通保持不变）

### 架构拆分（基线 `app.js` 单文件 33.4KB → 11 个边界明确的模块）

- `config.js`：节点定义、白名单、默认参数、通道与存储常量。
- `format.js`：Markdown 解析 / 序列化 / 模板渲染 / 占位符 / ZIP 读取（纯函数，浏览器与 Node 共用）。
- `schema.js`：技能、技能集合、任务包校验；凭据字段深拷贝剥离。
- `catalog.js`：内置技能数据从逻辑中抽出。
- `store.js`：状态、持久化、绑定、通道、运行记录；变更集中收口。
- `orchestrator.js`：变量装配与流水线执行，通道依赖注入，可在 Node 下用替身测试。
- `channel.js`：OpenAI 兼容通道，独立于视图与状态。
- `importer.js` / `exporter.js`：导入解析采纳、集合与任务包构建/校验/回读。
- `views.js`：DOM 渲染与事件绑定；`app.js`：启动组装与 SW 注册。

### 功能与校验

- 技能 schema 校验：id/名称/节点/kind/版本/段落合法性；未知占位符告警；脏技能在载入时跳过并提示。
- 任务包：补齐**导入**链路——读取 `.json` 任务包、校验结构、还原为只读运行记录；导出物包含技能清单与交接说明。
- 技能集合导出/导入闭环；同 id 替换仍需确认。
- 空状态与错误状态：未绑定节点、筛选无结果、无运行记录、上传失败、通道异常、损坏本地存储均有明确提示。
- 持久化：版本化存储键，损坏 JSON 兜底默认状态，载入时清洗指向已删技能的绑定；写入失败有提示。

### 通道工程

- 超时（默认 30s，`AbortController`）、有限重试（默认 2 次，指数退避，仅对 429/5xx/网络错误重试）、运行中可取消。
- 接口地址协议校验（仅 http/https）；错误信息截断且不回显密钥；测试连接结果脱敏（仅留 Key 末四位）。
- 模型产出解析兼容 `message.content` / `message.text`；缺内容给明确错误。
- 本地装配产出为显式占位符，不伪造生成结果；通道失败只记错误与失败占位。

### ZIP 与格式

- 严格校验 EOCD、中央目录签名、本地头签名、偏移越界；未知压缩方式抛明确错误（不再静默跳过）。
- 回归夹具覆盖 store 与 deflate-raw 两种压缩；含损坏与非法压缩方式用例。

### 前端体验

- 响应式：桌面画布横向滚动，小屏节点纵向堆叠、表单单列、导航自适应；触摸目标 ≥ 30–38px。
- 无障碍：跳转链接、表单 label、`aria-current` / `aria-live` / `role=status`、对话框标注、焦点可见样式、`prefers-reduced-motion` 适配。
- PWA：`manifest.webmanifest` + `sw.js` 应用壳缓存；SW 不缓存跨域与通道响应。
- 清理：删除基线提交的 `tests/tmp/` 残留；新增 `.gitignore`。

### 测试与实测

- 单元：格式、schema、store、编排、通道、导入、导出、ZIP 夹具共 8 个文件；集成：装配 → 任务包回读 → 集合恢复 → 通道下游传递 → 脱敏全流程。
- 性能实测脚本 `scripts/measure.js`，结果见 `docs/iteration-report.md` 与 `artifacts/performance.json`。
- 真实浏览器冒烟：Headless Chromium 加载首页，技能卡片与节点绑定正常渲染。

### 安全隐私（相对基线无回退）

- 仍无硬编码凭据；Key 仅存本机 `localStorage`，不进入导出物；所有进入 `innerHTML` 的内容经转义。
- 新增：导出物统一经凭据字段剥离；通道错误与测试连接不回显完整 Key。

## 1.0.0 — 基线（main 分支快照）

- 9 节点流水线、10 个内置技能、技能上传（.md/.zip/.json）、绑定/排序/解绑、本地装配、可选模型通道、任务包导出。
- 仅格式层有 `node:assert` 单元测试；`app.js` 单文件；通道无超时/重试/取消；无 PWA；`tests/tmp/` 残留。
- 基线证据与逐缺陷核对见 `docs/iteration-report.md` 与 `artifacts/baseline-evidence.md`。

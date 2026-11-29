# 第五轮修复迭代报告 · skill-node-workbench（2.4.0）

- 评审基线：第四轮独立复评 **8.90（< 9.00，未达标）**，无阻断缺陷，未过线集中在证据面（成熟驱动 / 评分 / 覆盖率 / 稳定基线）与发布说明口径。
- 本轮目标：**最小收尾，不扩产品边界**。沿用既定边界（纯静态 PWA、无账号后端、live 通道桩验证、SSE/拖拽/虚拟化/逐字段面板等延后项保持不变）。
- 运行环境（本机）：Node `v22.23.4`，npm `10.9.9`，Headless Chromium `146.0.7680.31`，2026-11-29（UTC+8）。
- 证据口径：下文所有 JSON / 截图 / 日志均为**本机洁净目录模拟**所得；**真实 GitHub Actions Runner 尚未执行**（受「达标后再推送」顺序约束），未向任何远端仓库写入内容。

## 一、复评扣分点 → 本轮动作 → 本地证据

| 第四轮问题（级别） | 本轮动作 | 本地证据 |
| --- | --- | --- |
| 浏览器回归为自研 headless CDP；剪贴板在无权限环境仅验证降级（P0-2） | 迁移到 `playwright-core@1.49`（成熟驱动，复用本机 Chromium，不下载浏览器）；`context.grantPermissions` 授予剪贴板权限；`waitForEvent('download')` 捕获下载；`context.setOffline` 模拟断网；自实现轮询等待（规避 CSP `unsafe-eval`）；失败即非零 | `artifacts/e2e-r5.json`：**21 通过 / 0 失败**，pageErrors 0、consoleErrors 0；剪贴板回读 **2066 字符 / ok**；集合与任务包下载事件捕获并解析（§四） |
| 缺 Lighthouse / 等价可访问性评分，无稳定冷启动与内存基线（P0-2 / P1-4） | 接入 `axe-core@4.14` init script 注入扫描，输出违规规则 / 影响级别 / 节点 / 失败摘要；审计采样冷启动（全新上下文首航）与暖启动（重载）两组计时、`performance.memory` 堆内存、300 长列表渲染后内存 | `artifacts/audit-r5.json`：**13 通过 / 0 失败**；axe 违规 **0**（serious/critical 0，passes 19，incomplete 1）；冷/暖启动计时与三组堆内存（§五） |
| 静态门禁仅 `node --check`，无 ESLint / 覆盖率（P1-3） | 接入 `eslint@8.57`（legacy `.eslintrc.json`），`npm run lint` 串联零依赖门禁与 ESLint；`c8@9.1` 采集 `src/**` 并设门槛；不为拆而拆，`views-run.js` 维持现状 | ESLint 0 错误 0 告警；覆盖率语句 91.14% / 行 91.14% / 函数 73.37% / 分支 68.64%，达门槛（§四） |
| 版本/CHANGELOG/发布说明；预览 URL 与托管 CSP（P2-5） | 统一升至 2.4.0；README 明确区分本地证据与待执行 Runner；预览 URL 标注部署前不可访问；SECURITY 修正 CSP 示例并说明 http 本机/LAN 通道放行方式 | `package.json` / lock / `config.APP_VERSION` / `sw.CACHE_NAME` / `index.html` 标签一致 2.4.0；CHANGELOG 2.4.0 条目；§六 |

## 二、本轮改动清单

### 代码与脚本
- **删除** `scripts/cdp-client.js`（自研 CDP 辅助）；**新增** `scripts/pw-client.js`（浏览器探测、静态服务拉起、Playwright 上下文辅助，e2e/audit 复用）。
- **重写** `scripts/e2e.js`：Playwright-core 驱动；分组切到对应视图后点击；覆盖弹窗（通道 / 确认 / 编辑器 / 引导）、剪贴板授权回读、下载事件与 Blob 内容、真实 `file input` 集合导入、UI 绑定往返、SW 注册/缓存、390 视口触控、断网重载、异常与控制台错误采集。
- **重写** `scripts/audit.js`：axe-core 扫描、冷/暖启动计时、堆内存采样、300 长列表、SW 状态；保留手工无障碍采样（可访问名 / alt / 地标 / 对话框标注 / 焦点可见 / 动效降级）。
- **修复对比度**：品牌紫 `#7c6cf0`（白底 3.99:1，axe `serious`）加深为 `#6a58e8`（5.03:1）；`theme-color`、manifest 同步；焦点/投影 rgba 随新色值调整。
- **修复 CSP**：移除 `connect-src` 中两条格式错误、被浏览器忽略的 `http://localhost:` / `http://127.0.0.1:`；收敛为 `'self' https:`。
- **ESLint 修复**：`src/format.js` 正则内字面 BOM 改为 `\uFEFF` 转义（消除 irregular-whitespace）；测试未使用变量改名 `_summary3`。

### 配置与工程
- `package.json`：版本 2.4.0；新增 `test:coverage`；`lint` 串联静态门禁 + ESLint；`c8` 门槛配置（语句/行 ≥85、函数 ≥60、分支 ≥60，`include: src/**`）。
- `.eslintrc.json` / `.eslintignore`：ESLint 8 legacy，node + browser 环境，忽略 `node_modules/`、`artifacts/`、`coverage/`。
- `.github/workflows/ci.yml`：测试矩阵加入覆盖率步骤；浏览器任务沿用 audit / e2e 并上传 JSON 与截图工件；产物命名更新为 r5。
- `.gitignore`：补 `coverage/`。
- 版本四处一致：`package.json`、`package-lock.json`、`src/config.js` 的 `APP_VERSION`、`sw.js` 的 `CACHE_NAME=skill-node-workbench.v2.4.0`，`index.html` 版本标签同步。

### 文档
- `README.md`：版本与第五轮报告引用；测试/覆盖率/审计/E2E 命令；驱动说明；本地证据与 Runner 待执行的口径区分；目录结构同步。
- `CHANGELOG.md`：2.4.0 条目（改动、测试与证据、边界声明）。
- `SECURITY.md`：开发期工具链依赖说明；CSP 示例去掉无效回环源；http 本机/LAN 通道放行说明。

## 三、保留项（未回退、未重做）

- 既有测试基线：**12 测试文件、376 断言**（单元 342 + 集成 34）全部保留。
- 44px 触控命中、bindings 白名单逐字段校验、views 拆分、零依赖 `lint.js` 资源/登记/离线核对、ZIP 完整性、通道超时/重试/取消/脱敏/流式限流等前几轮成果保持不变。
- 运行时页面仍零第三方依赖；新增依赖全部在 `devDependencies`（`jsdom`、`playwright-core`、`axe-core`、`eslint`、`c8`），不进入页面运行时，不被 SW 缓存。

## 四、验证结果（本机）

### 4.1 单元 + 集成测试与覆盖率

| 命令 | 结果 |
| --- | --- |
| `npm test` | **12 通过，0 失败；断言 376 处**（单元 11 / 集成 1） |
| `npm run lint` | 零依赖门禁 + ESLint 均 exit 0；43 个 JS 语法核对、22 HTML 引用、25 SW 条目 |
| `npm run test:coverage` | exit 0；门槛通过 |

覆盖率总览（`c8`，`src/**`）：

| 维度 | 实测 | 门槛 |
| --- | ---: | ---: |
| 语句 | 91.14% | ≥85% |
| 行 | 91.14% | ≥85% |
| 函数 | 73.37% | ≥60% |
| 分支 | 68.64% | ≥60% |

> 说明：未覆盖分支集中在视图事件绑定类模块（`views-runcontrol` / `views-editor` / `views-run`），这部分由浏览器 E2E 真实点击补充；逻辑层（store / schema / channel / exporter / importer / orchestrator）覆盖率均在 89% 以上。

### 4.2 真实浏览器 E2E（`artifacts/e2e-r5.json`，Playwright-core + Chromium 146）

**21 通过 / 0 失败；未捕获异常 0；控制台错误 0。**

| 分组 | 实测 |
| --- | --- |
| 首屏 | 卡片 ≥9、节点 9、应用可用 |
| 引导 / 通道弹窗 | 首访自动弹出可关闭，按钮可重开；通道弹窗可打开/关闭 |
| 恢复确认 | 取消不改计数；确定后提示「内置技能已恢复」 |
| 本地装配 | steps=8，mode=assemble |
| 剪贴板 | toast「全部提示词已复制」；授权环境回读 **2066 字符（clipboardRead=ok）** |
| 下载 | 集合 `技能集合.json` **7190B / 10 技能**；任务包 `任务包-2026-11-29.json` **12249B**，JSON 可解析、非空 |
| 集合导入 | 真实 `file input` 导入 `e2e-skill-r5`，`bindings.script=[e2e-skill-r5]` |
| 绑定往返 | 取消绑定 → 绑定到节点 → 取消绑定 |
| 编辑器 | 打开并回显技能；可取消关闭 |
| Service Worker | registered / controller=true；缓存 `skill-node-workbench.v2.4.0`，**26 条** |
| 390×844 触控 | nav-btn n=5 minHeight=44；small n=2 minHeight=44；mini n=55 minHeight=44 |
| 断网 | `setOffline` 重载，本地库 **11 张卡片**，横幅完好 |

截图：`artifacts/e2e-desktop-r5.png`、`artifacts/e2e-mobile-r5.png`。

### 4.3 浏览器审计（`artifacts/audit-r5.json`）

**13 通过 / 0 失败；未捕获异常 0；控制台错误 0。**

- **axe-core**：违规 **0**，serious/critical **0**，passes **19**，incomplete **1**（`color-contrast`，隐藏/不可测算元素，非违规；手工采样 unnamed=[]、图片缺 alt=[]）。
- **启动计时**：冷启动 dCL 394ms / DCL 445ms / load **439ms**；暖启动 dCL 170ms / DCL 177ms / load **188ms**；资源 20 个、115594B。
- **堆内存**（`performance.memory.usedJSHeapSize`）：冷启动 **6.49MB**、暖启动 **10.36MB**、300 长列表渲染后 **16.63MB**。
- **300 长列表**：注入 300，共 **310 卡片**，整库渲染 **14.0ms**；精确关键词筛选收窄到 **1 条**，筛选 0.6ms。
- SW：注册、接管，缓存 v2.4.0 / 26 条；页面版本 2.4.0。

### 4.4 纯函数性能基准（`artifacts/performance-r5.json`）

| 指标 | min / avg ms | 迭代 |
| --- | ---: | ---: |
| 解析 10 内置技能 | 0.043 / 0.071 | 1000 |
| store 载入 | 0.050 / 0.068 | 100 |
| 装配流水线（8 节点） | 0.023 / 0.046 | 200 |
| 60 技能库筛选 | 0.004 / 0.005 | 500 |
| 300 技能筛选 | 0.012 / 0.018 | 200 |
| 300 条模板渲染 | 0.223 / 0.333 | 20 |

产物：300 条目集合 JSON 116843B；任务包 17621B / 8 步；技能集合 10092B / 10 技能。源码合计 124222B（JS 96595B / 18 文件，HTML 10460B，CSS 12547B，资产 4620B / 4）。

### 4.5 洁净目录 CI 模拟

全新空目录复制纳入版本管理的候选文件（剔除 `node_modules`、`artifacts/`、`coverage/`、日志、临时目录），按 CI 顺序执行：

| 步骤 | 退出码 |
| --- | ---: |
| `npm ci` | 0（added 157 packages） |
| `npm run lint`（静态门禁 + ESLint） | 0 |
| `npm test` | 0（12 通过 / 376 断言） |
| `npm run test:coverage` | 0（门槛通过） |
| `npm run measure -- artifacts/performance-ci.json` | 0 |
| `npm run audit -- artifacts/audit-ci.json` | 0（13 / 0） |
| `npm run e2e -- artifacts/e2e-ci.json` | 0（21 / 0） |

模拟产物：`artifacts/audit-ci.json`、`artifacts/e2e-ci.json`、`artifacts/performance-ci.json`、r5 截图；完整日志归档于本代理 `artifacts/ci-*-r5.log`。

## 五、证据性质与发布说明（如实声明）

- **真实 GitHub Actions Runner 未执行**：Node 18/22 矩阵仅在本机 Node 22 模拟；Runner 浏览器环境、远端工件归档均待达标推送后由 Actions 出绿。本地洁净目录全绿**不等同**远端流水线已绿，报告 / README / CHANGELOG 均未虚称已在 Runner 跑过。
- **预览 URL**：`https://ygtemple.github.io/skill-node-workbench/` 在首次推送并完成 GitHub Pages 部署前**不可访问**；当前改动仅在本地工作区。
- **CSP 发布说明**：meta CSP 不支持 `frame-ancestors`、`report-uri`，需托管侧响应头补齐（示例见 `SECURITY.md`）。若通道指向 **http** 本机/LAN 地址（非 `https:`），须在托管响应头 `connect-src` 按 scheme+host+端口显式写出该来源；裸 `http://localhost:` 这类缺端口写法不是合法源，已从策略移除。
- 无 Lighthouse 完整评分：本轮以 axe-core 作为等价可访问性引擎，性能/内存来自真实 Chromium `performance` 条目；真机触摸手势、云真机采样仍未做。

## 六、未决与延后项（既定边界，本轮不扩）

- 真实 Runner 出绿与远端工件归档：待达标推送后执行。
- SSE 增量输出、通道参数（temperature / max_tokens）入 UI、触摸拖拽排序、列表虚拟化、集合导入逐字段可视化面板、通道响应内容结构校验：均为既定延后项。
- 任务包内 `skills` 不回灌技能库（刻意只读快照）；live 链路仍以桩通道验证，未调用真实模型。
- axe 1 条 incomplete `color-contrast` 为隐藏元素不可测算；如后续新增可见文本，需再过一次对比度核对。

## 七、产物清单

- 源码：`agents/s_000KzStgzcK/workspace/skill-node-workbench/`（v2.4.0）。
- 本机证据：`artifacts/e2e-r5.json`、`artifacts/audit-r5.json`、`artifacts/performance-r5.json`、`artifacts/e2e-desktop-r5.png`、`artifacts/e2e-mobile-r5.png`。
- 洁净目录模拟产物：`artifacts/audit-ci.json`、`artifacts/e2e-ci.json`、`artifacts/performance-ci.json`。
- 本代理归档日志：`artifacts/ci-install-r5.log`、`ci-lint-r5.log`、`ci-test-r5.log`、`ci-coverage-r5.log`、`ci-measure-r5.log`、`ci-audit-r5.log`、`ci-e2e-r5.log`。

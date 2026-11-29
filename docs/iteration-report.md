# skill-node-workbench 深度重构 · 迭代报告

- 仓库：`YGtemple/skill-node-workbench`，分支 `main`
- 本轮性质：本地重构，**未写远端、未建分支、未发 PR**；推送须等独立评分达到 9.0 之后
- 报告生成时间：2026-11-28（UTC+8），本机 Node `v22.23.4`
- 交付形态：浏览器 Web / PWA，不为 APK 而 APK

## 1. 基线证据

基线为 `main` 分支快照，经 GitHub Remote `get_file_contents` 逐文件只读拉取，镜像在 `workspace/skill-node-workbench/baseline/`。远端 blob SHA、大小与基线实测记录见 `artifacts/baseline-evidence.md`。

关键基线文件：

| 路径 | 大小(B) | 说明 |
| --- | ---: | --- |
| `app.js` | 33404 | 视图、事件、上传解析、模型调用、导出、编辑器混在单文件 IIFE |
| `index.html` | 6604 | 页面骨架 |
| `styles.css` | 11146 | 基线样式 |
| `lib/skill-format.js` | 7286 | 格式解析（基线唯一有测试的层） |
| `skills/builtin.js` | 7905 | 10 份内置技能 |
| `tests/test-skill-format.js` | 3825 | 仅格式层 `node:assert` 用例 |
| `tests/fixtures/sample.zip` | 888 | 二进制，连接器未能解析取回（SHA 已留证） |

基线测试在本地镜像复跑：`node tests/test-skill-format.js`，exit 0；ZIP 用例因原夹具缺失被跳过。

### 基线加权分（审计口径，非本次自评）

来自 `candidate-audit-c.md`，权重：功能 20%、架构 15%、测试稳定 15%、移动可用 15%、安全隐私 10%、性能 10%、产品市场 10%、文档发布 5%。

| 维度 | 分 | 加权 |
| --- | --: | --: |
| 功能 | 72 | 14.40 |
| 架构 | 66 | 9.90 |
| 测试稳定 | 55 | 8.25 |
| 移动可用 | 55 | 8.25 |
| 安全隐私 | 78 | 7.80 |
| 性能 | 70 | 7.00 |
| 产品市场 | 58 | 5.80 |
| 文档发布 | 70 | 3.50 |
| **总分** | | **64.90** |

### 基线缺陷（十条，逐条在本轮对应处置）

1. UI/编排层无测试 —— 本轮补编排、通道、导入、导出、集合校验用例；视图层受环境限制见第 7 节未解决项。
2. `tests/tmp/` 残留入库、无 `.gitignore` —— 残留不进入发布树，新增 `.gitignore`。
3. `app.js` 33.4KB 单文件 —— 按真实边界拆为 11 个模块（见第 2 节）。
4. 通道 fetch 无超时/重试/取消 —— 本轮补齐 AbortController 超时、有限重试、退避、可取消与错误脱敏。
5. ZIP 校验不足、未知压缩方式静默跳过 —— 本轮加签名/偏移/压缩方式严格校验与明确错误。
6. 无 PWA —— 本轮补 manifest、Service Worker、本地图标。
7. 示例 md 重复 —— 发布树只保留一份示例。
8. 任务包只能导出不能导入 —— 本轮补导入、结构校验与只读运行记录还原。
9. 持久化无版本/兜底/校验 —— 本轮版本化键、损坏兜底、脏技能丢弃、绑定清理。
10. 空/错误状态有限 —— 本轮补齐未绑定、筛选无结果、运行空、上传失败、通道失败、存储损坏提示。

## 2. 轮次与每轮改动、优点

### 第 0 轮：基线取证

- 拉取 main 全量文本并镜像；复跑基线测试；逐条核对审计缺陷与安全基线；留档 SHA/大小。
- 优点：后续每处改动可回溯到基线文件与缺陷编号，避免凭印象重构。

### 第 1 轮：拆分骨架与纯函数层

- `config.js`（节点/白名单/默认参数/通道常量）、`format.js`（解析/序列化/模板/占位符/ZIP 读取）、`schema.js`（技能/集合/任务包校验 + `redactSecrets`）、`catalog.js`（内置技能数据）。
- 模块用 UMD 双出口：挂全局 `SWB.<slice>` 供浏览器 `file://` 零构建加载，同时 `module.exports` 供 Node 测试；不引入 ES module，以保留双击打开的可跑通模式。
- 优点：纯函数与状态、视图解耦，可在 Node 下直接断言；格式与校验规则集中，不再散落在事件回调里。

### 第 2 轮：状态持久化与编排

- `store.js`：版本化存储键 `skill-node-workbench.v2`，损坏 JSON 兜底默认状态并记 notice；脏技能校验丢弃；清理指向已删技能的绑定；运行记录不落 localStorage。
- `orchestrator.js`：变量装配（参数 + 上游产出 + 逐字段取值）、本地装配与通道执行两种路径；通道依赖注入，便于桩测试。
- 优点：状态变更集中收口；装配规则可单独测试；本地无密钥也能产出完整提示词骨架。

### 第 3 轮：通道、导入、导出闭环

- `channel.js`：默认超时 30s、失败重试 2 次、600ms 指数退避、AbortController 取消；仅允许 http/https；400 不重试，429/5xx/网络类可重试；错误不回显密钥，Key 掩码仅留末四位；兼容 `message.content` / `message.text`。
- `importer.js`：识别 `.md` / `.zip` / `.json`（技能、集合、任务包），校验后采纳；`exporter.js`：集合/任务包构建、回读校验、技能 Markdown 导出，任务包可 `importPack` 并 `restoreRunFromPack` 还原为只读运行记录。
- 优点：输入输出两侧都有结构校验；导出物经凭据剥离；导入任务包只还原内容，不恢复通道与凭据。

### 第 4 轮：视图、状态提示与响应式/无障碍

- `views.js`：DOM 渲染与事件绑定集中；补齐未绑定节点、筛选无结果、空运行、上传失败、通道异常、存储损坏的空/错误状态；`app.js` 负责启动组装与 SW 注册。
- 响应式断点 1100px / 640px：小屏节点纵向堆叠、表单单列、导航自适应；无障碍含跳转链接、`label` 关联、`aria-current` / `aria-live` / `role=status`、对话框标注、`focus-visible`、`prefers-reduced-motion`。
- 优点：状态可见性不依赖开发者控制台；移动端可操作；键盘与读屏有基本语义。

### 第 5 轮：PWA、测试套件与夹具

- `manifest.webmanifest`、`sw.js`（应用壳缓存优先，不缓存跨域与通道请求）、两个本地 SVG 图标；SW 仅在 http/localhost/https 注册，`file://` 跳过。
- 测试：零依赖 `node:assert`，runner 支持 `unit` / `integration`；补 ZIP store 与 deflate-raw 两种压缩夹具（替代未能取回的远端原始二进制夹具），含损坏与非法压缩方式用例。
- 优点：离线安装有真实清单与缓存策略；夹具可重复生成，不依赖不可取回的二进制。

### 第 6 轮：实测、冒烟与文档

- `scripts/measure.js` 产出真实耗时与体积；Headless Chromium 桌面/移动截图与 DOM 断言；README、CHANGELOG、SECURITY、本报告落盘。
- 优点：性能与可运行性有可复跑脚本与截图留证，而非口头描述。

## 3. 真实测试结果

命令：

```bash
node tests/run-tests.js              # 单元 + 集成
node tests/run-tests.js unit
node tests/run-tests.js integration
```

最近一次运行结果：**9 通过，0 失败**。

| 测试文件 | 覆盖范围 |
| --- | --- |
| `tests/unit/test-format.js` | Markdown 解析/序列化、模板渲染、占位符、ZIP 读取与异常 |
| `tests/unit/test-schema.js` | 技能/集合/任务包校验、警告、凭据剥离 |
| `tests/unit/test-store.js` | 载入、持久化、损坏兜底、绑定清理、通道状态 |
| `tests/unit/test-orchestrator.js` | 装配、live 成功/失败/取消、库筛选、占位符 |
| `tests/unit/test-channel.js` | 协议校验、重试/不重试、超时、取消、脱敏、响应解析 |
| `tests/unit/test-importer.js` | md/zip/json 识别与采纳、非法输入 |
| `tests/unit/test-exporter.js` | 集合/任务包构建、回读、脱敏、运行记录还原 |
| `tests/unit/test-fixtures.js` | 压缩夹具回归 |
| `tests/integration/test-flow-roundtrip.js` | 载入内置技能 → 装配 → 导出任务包 → 回读 → 集合二次导入恢复 → live 桩通道上游产出传递下游 → 全程脱敏 |

无头浏览器冒烟（Headless Chromium，本地静态服务端口 8731）：

- 桌面 1280×1000：`artifacts/smoke-desktop.png`；DOM 断言 10 张技能卡片渲染，横幅「10 个技能 · 8/8 个节点已绑定」。
- 移动 390×844：`artifacts/smoke-mobile.png`；导航与参数单列堆叠，字号收紧。
- 未捕获 JS 异常：冒烟断言通过。

## 4. 性能实测（`artifacts/performance.json`，Node v22.23.4，2026-11-28）

| 指标 | min | avg | 迭代次数 |
| --- | --: | --: | ---: |
| 解析 10 份内置技能 | 0.043 ms | 0.066 ms | 1000 |
| store 载入 | 0.052 ms | 0.070 ms | 100 |
| 装配流水线（8 节点） | 0.031 ms | 0.140 ms | 20 |

产物体积：

- 任务包 17621 B / 8 步；技能集合 10092 B / 10 技能。
- 源码 JS 80443 B / 11 文件；`index.html` 8343 B；`styles.css` 12410 B；应用合计 101196 B。

说明：以上为本机脚本实测值，非估算；浏览器内首屏渲染未做独立的 Lighthouse 跑分。

## 5. PWA 状态

- 已交付：`manifest.webmanifest`（名称、图标、主题色、显示模式）、`sw.js`（应用壳缓存优先）、`assets/icon.svg`、`assets/icon-maskable.svg`。
- 注册条件：SW 仅在 http/localhost 或 HTTPS 注册；`file://` 下按协议跳过，页面功能不受影响。
- 缓存边界：SW 不缓存跨域响应，也不缓存通道请求，避免携带凭据的响应落缓存。
- **待人工核验**：安装提示、离线二次加载的缓存命中、断网复测尚未在浏览器内完成（见第 7 节）。

## 6. 不做 APK 的理由

1. 产品形态是桌面向的节点编排工作台，核心交互是参数表单、技能卡片、流水线画布与任务包导出；没有后台录音、传感器、推送通知、桌面小组件等必须原生能力。
2. 离线与安装诉求已由 PWA / 静态站覆盖；APK 不新增能力，却要承担打包签名、应用商店分发、版本维护与原生壳成本。
3. 通道调用受目标接口 CORS 约束；打成 APK 壳并不会绕过这一约束，仍需后端代理，本轮不引入服务端。
4. 审计报告对本项目的移动形态建议同样是「PWA 优先，不打 APK」。

## 7. 未解决项 / 待人工核验

- **视图层无 Node 自动化测试**：执行环境未安装 jsdom，DOM 渲染与事件只由无头 Chromium 冒烟覆盖，未纳入 CI 式断言。
- **PWA 离线二次加载未复测**：SW 注册与应用壳缓存已就绪，但断网后二次打开的命中情况未在浏览器内实测；需在 `http://localhost` 下人工核验。
- **无 CSP 响应头**：前端转义策略已落地，但内容安全策略需由静态托管侧配置。
- **通道能力有限**：未处理流式输出与响应大小上限；`temperature` 等参数未在 UI 暴露（当前使用编排内默认值）。
- **任务包导入为只读快照**：还原查看用，不恢复通道配置、不恢复凭据。
- **远端原始 ZIP 夹具未取回**：`tests/fixtures/sample.zip`（888B）经连接器无法解析，现用 Node `zlib` 重新生成的 store / deflate-raw 夹具替代，原始 SHA 已在基线证据留档。
- **未推送远端**：按本轮约束，所有改动仅在本地工作区；待独立评分达到 9.0 后再推送。

## 8. 评分声明

- 本报告引用的 64.90 分为基线审计分；本轮**不给出自评分，也不以自评分替代独立评审**。
- 最终是否达到 9.0，由独立评审依据本报告、源码、测试与实测结果判定；达到后再执行远端推送。

## 9. 关键路径

- 源码根：`/home/user/.doubao/agent_mode/workspace/.sessions/38457076577998850/agents/s_000KzStgzcK/workspace/skill-node-workbench/`
- 基线镜像：`.../workspace/skill-node-workbench/baseline/`
- 测试：`.../workspace/skill-node-workbench/tests/`（runner `tests/run-tests.js`）
- 性能脚本：`.../workspace/skill-node-workbench/scripts/measure.js`
- 基线证据：`/home/user/.doubao/agent_mode/workspace/.sessions/38457076577998850/agents/s_000KzStgzcK/artifacts/baseline-evidence.md`
- 性能数据：`.../artifacts/performance.json`
- 冒烟截图：`.../artifacts/smoke-desktop.png`、`.../artifacts/smoke-mobile.png`
- 本报告：`.../artifacts/iteration-report.md`（仓库内副本 `workspace/skill-node-workbench/docs/iteration-report.md`）

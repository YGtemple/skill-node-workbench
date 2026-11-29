# 技能节点工作台（skill-node-workbench）

本地优先的短视频流水线**技能节点编排工作台**：流水线共 9 个节点，其中 8 个为可替换的技能槽位，支持技能上传、绑定、排序、本地装配、任务包导出/导入；可选接一个 OpenAI 兼容模型通道做真实串行调用。纯静态、零运行时依赖，不需要后端、数据库或账号。

- **公开预览：暂无。** 仓库尚未推送远端，也未配置 GitHub Pages；不存在可访问的在线地址。计划中的 Pages 地址（`https://ygtemple.github.io/skill-node-workbench/`）仅在达标推送并完成部署后生效，此前不要把它当作已上线站点，也不要在文档/分享中贴成有效链接。
- 本版本：`2.5.0`（第六轮：视图处理器测试与覆盖门槛 / ESLint 9 静态门禁 / 对比度复核 / 多次冷启动采样；首轮重构记录见 `docs/iteration-report.md`，第二轮见 `docs/iteration-report-round2.md`，第三轮见 `docs/iteration-report-round3.md`，第四轮见 `docs/iteration-report-round4.md`，第五轮见 `docs/iteration-report-round5.md`，本轮见 `docs/iteration-report-round6.md`）

## 快速开始

### 方式一：直接打开（file://）

双击 `index.html` 即可。技能、绑定、参数保存在当前浏览器的 `localStorage`；不联网也能走完本地装配闭环。

> PWA 安装与 Service Worker 离线缓存仅在 `http://localhost` 或 HTTPS 下注册；`file://` 下页面照常可用，只是不注册 SW。

### 方式二：本地静态服务（推荐体验 PWA）

仓库自带零依赖静态服务器，指向本目录即可：

```bash
node scripts/serve.js        # 默认 http://127.0.0.1:8731/，端口可用参数或 PORT 环境变量覆盖
# 或任选你常用的静态服务器：npx serve .
```

## 跑测试

运行时页面零第三方依赖；测试与工具链依赖（`jsdom`、`playwright-core`、`axe-core`、`eslint`、`@eslint/js`、`globals`、`lighthouse`、`chrome-launcher`、`c8`）只在开发期使用，不打进页面。首次在新环境拉取代码后先安装：

```bash
npm install        # 仅安装开发期测试/工具链依赖；运行时页面本身不依赖任何 npm 包
```

测试基于 Node 内置 `node:assert`，runner 会输出真实断言计数：

```bash
npm run lint                        # 静态门禁：零依赖资源/登记/离线核对 + ESLint（src/scripts/tests）
npm test                             # 单元 + 集成
npm run test:unit                   # 仅单元（含 jsdom 视图层用例）
npm run test:integration            # 仅集成
npm run test:coverage               # c8 覆盖率采集与门槛校验（语句/行 ≥90，函数 ≥80，分支 ≥68）
npm run measure                     # 性能实测（耗时 / 产物体积 / 长列表）
npm run audit                       # 真实浏览器：axe 可访问性 + 多次冷启动计时 + 内存 + 长列表采样（无浏览器则跳过）
npm run lh                          # 真实浏览器：Lighthouse 分类评分（性能 / 可访问性 / 最佳实践 / SEO，无浏览器则跳过）
npm run e2e                         # 真实浏览器端到端回归（权限/剪贴板/下载/导入/绑定往返/离线/触控，无浏览器则跳过）
```

`audit` / `e2e` 由 `playwright-core` 驱动本机已安装的 Chromium/Chrome（`executablePath` 探测，不自动下载浏览器）；剪贴板权限经 `context.grantPermissions` 授予，下载经 `waitForEvent('download')` 捕获，离线经 `context.setOffline` 模拟，所有等待为轮询式断言，任一检查失败或出现未捕获异常即以非零退出。检测不到浏览器时输出 `skipped` 并以 0 退出，不阻断流水线。要求 Node ≥ 18.18（ESLint 9 的 Node 18 兼容下限；Node 22 同样验证）。

`.github/workflows/ci.yml` 定义了 Node 18 / 22 矩阵的安装、lint、测试、覆盖率与性能测量步骤，以及独立的浏览器 audit/E2E 任务。**证据口径区分**：下文与报告中的 JSON/截图/日志均为**本机洁净目录模拟**所得；**真实 GitHub Actions Runner 尚未执行过该工作流**（受「达标后再推送」顺序约束），在首次推送远端之前，不能把本地模拟结果表述为远端流水线已绿。Runner 未装浏览器时 audit/e2e 按 skipped 处理。

## 发布语义与入库策略

- `package.json` 中 `"private": true` 表示**不发布到 npm Registry**；这是一个纯静态站点/工作台，不是可安装的 npm 包。`"license": "MIT"` 与 `private` 并不冲突：MIT 授予源码复用许可，`private` 只是阻止 `npm publish`。
- 入库文件：源码、测试、脚本、文档、清单、图标与 `package-lock.json`。本地评审证据（截图、复测 JSON、运行日志、`artifacts/` 目录、`*.log`）已在 `.gitignore` 中排除，不进版本库；它们只保留在本地工作区供评审核对。
- 未配置账号、云端同步或自动发布；部署由人工在达标推送后完成。

## 九个节点

| 序 | 节点 | 作用 |
| --- | --- | --- |
| 00 | 一句话创意 | 流程起点，只接创意与参数，不绑定技能 |
| 01 | 创意分析 | 拆主题、受众、钩子、核心信息、视觉基调 |
| 02 | 剧本脚本 | 镜头级剧本，每场带旁白、字幕、画面 |
| 03 | 美术提示词 | 翻译成生图提示词，统一机位光线与负向词 |
| 04 | 美术资产 | 批量生图任务单，支持单张重试与落盘 |
| 05 | 拆解分镜 | 剧本与美术对齐成镜头表 |
| 06 | 每镜视频提示词 | 一镜一段可提交的视频提示词 |
| 07 | 视频任务包 | 打包成可交付、可复用的任务包 |
| 08 | 最终成片 | 成片验收清单 |

## 技能就是一份 Markdown

```markdown
---
id: script-four-beat
name: 剧本脚本 · 四拍结构
node: script
kind: text
version: 1.0
order: 1
tags: 剧本, 四拍
---

## 说明
给这个节点看的简介，会显示在技能卡片上。

## 系统提示词
给模型的身份与硬约束。

## 模板
创意分析：{{analysis}}
参数：{{sceneCount}} 镜，{{duration}} 秒，画幅 {{ratio}}。
```

- `node`：`analysis` / `script` / `artPrompts` / `assets` / `storyboard` / `shotPrompts` / `pack` / `final`，或 `any`。
- `kind`：`text` / `image` / `video` / `pack` / `check`（分类标签）。
- `order`：同一节点内的默认顺序，第一个生效。
- 占位符：`{{brief}}`、`{{style}}`、`{{ratio}}`、`{{duration}}`、`{{sceneCount}}` 来自顶部参数；`{{analysis}}`、`{{script}}` 等取自上游产出，也支持 `{{analysis.theme}}` 逐字段取。
- 上传时会做 schema 校验：id/名称/节点/段落合法性，未知占位符给出警告。

## 两种运行方式

- **本地装配（默认，无密钥可跑通）**：不配置通道时，按技能模板把每个节点的提示词填好；上游/本节点产出用显式占位符 `［…产出］` 表示，**不会伪造成模型结果**。
- **模型通道（可选）**：在「模型通道」填 OpenAI 兼容地址、模型名和 Key 后，「一键拆解」按节点串行真实调用，上一节点产出作为下一节点输入。通道具备超时（默认 30s）、有限重试（2 次指数退避）、取消与错误脱敏；Key 只存本机浏览器，不写入任何导出文件。
- 通道固定参数：采样温度 `temperature = 0.7`（当前版本未在界面暴露，集中在 `src/config.js` 的 `CHANNEL`）；未设置 `max_tokens`；响应体上限 **5MB**，按 UTF-8 字节**流式逐块累计**，超限立即取消响应流并中断请求，不把整段响应读入内存；当前不支持 SSE 流式输出。

## 任务包与技能集合

- **导出任务包**：每个节点的技能引用、装配提示词、产出/错误、参数与创意，打包为开放 JSON；包内附用途与交接说明，**不含任何接口密钥**。
- **导入任务包**：读取 `.json` 任务包，校验结构后还原为只读运行记录，在「拆解结果」中查看。
- **导出/导入技能集合**：`.json` 集合携带技能与绑定关系，可整包搬家；同 id 替换需确认，不静默覆盖。

## 目录结构

```
skill-node-workbench/
├─ index.html                  页面骨架（无障碍标注、视图容器、对话框）
├─ styles.css                  样式（响应式、焦点可见、减少动效适配）
├─ manifest.webmanifest        PWA 清单
├─ sw.js                       Service Worker（应用壳缓存，不缓存通道响应）
├─ assets/                     图标
├─ src/
│  ├─ config.js                节点定义、白名单、默认参数、通道常量
│  ├─ format.js                Markdown 解析 / 序列化 / 模板渲染 / ZIP 读取
│  ├─ schema.js                技能 / 集合 / 任务包校验、凭据字段剥离
│  ├─ catalog.js               内置技能数据（10 份 Markdown）
│  ├─ store.js                 状态、持久化、绑定与通道状态管理
│  ├─ orchestrator.js          变量装配、流水线执行（本地 / 通道）
│  ├─ channel.js               OpenAI 兼容通道：超时 / 重试 / 取消 / 脱敏
│  ├─ importer.js              .md / .zip / .json 解析与采纳
│  ├─ exporter.js              技能集合、任务包构建 / 校验 / 回读
│  ├─ views-common.js          转义与子模块共享上下文
│  ├─ views-feedback.js         提示条 / 确认弹窗 / 剪贴板 / 下载
│  ├─ views-pipeline.js        横幅 / 节点画布 / 节点面板
│  ├─ views-library.js        技能库网格与库内动作
│  ├─ views-editor.js         技能编辑器弹窗
│  ├─ views-runcontrol.js     运行控制 / 通道弹窗
│  ├─ views-run.js             结果视图 / 文件导入 / 事件绑定
│  ├─ views.js                 视图层装配入口
│  └─ app.js                   启动组装与 SW 注册
├─ tests/
│  ├─ unit/                    格式 / schema / store / 编排 / 通道 / 导入 / 导出 / 夹具 / 视图 / 交互 / 长列表(jsdom)
│  ├─ integration/              装配 → 任务包回读 → 集合绑定往返 → 通道下游传递
│  ├─ fixtures/                store / deflate-raw ZIP 夹具
│  └─ helpers/                  引导、断言计数、用例 Promise 注册、ZIP 夹具生成器
├─ scripts/serve.js            零依赖本地静态服务器
├─ scripts/measure.js          性能实测脚本
├─ scripts/lint.js             零依赖静态门禁（语法 / 资源 / 登记 / 离线依赖）
├─ scripts/pw-client.js         playwright-core 浏览器探测 / 服务拉起 / 上下文辅助（e2e、audit 复用）
├─ scripts/e2e.js              真实浏览器端到端回归（权限 / 剪贴板 / 下载 / 导入 / 绑定往返 / SW / 离线 / 触控）
├─ scripts/audit.js            真实浏览器 axe 可访问性 + 多次冷启动 + 内存 + 长列表采样
├─ scripts/lh.js               真实浏览器 Lighthouse 分类评分（性能 / 可访问性 / 最佳实践 / SEO）
├─ scripts/make-icons.js        零依赖生成 PWA 192/512 PNG 图标
├─ eslint.config.js           ESLint 9 flat 配置（Node 18.18+/22 兼容；零依赖静态门禁见 scripts/lint.js）
├─ .github/workflows/ci.yml    CI：Node 18 / 22 矩阵 lint / 测试 / 覆盖率 / 性能，独立浏览器 audit 与 E2E
├─ docs/iteration-report.md     首轮迭代报告（基线证据、改动、测试结果、未解决项）
├─ docs/iteration-report-round2.md  第二轮修复报告
├─ docs/iteration-report-round3.md 第三轮修复报告
├─ docs/iteration-report-round4.md 第四轮修复报告
├─ docs/iteration-report-round5.md 第五轮修复报告
├─ docs/iteration-report-round6.md 第六轮修复报告
├─ SECURITY.md                 安全与隐私说明（含 CSP 策略说明）
├─ LICENSE                     MIT 许可证
└─ CHANGELOG.md
```

## 边界（明确不做的事）

- 美术生图、视频提交在本工作台**只产出提示词与任务单**，不直接出图出片；真实生成交给后续完整程序。
- 不做账号体系、云端同步、插件商店、RAG 知识库、多 Agent 调度与代码执行沙箱。
- **不打包 APK**：这是浏览器/PWA 工作台，没有后台录音、传感器、推送等原生需求；形态理由见 `docs/iteration-report.md`。

## 隐私

- 技能、绑定、参数、通道配置只存本机浏览器；导出物经凭据字段剥离，不携带 Key/Token/密码。
- 详见 `SECURITY.md`。

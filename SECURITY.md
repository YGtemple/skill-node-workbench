# 安全与隐私说明

## 数据去向

- 本工作台是纯静态前端，**没有后台服务、数据库或遥测上报**。
- 技能、绑定关系、创意与参数、通道配置只保存在当前浏览器的 `localStorage`；换浏览器或清站点数据不会带过去。
- 唯一的对外网络请求，是用户在「模型通道」里**自行填写**的 OpenAI 兼容接口；不填则不发起任何在线请求。

## 凭据处理

- API Key 仅写入本机 `localStorage`（`channel.api_key`），输入框为 `type="password"`，`autocomplete="off"`。
- 所有导出物（任务包、技能集合、单技能 Markdown）在序列化前经 `schema.redactSecrets` 剥离 `api_key / key / token / secret / password / authorization / access_token` 等字段；测试断言导出 JSON 不含完整 Key。
- 通道错误信息只保留状态码与截断后的响应片段，**不回显完整 Key**；连接成功提示只展示末四位掩码（`••••1234`）。
- Service Worker 不缓存跨域响应，也不缓存通道请求，避免携带凭据的响应被持久化到缓存。

## 注入与 XSS

- 所有进入 `innerHTML` 的技能名称、说明、版本、标签、产出与错误文本都经过统一转义（`& < > " '`）。
- 模型产出在 `<pre>` 中转义渲染，不作为 HTML 解析。
- 上传的 Markdown 只被解析为技能字段与模板文本，不作为脚本执行。

## 供应链

- 运行时**零第三方依赖**，无 CDN 脚本、无前端框架、无构建产物外链；图标为本地 SVG。
- 开发期工具链（`jsdom`、`playwright-core`、`axe-core`、`eslint`、`@eslint/js`、`globals`、`lighthouse`、`chrome-launcher`、`c8`）只出现在 `devDependencies`，由 `npm ci` 安装到本地，不进入页面运行时，也不被 Service Worker 缓存。

## 信任边界与已知限制

- 导入本地任务包/技能集合时，内容按本机文件处理；不要导入来源不明的 `.json`/`.zip`。
- 通道连通性受目标地址 CORS 限制，本工作台不代理请求。
- **内容安全策略（CSP）**：`index.html` 已通过 `<meta http-equiv="Content-Security-Policy">` 部署基线策略——`default-src 'self'`；脚本只允许同源；样式允许同源与内联样式（CSSOM 赋值）；图片允许同源与 data:；网络连接限同源与 `https:`；禁止 `base-uri` 外跳与表单提交。托管时建议在服务器侧再下发等价的 `Content-Security-Policy` 响应头（meta 标签不支持 `frame-ancestors`、`report-uri` 等指令），示例：

  ```http
  Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self' https:; manifest-src 'self'; base-uri 'self'; form-action 'none'; frame-ancestors 'self'
  ```

  `frame-ancestors 'self'` 限制页面只能被同源页面嵌入，防止点击劫持；该指令只能由响应头下发，meta 标签会被浏览器忽略。若通道指向 **http** 的本机/LAN 地址（非 `https:`），需在托管响应头的 `connect-src` 中按「scheme + host + 端口」显式写出该来源（例如 `http://127.0.0.1:11434`）；裸 `http://localhost:` 这类缺端口的写法不是合法源，会被浏览器忽略，不应留在策略里。
- 通道响应体上限 5MB：按 `content-length` 预检，并经 `ReadableStream` 逐块按 UTF-8 字节累计；超限立即取消响应流并中断请求，不把整段响应读入内存；ZIP 条目有数量、解压后大小、CRC32 与解压长度核对。
- `file://` 下 `localStorage` 行为依浏览器而异；PWA 安装与离线缓存需要 `http://localhost` 或 HTTPS 环境。

## 复核方式

```bash
node tests/run-tests.js     # 含导出脱敏、通道错误不回显 Key 的断言
```

如发现凭据泄露或注入问题，请在不公开密钥的前提下记录复现步骤。

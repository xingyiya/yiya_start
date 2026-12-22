---
trigger: always_on
description: "yiya_start 通用代码风格、依赖边界与接口/数据约定"
---
# 通用代码风格

## 语言与格式

- 注释、界面文案、错误提示与文档用中文；代码标识符、路由、环境变量、命令用英文。
- 2 空格缩进，不使用制表符；JavaScript 默认单引号、行尾分号，字符串插值用模板字符串，`const`/`let`（不用 `var`）；HTML 属性用双引号。
- 命名：函数/变量用小驼峰，常量用大写蛇形（如 `FAVICON_RETRY_DELAYS`），HTML id/class 与 CSS 类名用 kebab-case，接口路径与环境变量按现有写法（`/api/...`、`UPPER_SNAKE`）。
- 沿用现有分区注释：`web/js/app.js` 使用 `/* ================= 分区 ================= */` 与 `/* ---------- 子分区 ---------- */`，`web/styles.css` 使用区块注释；新增大段逻辑或样式按同样方式标注。
- 不要留下调试用的 `console.log`/`debugger` 或注释掉的死代码；用户可见提示用前端 `toast()`，服务端错误用 `console.error`。
- 不引入 ESLint、Prettier 等新工具来统一风格；按本文与所在文件现状写代码。全局格式化单独提交，不要混进功能改动。

## 依赖与技术栈

- 后端只用 Node 内置模块（`node:http`、`node:sqlite`、`node:crypto`、`node:fs`、`node:path`、`node:url` 等）；不新增第三方依赖、不使用 Web 框架/ORM。
- 前端只用原生 HTML/CSS/JavaScript（ES Module）；不引入前端框架、打包器、转译器、CSS 预处理器、UI 或图标库，也不引入外部 CDN 资源。
- 项目为 ES Module（`"type": "module"`）：导入本地模块写相对路径并带 `.js` 后缀（如 `./util.js`），导入 Node 内置模块使用 `node:` 前缀。

## 接口与前端数据

- 前端请求统一走 `web/js/api.js` 的 `api(path, { method, body })`，不要在页面逻辑里直接 `fetch`；错误对象为 `{ status, data }`。
- 服务端响应 JSON 统一用 `server/util.js` 的 `sendJson(res, status, obj)`，错误响应使用 `{ error: ... }`（新增用户可见提示用中文；已有英文错误值如 `conflict` 保持不变）；读取请求体用 `readJson(req, limit)`。
- 前端把动态内容拼进 `innerHTML` 前必须调用 `esc()` 转义；不要把接口数据或用户输入直接拼接为 HTML。
- 前端文档对象的内存修改统一通过 `saveData()` / `saveShared()` 触发同步，不要自行发 `PUT /api/data` 或 `PUT /api/shared`。
- 运行时数据 `data/`（SQLite、上传文件、favicon 缓存）不提交、不手改；验证时用独立 `DATA_DIR`。

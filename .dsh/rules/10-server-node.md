---
trigger: glob
glob:
  - "server/*.js"
  - "server/**/*.js"
description: "yiya_start 服务端 Node.js 编码约定"
---
# 服务端（Node.js）

## 路由与鉴权

- 服务端是手写路由：各 `server/routes-*.js` 导出对象，在 `server/index.js` 的 `routes` 中合并；新增接口加到既有路由文件，不新建框架或控制器层。
- 路由键为 `'METHOD /path'`；通配路由写成 `'GET /prefix/*'`（如 `routes-misc.js` 的 `/uploads/*`）。
- 处理函数接收 `(req, res, ctx)`，`ctx` 含 `user`/`token`/`query`/`pathname`/`clientKey`；需要请求体用 `readJson`，查询参数用 `ctx.query`。
- 除 `server/index.js` 的 `PUBLIC_ROUTES` 中显式声明的公开路由及 `/uploads/shared/*` 外，所有接口默认要求登录。新增公开接口必须显式加入 `PUBLIC_ROUTES`，并评估是否允许游客访问。
- 鉴权信息从 `ctx.user` 获取（`token` 用于注销/改密等需要当前会话的场景）；不要自造鉴权或绕过登录检查。

## 模块与工具

- `server/db.js`：SQLite 连接、`DATA_DIR`/`UPLOAD_DIR`/`FAVICON_DIR`、建表；`server/util.js`：`sendJson`/`readJson`/`parseCookies`/`serializeCookie`/`uid`/`now`/文档校验；复用这些工具，不重复实现。
- 本地文件存放在 `DATA_DIR` 下的约定目录（`uploads/`、`favicons/`），路径由 `db.js` 导出的常量拼出，不写死绝对路径。
- 数据库访问用 `db.prepare(...).get/run/all` 与 `?` 参数绑定；动态拼到 SQL 里的只能是代码内固定的列名/子句，禁止拼入用户输入。新增表/索引写在 `server/db.js` 的建表 SQL 中，使用 `CREATE TABLE IF NOT EXISTS`。
- 认证、会话、密码哈希仅用 `server/auth.js` 的现有实现，不新增第三方加密/会话库。
- 异步后台任务（如外部抓取、清理）必须自行 `catch`，避免未处理 rejection；请求处理避免长时间等待外部网络。
- 日志/调试：错误用 `console.error` 带上下文；新增调试输出用环境变量开关控制，默认不输出。中文错误提示，不打印密码/token/密钥等敏感内容。

## 静态与部署入口

- `server/index.js` 负责静态文件服务（`web/`、MIME 表、安全响应头）与统一异常兜底；不要绕过它另起 HTTP 服务。
- 改动路由键名/路径时同步前端调用（`web/js/app.js`、`web/js/api.js`），保持 URL 一致。
- Docker 入口为 `docker-entrypoint.js`，不要在其内写业务逻辑。

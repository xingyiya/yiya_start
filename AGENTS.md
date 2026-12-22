# AGENTS.md

## 仓库形态

- 本仓库 `yiya_start` 是个人导航页：Node.js 零依赖后端（`node:http` + 内置 `node:sqlite`）+ 原生 ES Module 前端（无构建、无框架）。
- 运行要求 Node.js ≥ 22.5（`package.json` 的 `engines`）；`server/` 为后端，`web/` 为前端静态资源，`tests/` 为测试脚本，`docs/` 为项目文档，`prototype/` 仅作对照、不参与部署。
- 运行时数据 `data/`（SQLite、上传文件、favicon 缓存）与 `.env` 不入库，见 `.gitignore`。

## 构建与运行

- 无依赖、无构建步骤：`npm start`（`node server/index.js`）；开发用 `npm run dev`（`node --watch server/index.js`）。不需要也不应执行 `npm install`。
- 默认监听 `0.0.0.0:3000`，数据目录 `./data`；常用环境变量：`PORT`、`HOST`、`DATA_DIR`、`ALLOW_REGISTRATION`、`FAVICON_MIRROR`、`FAVICON_DEBUG`。
- Docker：`docker compose build` 只构建镜像，`docker compose up -d --build` 构建并启动；容器固定监听 3000，数据挂载 `./data:/data`，宿主机端口由 `HOST_PORT` 指定。
- 详见 `.dsh/rules/01-build-and-run.md`。

## 测试

- API 冒烟：用干净的 `DATA_DIR` 在 3100 端口启动服务后执行 `BASE=http://127.0.0.1:3100 bash tests/api-test.sh`（脚本会注册固定账号，不能指向真实 `./data`）。
- 端到端：需本机有 `chromedriver` 与 Chrome/Chromium；启动服务与 `chromedriver --port=9515` 后执行 `node tests/e2e-webdriver.mjs`（可用 `BASE`、`WD_PORT`、`CHROME_BIN` 覆盖默认值）。
- 详见 `.dsh/rules/02-testing.md`。

## 代码风格

- 2 空格缩进、单引号、分号、`const`/`let`；代码/命令/接口名英文，注释、界面与用户可见提示中文。
- 后端只用 Node 内置模块，前端只用原生 HTML/CSS/JS；不引入框架、打包器或第三方依赖，接口请求统一走 `web/js/api.js` 的 `api()`。
- 详见 `.dsh/rules/03-code-style.md`；改动服务端见 `.dsh/rules/10-server-node.md`，改动前端见 `.dsh/rules/11-frontend-web.md`。

## 提交规范

- 提交信息格式：`<type>(<scope>): <中文摘要>`，如 `feat(search): 搜索后清空输入框，提升用户体验`、`fix(favicon): 增强图标抓取并支持双地址回退`；无合适 scope 时省略括号。
- 一个提交只包含一类改动；提交前检查 `git status` / `git diff`，不提交 `data/`、`.env`、日志与临时产物。
- 开发基线为 `dev` 分支（详见 `docs/开发文档.md`）；当前 `master` 仅保留早期初始提交，不要把它当成最新基线。详见 `.dsh/rules/04-commit.md`。

## 项目规则

- `.dsh/rules/` 下的规则与本文同等有效：`trigger: always_on` 的全部读取，`trigger: glob` 的按改动文件匹配读取；执行任务前先读取适用规则。

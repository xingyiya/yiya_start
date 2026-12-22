---
trigger: always_on
description: "yiya_start 运行环境、启动方式、环境变量与 Docker 构建"
---
# 构建与运行

## 环境

- Node.js ≥ 22.5（`package.json` 的 `engines`）：服务端依赖内置 `node:sqlite`（`DatabaseSync`），版本过低会在启动/加载时失败。
- 零第三方依赖：`package.json` 没有 `dependencies`/`devDependencies`，不需要也不应执行 `npm install`；前端是原生 ES Module + 原生 CSS，无构建步骤，不使用打包器、转译器。
- 后端改完需重启进程（`npm run dev` 的 `node --watch` 会自动重启）；`web/` 为静态目录，改完刷新浏览器即可。

## 启动

```bash
npm start          # = node server/index.js
npm run dev        # = node --watch server/index.js
```

- 默认监听 `0.0.0.0:3000`；数据目录默认 `./data`。
- 环境变量：
  - `PORT`（默认 3000）、`HOST`（默认 0.0.0.0）、`DATA_DIR`（默认 `./data`）
  - `ALLOW_REGISTRATION`、`FAVICON_MIRROR`、`FAVICON_DEBUG`（含义见 README 环境变量表，部署示例见 `.env.example`）
- `DATA_DIR` 下存放 SQLite 数据库、上传文件与 favicon 缓存；本地调试/测试使用独立数据目录，不要污染真实 `./data`。
- 新增环境变量时：同步 README 的环境变量表；需要 Docker 透传的变量加入 `docker-compose.yml`，并在 `.env.example` 补占位与说明。

## Docker

- 只构建镜像：`docker compose build`；构建并启动：`docker compose up -d --build`（首次构建需拉取 `node:24-alpine` 镜像，需要网络）；README 的步骤为 `cp .env.example .env && mkdir -p data` 后执行。
- 容器内固定监听 3000，通过 `HOST_PORT` 映射到宿主机；数据目录挂载 `./data:/data`。
- 镜像只 COPY `package.json`、`server/`、`web/`、`docker-entrypoint.js`；`docs/`、`tests/`、`prototype/` 不进镜像，不要把运行代码放到这些目录。
- Dockerfile 不含 `RUN` 步骤：`/data` 由 `VOLUME`/compose 挂载在运行时创建，构建不依赖临时容器网络；不要把运行时目录等改成构建期 `RUN`（受限 Docker 环境会出现 veth/bridge 错误；确需 `RUN` 时改用 `docker build --network=host` 或安装 buildx）。
- `docker-entrypoint.js` 启动时按 `PUID`/`PGID` 调整 `/app`（仅非默认值时）与 `/data` 属主，随后降权执行 `/app/server/index.js`；改启动方式时同步检查 Dockerfile、compose 与环境变量。
- 健康检查访问 `/api/auth/config`；修改公开路由或认证逻辑时不要破坏该接口。

## 校验

- 改动 JavaScript 后可先 `node --check <文件>` 做语法检查，再按 `02-testing.md` 运行测试。
- 不引入新的构建/打包工具；如确需新增依赖或调整 Node 版本要求，先说明理由并确认。

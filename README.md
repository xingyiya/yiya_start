# yiya_start

咿呀的导航页 —— 个人导航主页：搜索 + 分组收藏 + 多账号 + 多设备同步。

## 特性

- 🔍 搜索框：预置必应/百度/Google（可禁用），支持自定义引擎、关键词匹配收藏网址、引擎前缀快切（如 `g 天气`）
- 📁 分组收藏：网址增删改、分组管理、显示/隐藏、折叠、拖拽排序（含跨分组）
- 🌐 共享站点：管理员维护的共享分组/网址，所有人可见，**未登录也能浏览**；个人收藏保持私有
- 🖼️ 图标：默认自动抓取 favicon，也支持填写图标 URL、上传自定义图标，或从图库选择已上传的图片
- 📈 服务监控：管理员在 设置 → 服务监控 配置 Uptime Kuma 地址与多个状态页 Slug 后，按状态页和 Kuma 分组以卡片展示监控状态、响应时间与 24h 可用率；监控项卡片可设置自定义图标（图片链接或共享图库）（读取公开 API，不使用 iframe，无需 Kuma 账号）
- 🖥️ 网格/列表双视图：列表模式下分组内容超出一屏设定比例自动切网格（阈值可调）
- 🎨 个性化：明暗主题、自定义背景（上传/URL/纯色/渐变、遮罩、毛玻璃）、卡片大小、自定义头像
- 👥 多账号：注册/登录、数据按账号隔离、密码 scrypt 加盐哈希、登录限流、自定义头像
- 🛡️ 用户管理：管理员可查看用户列表、新建用户、禁用/启用、设置管理员、重置密码、删除账号
- ☁️ 多设备同步：数据存服务端（SQLite），登录即同步，冲突自动合并
- 💾 备份迁移：一键导出/导入 JSON
- 🏠 公网/内网双地址：同一网址可同时保存公网与内网地址，顶部一键切换模式；只填一个地址时始终打开它
- 🐳 Docker 部署：内置 Dockerfile 与 Compose 配置，数据目录挂载持久化

## 快速开始

要求 **Node.js ≥ 22.5**（使用内置 `node:sqlite`，零第三方依赖，无需 npm install）。

```bash
node server/index.js        # 或 npm start
```

打开 http://localhost:3000 ，注册账号即可使用（首个注册用户为管理员）。

## Docker 部署

已提供 [Dockerfile](Dockerfile) 与 [docker-compose.yml](docker-compose.yml)，容器使用 Node 24 Alpine，数据通过宿主机的 `./data` 目录持久化。

### 1. 准备

```bash
cp .env.example .env
mkdir -p data
```

容器会以 root 短暂启动，由 [docker-entrypoint.js](docker-entrypoint.js) 自动把 `./data`（以及自定义 ID 时的应用目录）调整为 `PUID/PGID`（默认 1000:1000）后，再降权运行应用，因此通常不需要手动 `chown`。

如果宿主机当前用户不是 UID 1000，请在 `.env` 中把 `PUID`/`PGID` 改成宿主机用户的 ID（`id -u` / `id -g`）。

已有旧数据时，直接把原来的 `data/` 内容放到项目下的 `data/` 即可。如果之前用 `node server/index.js` 直接运行过，请先停止本地进程，避免两个进程同时读写同一个 SQLite 数据库。

### 2. 构建并启动

```bash
docker compose up -d --build
```

访问 `http://服务器IP:3000`。首个注册账号为管理员；创建管理员后建议在 `.env` 中设置 `ALLOW_REGISTRATION=false`，再执行 `docker compose up -d` 关闭注册。

### 3. 常用命令

```bash
docker compose logs -f          # 查看日志
docker compose restart          # 重启
docker compose down             # 停止并移除容器
docker compose build            # 只构建镜像，不启动容器
docker compose up -d --build    # 更新代码后重新构建
```

### 4. 数据与备份

- 数据目录：`./data`（`yiya.db`、上传文件、favicon 缓存）
- 备份时建议先 `docker compose stop`，再复制整个 `data/` 目录
- 宿主机端口通过 `.env` 的 `HOST_PORT` 修改，容器内部始终监听 `3000`
- 生产环境建议置于 HTTPS 反向代理之后
- 容器默认使用 bridge 网络，通常可访问宿主机所在局域网；若内网访问受限，可在 Compose 中使用 `network_mode: host`（仅 Linux）并移除 `ports` 配置

### 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3000` | 监听端口 |
| `HOST` | `0.0.0.0` | 监听地址 |
| `DATA_DIR` | `./data` | 数据目录（SQLite、上传文件、favicon 缓存） |
| `ALLOW_REGISTRATION` | `true` | 设为 `false` 关闭注册（仅已有账号可登录） |
| `FAVICON_MIRROR` | 空 | 可选。favicon 第三方镜像兜底（`%s` 为域名占位符），用于少数 WAF 拦截服务器直连的站点，如 `https://favicon.cccyun.cc/%s` |
| `FAVICON_DEBUG` | 空 | 设为 `1` 输出 favicon 抓取调试日志 |

> Docker 部署时容器内端口固定为 `3000`，宿主机端口通过 `.env` 的 `HOST_PORT` 配置。

生产部署建议置于 HTTPS 反向代理之后（Cookie 为 HttpOnly + SameSite=Strict）。

## 项目结构

```
server/            轻量后端（node:http + node:sqlite，零依赖）
  index.js         入口：路由、静态服务、安全头
  auth.js          scrypt 密码哈希、会话、登录限流
  routes-*.js      auth / data / upload / favicon 接口
web/               前端（原生 ES Module，无构建步骤）
  js/api.js        fetch 封装
  js/app.js        主逻辑（渲染、拖拽、同步、设置）
docs/需求文档.md    PRD（含已确认决策）
docs/开发文档.md    维护开发文档（架构、API、数据模型、改法、踩坑）
prototype/         前期交互原型（供对照）
tests/             API 冒烟测试 + WebDriver 端到端测试
```

## 测试

```bash
# API 冒烟测试（20 项）：先启动服务（PORT=3100），再执行
bash tests/api-test.sh

# 端到端测试（16 项）：需 chromium + chromedriver
chromedriver --port=9515 &
node tests/e2e-webdriver.mjs
```

## 数据与同步模型

- 每个账号一份 JSON 数据文档（私有分组/书签/引擎/设置），客户端编辑后防抖全量推送，
  携带 `baseUpdatedAt` 做乐观并发控制；冲突时以服务端为准自动合并提示。
- 共享站点单独存一份全局文档（`shared_data`），`GET /api/shared` 公开读取，
  `PUT /api/shared` 仅管理员可写；登录后界面同时展示共享站点与个人私有收藏。
- 自定义图标上传：私有图标仅本人可访问；共享图标存放在 `/uploads/shared/`，对所有访客公开。

详见 [docs/需求文档.md](docs/需求文档.md)。

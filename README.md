# yiya_start

咿呀的导航页 —— 个人导航主页：搜索 + 分组收藏 + 多账号 + 多设备同步。

## 特性

- 🔍 搜索框：预置必应/百度/Google（可禁用），支持自定义引擎、关键词匹配收藏网址、引擎前缀快切（如 `g 天气`）
- 📁 分组收藏：网址增删改、分组管理、显示/隐藏、折叠、拖拽排序（含跨分组）
- 🌐 共享站点：管理员维护的共享分组/网址，所有人可见，**未登录也能浏览**；个人收藏保持私有
- 🖼️ 图标：默认自动抓取 favicon，也支持填写图标 URL 或上传自定义图标
- 🖥️ 网格/列表双视图：列表模式下分组内容超出一屏设定比例自动切网格（阈值可调）
- 🎨 个性化：明暗主题、自定义背景（上传/URL/纯色/渐变、遮罩、毛玻璃）、卡片大小
- 👥 多账号：注册/登录、数据按账号隔离、密码 scrypt 加盐哈希、登录限流
- 🛡️ 用户管理：管理员可查看用户列表、新建用户、禁用/启用、设置管理员、重置密码、删除账号
- ☁️ 多设备同步：数据存服务端（SQLite），登录即同步，冲突自动合并
- 💾 备份迁移：一键导出/导入 JSON
- 🏠 公网/内网双地址：同一网址可同时保存公网与内网地址，顶部一键切换模式；只填一个地址时始终打开它

## 快速开始

要求 **Node.js ≥ 22.5**（使用内置 `node:sqlite`，零第三方依赖，无需 npm install）。

```bash
node server/index.js        # 或 npm start
```

打开 http://localhost:3000 ，注册账号即可使用（首个注册用户为管理员）。

### 环境变量

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `3000` | 监听端口 |
| `HOST` | `0.0.0.0` | 监听地址 |
| `DATA_DIR` | `./data` | 数据目录（SQLite、上传文件、favicon 缓存） |
| `ALLOW_REGISTRATION` | `true` | 设为 `false` 关闭注册（仅已有账号可登录） |
| `FAVICON_MIRROR` | 空 | 可选。favicon 第三方镜像兜底（`%s` 为域名占位符），用于少数 WAF 拦截服务器直连的站点，如 `https://favicon.cccyun.cc/%s` |
| `FAVICON_DEBUG` | 空 | 设为 `1` 输出 favicon 抓取调试日志 |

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

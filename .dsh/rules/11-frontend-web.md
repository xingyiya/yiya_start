---
trigger: glob
glob:
  - "web/*.{html,css}"
  - "web/**/*.js"
description: "yiya_start 前端原生 ES Module 与页面样式约定"
---
# 前端（原生 ES Module）

## 结构与加载

- 无构建步骤：`web/index.html` + `web/styles.css` + `web/js/api.js` + `web/js/app.js` 直接由服务端静态提供；修改后刷新页面即可，不要引入 npm 构建/打包脚本。
- `web/js/api.js` 只做请求封装；页面逻辑和渲染集中在 `web/js/app.js`，按文件现有 `/* ================= 分区 ================= */` 结构追加；如确需新增文件，用 ES Module 显式导出/导入。
- 页面骨架沿用 `web/index.html`，交互 DOM 由 `app.js` 动态渲染；沿用现有 id/class 命名风格（kebab-case）与 `hidden` 显隐方式，不引入框架/组件体系重写页面。
- 常规样式集中在 `web/styles.css` 并按现有区块组织；动态或一次性样式沿用现有 `style` 属性写法。

## 样式与图标

- 颜色、圆角、阴影等复用 `:root` 与 `html[data-theme="dark"|"light"]` 已定义的 CSS 变量（如 `--text`、`--accent`、`--card`、`--border`），不要散落硬编码主题色；新增样式需同时检查明暗主题与背景对比度。
- 图标用内联 SVG（`app.js` 的 `I` 对象）或本地静态资源；网站图标走 `faviconFor()` / `letterIconHtml()`，不引入图标库或外部 CDN。
- 用户提示与确认沿用现有 `toast()` / `openModal()` / `confirmModal()` 等封装与中文文案风格，不引入新的 UI 组件库。

## 脚本

- 使用 ES Module（`<script type="module">`）；`import` 本地模块带 `.js` 后缀（如 `import { api } from './api.js'`）。
- 动态拼接 HTML 时，所有来自数据的文本必须 `esc()`；`renderGroups()` 等重渲染后旧 DOM 引用失效，事件需在渲染时重新绑定。
- 数据在内存中是 `data` / `shared` 两个文档对象；修改后调用 `saveData()` / `saveShared()` 触发防抖同步，不要自行发 PUT 请求。
- 仅通过 `api()` 发请求；需要处理 401/409 等状态时沿用现有错误对象 `{ status, data }`。

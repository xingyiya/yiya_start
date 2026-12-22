---
trigger: always_on
description: "yiya_start Git 提交信息、提交范围与分支基线约定"
---
# 提交规范

## 提交信息

- 格式：`<type>(<scope>): <中文摘要>`；没有合适的 scope 时省略括号，如 `docs: 新增开发文档`。
- 历史使用的 type：`feat`（功能/改动）、`fix`（问题修复）、`docs`（文档）、`style`（纯样式调整）；按需使用 `refactor`、`perf`、`test`、`chore`、`build` 等常规类型。
- scope 用英文小写，取模块/主题名，如历史中的 `search`、`bookmark`、`image`、`storage`、`deploy`、`groups`、`ui`、`favicon`、`admin`、`shared`。
- 摘要用中文、一句话说明改动；正文可选，多个改动点用 `- ` 分条，必要时分“原因/改动/验证”说明。
- 示例：
  - `feat(search): 搜索后清空输入框，提升用户体验`
  - `fix(favicon): 增强图标抓取并支持双地址回退`
  - `feat: 收藏支持从图库选择图标，新增自定义头像`
  - `docs: 新增开发文档，说明架构、API、数据模型与改法`

## 提交范围与检查

- 一个提交只做一类逻辑改动；功能、修复、文档、纯样式尽量拆分，不把无关修改混进同一提交。
- 提交前查看 `git status` / `git diff`，只提交本次任务相关文件；不提交 `data/`（SQLite、上传文件、favicon 缓存）、`node_modules/`、`dist/`、`.env`、`*.log`、编辑器配置与测试临时产物（前几类已由 `.gitignore` 覆盖，临时产物需自行确认并清理）。
- 不把真实密码、Token、密钥、数据库口令写进代码、文档、提交信息；`.env.example` 只保留占位值。
- 涉及接口/逻辑改动时，提交前运行受影响测试（见 `02-testing.md`）。
- 开发基线为 `dev` 分支（`docs/开发文档.md` 的代码基线说明）；当前 `master` 仅有早期初始提交，不要把它当最新基线。改前确认当前分支与工作区状态。

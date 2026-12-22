---
trigger: always_on
description: "yiya_start 测试脚本、运行前置条件与数据隔离要求"
---
# 测试

项目没有 `npm test` 脚本，也没有测试框架依赖；现有测试使用 bash/curl 与 Node 原生 `fetch` 调用 WebDriver。

## API 冒烟测试

- 脚本：`tests/api-test.sh`（默认 `BASE=http://127.0.0.1:3100`）。
- 前置：服务已启动；`curl` 可用。脚本会注册固定用户名 `alice`、`bob`，**必须使用全新的 `DATA_DIR`**，否则注册失败会导致后续断言连锁失败；不要指向真实 `./data`。
- 示例（等待服务就绪后执行）：

```bash
TEST_DIR=$(mktemp -d)
DATA_DIR="$TEST_DIR" PORT=3100 node server/index.js >"$TEST_DIR/server.log" 2>&1 &
SERVER_PID=$!
trap 'kill "$SERVER_PID" 2>/dev/null; rm -rf "$TEST_DIR"' EXIT
# 等 /api/auth/config 可访问
BASE=http://127.0.0.1:3100 bash tests/api-test.sh
```

- 脚本会把登录 Cookie 写到 `/tmp/cookies-alice.txt`、`/tmp/cookies-bob.txt`；更换 `DATA_DIR` 后重跑即可获得干净状态。
- 改动接口、鉴权、上传、共享文档或数据同步后，至少运行一遍此脚本，确保全部通过。

## 端到端测试

- 脚本：`tests/e2e-webdriver.mjs`。
- 前置：
  - 服务已启动（`BASE` 默认 `http://127.0.0.1:3100`）；
  - 可执行的 `chromedriver`，启动参数 `--port=9515`（可用 `WD_PORT` 覆盖）；
  - Chrome/Chromium 可执行文件，默认 `/usr/bin/chromium`，可用 `CHROME_BIN` 指定。
- 运行：

```bash
# 先启动服务（推荐同样使用独立 DATA_DIR）并启动 chromedriver
chromedriver --port=9515 &
BASE=http://127.0.0.1:3100 CHROME_BIN=/usr/bin/chromium node tests/e2e-webdriver.mjs
```

- 脚本以 headless 方式启动浏览器，自动注册随机测试账号并写入测试数据；失败项以 `✘` 标出。
- 浏览器或驱动缺失时不要伪造通过；至少完成 API 冒烟和受影响接口的手动验证，并在结果中说明未跑 E2E 的原因。

## 约定

- 新增测试沿用现有风格：零第三方依赖，脚本放 `tests/`；接口用例优先补充 `tests/api-test.sh`，浏览器交互用例再扩展 `tests/e2e-webdriver.mjs`。
- 测试产生的临时数据、日志、Cookie、截图不要提交；结束后清理临时目录，不要留下后台服务/浏览器进程。
- 测试必须使用隔离的 `DATA_DIR`，不要直接操作真实用户数据目录。

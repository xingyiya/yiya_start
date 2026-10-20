#!/usr/bin/env node
/**
 * yiya_start 端到端冒烟测试（WebDriver 驱动真实页面，零依赖）
 * 用法：
 *   1. 启动服务：PORT=3100 node server/index.js
 *   2. 启动 chromedriver --port=9515
 *   3. node tests/e2e-webdriver.mjs
 * 环境变量：BASE（默认 http://127.0.0.1:3100）、WD_PORT（默认 9515）、CHROME_BIN
 */
const BASE = process.env.BASE || 'http://127.0.0.1:3100';
const WD = `http://127.0.0.1:${process.env.WD_PORT || 9515}`;
const CHROME_BIN = process.env.CHROME_BIN || '/usr/bin/chromium';

async function wd(method, path, body) {
  const res = await fetch(WD + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (json.value?.error) throw new Error(`WebDriver ${method} ${path}: ${json.value.error} - ${json.value.message?.slice(0, 200)}`);
  return json.value;
}

/** 阶段 1：注册 → 添加网址 → 验证同步 → 灌入 26 条数据 */
const PHASE1 = `
const done = arguments[arguments.length - 1];
const R = [];
const eq = (n, g, w) => R.push(n + '=' + g + (String(g) === String(w) ? '(pass)' : '(want ' + w + ')'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  try {
    const uname = 'e2e' + Date.now().toString(36);
    document.querySelector('#tab-register').click();
    document.querySelector('#auth-username').value = uname;
    document.querySelector('#auth-password').value = 'e2etest123';
    document.querySelector('#auth-password2').value = 'e2etest123';
    document.querySelector('#auth-submit').click();
    for (let i = 0; i < 50 && document.querySelector('#app-view').classList.contains('hidden'); i++) await sleep(200);
    eq('register-login', document.querySelector('#app-view').classList.contains('hidden') ? 0 : 1, 1);
    eq('initial-groups', document.querySelectorAll('.group-section').length, 1);
    eq('empty-hint', document.querySelectorAll('.bm-body-empty').length, 1);

    document.querySelector('#add-bookmark-btn').click();
    document.querySelector('#bm-name').value = 'E2E测试站';
    document.querySelector('#bm-url').value = '192.168.31.1:9000';
    document.querySelector('.modal [data-x="ok"]').click();
    await sleep(400);
    eq('card-added', document.querySelectorAll('.bm-card').length, 1);
    eq('intranet-badge', document.querySelectorAll('.badge-intranet').length, 1);

    await sleep(1600); // 600ms 防抖 + 网络
    const sd = await fetch('/api/data').then(r => r.json());
    eq('synced-to-server', sd.doc.bookmarks.some(b => b.name === 'E2E测试站') ? 1 : 0, 1);

    const doc = sd.doc;
    for (let i = 0; i < 25; i++) doc.bookmarks.push({ id: 'b_x' + i, groupId: 'g_default', name: '站点' + i, url: 'https://example.com/' + i, icon: '', description: '', order: i + 1, visitCount: 0, createdAt: Date.now(), updatedAt: Date.now() });
    const put = await fetch('/api/data', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ doc, baseUpdatedAt: sd.updatedAt }) });
    eq('seed-put-200', put.status, 200);
    done('P1|' + R.join('|'));
  } catch (e) { done('P1|' + R.join('|') + '|ERROR:' + e.message); }
})();`;

/** 阶段 2：Cookie 自动登录 → 自动切换 → 搜索 → 设置/引擎 */
const PHASE2 = `
const done = arguments[arguments.length - 1];
const R = [];
const eq = (n, g, w) => R.push(n + '=' + g + (String(g) === String(w) ? '(pass)' : '(want ' + w + ')'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  try {
    for (let i = 0; i < 50 && document.querySelector('#app-view').classList.contains('hidden'); i++) await sleep(200);
    eq('auto-login-cookie', document.querySelector('#app-view').classList.contains('hidden') ? 0 : 1, 1);
    for (let i = 0; i < 30 && document.querySelectorAll('.bm-card').length === 0; i++) await sleep(200);
    eq('grid-cards-26', document.querySelectorAll('.bm-card').length, 26);

    document.querySelector('#view-toggle').click();
    await sleep(300);
    eq('list-rows', document.querySelectorAll('.bm-row').length, 0);
    eq('auto-grid-cards', document.querySelectorAll('.bm-card').length, 26);
    eq('auto-badge', document.querySelectorAll('.badge-auto').length, 1);

    const si = document.querySelector('#search-input');
    si.value = '站点1';
    si.dispatchEvent(new Event('input', { bubbles: true }));
    await sleep(400);
    eq('search-matches', document.querySelectorAll('#search-dropdown .dd-item').length >= 2 ? 1 : 0, 1);

    document.querySelector('#settings-btn').click();
    await sleep(300);
    eq('drawer-open', document.querySelector('#settings-drawer').classList.contains('hidden') ? 0 : 1, 1);
    eq('preset-engines', document.querySelectorAll('#engine-list .engine-row').length, 3);
    document.querySelector('#ne-name').value = '知乎';
    document.querySelector('#ne-url').value = 'https://www.zhihu.com/search?q=%s';
    document.querySelector('#ne-add').click();
    await sleep(300);
    eq('engine-added', document.querySelectorAll('#engine-list .engine-row').length, 4);
    done('P2|' + R.join('|'));
  } catch (e) { done('P2|' + R.join('|') + '|ERROR:' + e.message); }
})();`;

const results = [];
let failed = 0;
function report(text) {
  for (const line of text.split('|').slice(1)) {
    const pass = line.includes('(pass)');
    if (!pass) failed++;
    console.log(`  ${pass ? '✔' : '✘'} ${line.replace('(pass)', '').replace(/\(want.*\)/, m => ' ' + m)}`);
  }
}

console.log('== E2E 阶段 1：注册 / 添加 / 同步 / 数据 ==');
const session = await wd('POST', '/session', {
  capabilities: {
    alwaysMatch: {
      browserName: 'chrome',
      'goog:chromeOptions': {
        binary: CHROME_BIN,
        args: ['--headless=new', '--no-sandbox', '--disable-gpu', '--disable-crash-reporter', '--no-first-run', '--window-size=1280,800'],
      },
    },
  },
});
const id = session.sessionId;
try {
  await wd('POST', `/session/${id}/url`, { url: BASE + '/' });
  report(await wd('POST', `/session/${id}/execute/async`, { script: PHASE1, args: [] }));

  console.log('== E2E 阶段 2：自动登录 / 自动切换 / 搜索 / 引擎 ==');
  // 注意：必须用不同的 query 强制整页刷新（仅改 hash 不会 reload，应用仍持有旧内存数据）
  await wd('POST', `/session/${id}/url`, { url: `${BASE}/?fresh=${Date.now()}` });
  report(await wd('POST', `/session/${id}/execute/async`, { script: PHASE2, args: [] }));
} finally {
  await wd('DELETE', `/session/${id}`).catch(() => {});
}

console.log(failed === 0 ? '\n全部通过' : `\n失败 ${failed} 项`);
process.exit(failed === 0 ? 0 : 1);

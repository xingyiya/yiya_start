/* =====================================================
   yiya_start 交互原型
   纯前端实现，localStorage 模拟轻量后端（按账号隔离数据）
   ===================================================== */
'use strict';

/* ================= 工具 ================= */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const uid = p => p + '_' + Math.random().toString(36).slice(2, 10);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

function hashHue(str) { let h = 0; for (const c of String(str)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }

function isInternalUrl(url) {
  try {
    const h = new URL(url).hostname;
    if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || !h.includes('.')) return true;
    const m = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
    if (!m) return false;
    const [a, b] = [+m[1], +m[2]];
    return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
  } catch { return false; }
}

function normalizeUrl(input) {
  let u = input.trim();
  if (!u) return null;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(u)) {
    // 内网 IP/主机名默认 http，公网域名默认 https
    u = (isInternalUrl('http://' + u) ? 'http://' : 'https://') + u;
  }
  try { new URL(u); return u; } catch { return null; }
}

function faviconFor(url) {
  if (isInternalUrl(url)) return null; // 内网地址直接用字母图标
  try { return 'https://icons.duckduckgo.com/ip3/' + new URL(url).hostname + '.ico'; }
  catch { return null; }
}

/* ---------- 图标（内联 SVG） ---------- */
const I = {
  eye: '<svg viewBox="0 0 24 24" width="15" height="15"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
  eyeOff: '<svg viewBox="0 0 24 24" width="15" height="15"><path d="M2 12s3.5-7 10-7c2 0 3.7.6 5.2 1.5M22 12s-3.5 7-10 7c-2 0-3.7-.6-5.2-1.5M3 3l18 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  chevron: '<svg viewBox="0 0 24 24" width="15" height="15"><path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  plus: '<svg viewBox="0 0 24 24" width="14" height="14"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
  edit: '<svg viewBox="0 0 24 24" width="13" height="13"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4L16.5 3.5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  trash: '<svg viewBox="0 0 24 24" width="13" height="13"><path d="M3 6h18M8 6V4a1 1 0 011-1h6a1 1 0 011 1v2m3 0v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  more: '<svg viewBox="0 0 24 24" width="15" height="15"><circle cx="12" cy="5" r="1.6" fill="currentColor"/><circle cx="12" cy="12" r="1.6" fill="currentColor"/><circle cx="12" cy="19" r="1.6" fill="currentColor"/></svg>',
  grip: '<svg viewBox="0 0 24 24" width="14" height="14"><circle cx="9" cy="6" r="1.4" fill="currentColor"/><circle cx="15" cy="6" r="1.4" fill="currentColor"/><circle cx="9" cy="12" r="1.4" fill="currentColor"/><circle cx="15" cy="12" r="1.4" fill="currentColor"/><circle cx="9" cy="18" r="1.4" fill="currentColor"/><circle cx="15" cy="18" r="1.4" fill="currentColor"/></svg>',
  grid: '<svg viewBox="0 0 24 24" width="18" height="18"><rect x="3" y="3" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="14" y="3" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="3" y="14" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="14" y="14" width="7" height="7" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8"/></svg>',
  list: '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M9 6h12M9 12h12M9 18h12" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="4.5" cy="6" r="1.4" fill="currentColor"/><circle cx="4.5" cy="12" r="1.4" fill="currentColor"/><circle cx="4.5" cy="18" r="1.4" fill="currentColor"/></svg>',
  check: '<svg viewBox="0 0 24 24" width="14" height="14"><path d="M4 12l5 5L20 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
};

/* ================= 预置数据 ================= */
const PRESET_ENGINES = [
  { id: 'e_bing', name: '必应', urlTemplate: 'https://www.bing.com/search?q=%s', builtin: true },
  { id: 'e_baidu', name: '百度', urlTemplate: 'https://www.baidu.com/s?wd=%s', builtin: true },
  { id: 'e_google', name: 'Google', urlTemplate: 'https://www.google.com/search?q=%s', builtin: true },
];
// 搜索框快捷前缀（演示 F8 引擎关键字切换）
const ENGINE_ALIASES = { bing: 'e_bing', bd: 'e_baidu', baidu: 'e_baidu', g: 'e_google', gg: 'e_google', google: 'e_google' };

function defaultSettings() {
  return {
    theme: 'dark',
    background: { type: 'default', value: '', color: '#2c5364', gradient: 0, maskOpacity: 0.3, blur: 0 },
    viewMode: 'grid',
    listAutoSwitch: { mode: 'auto', viewportRatio: 1.3, fixedCount: 20 },
    openInNewTab: true,
    cardSize: 'medium',
  };
}

function mkBm(groupId, name, url, description = '') {
  return { id: uid('b'), groupId, name, url, icon: '', description, order: 0, visitCount: 0, createdAt: Date.now(), updatedAt: Date.now() };
}

function buildEngines() {
  return PRESET_ENGINES.map((e, i) => ({ ...e, icon: '', isDefault: i === 0, enabled: true, order: i }));
}

const GRADIENT_PRESETS = [
  'linear-gradient(160deg,#0f2027,#203a43 45%,#2c5364)',
  'linear-gradient(135deg,#232526,#414345)',
  'linear-gradient(135deg,#355c7d,#6c5b7b,#c06c84)',
  'linear-gradient(135deg,#134e5e,#71b280)',
  'linear-gradient(135deg,#41295a,#2f0743)',
  'linear-gradient(135deg,#e96443,#904e95)',
];

/* ---------- 演示账号数据（demo） ---------- */
function demoData() {
  const groups = [
    { id: 'g_default', name: '常用推荐', order: 0, hidden: false, collapsed: false, isPrivate: false },
    { id: uid('g'), name: '开发工具', order: 1, hidden: false, collapsed: false, isPrivate: false },
    { id: uid('g'), name: '内网系统', order: 2, hidden: false, collapsed: false, isPrivate: false },
    { id: uid('g'), name: '购物生活', order: 3, hidden: false, collapsed: false, isPrivate: false },
    { id: uid('g'), name: '影音娱乐', order: 4, hidden: false, collapsed: false, isPrivate: false },
  ];
  const [g1, g2, g3, g4, g5] = groups.map(g => g.id);
  const bookmarks = [
    mkBm(g1, 'GitHub', 'https://github.com', '代码托管平台'),
    mkBm(g1, '哔哩哔哩', 'https://www.bilibili.com', '国内知名的视频弹幕网站'),
    mkBm(g1, '知乎', 'https://www.zhihu.com', '有问题，就会有答案'),
    mkBm(g1, '微博', 'https://weibo.com'),
    mkBm(g1, '豆瓣', 'https://www.douban.com', '书影音兴趣社区'),
    mkBm(g1, 'DeepSeek', 'https://chat.deepseek.com', 'AI 对话助手'),
    mkBm(g2, 'MDN', 'https://developer.mozilla.org', 'Web 技术权威文档'),
    mkBm(g2, 'Stack Overflow', 'https://stackoverflow.com', '程序问答社区'),
    mkBm(g2, 'npm', 'https://www.npmjs.com', 'Node 包管理仓库'),
    mkBm(g2, 'Can I use', 'https://caniuse.com', '浏览器兼容性查询'),
    mkBm(g2, 'Vite', 'https://vitejs.dev', '下一代前端构建工具'),
    mkBm(g2, 'regex101', 'https://regex101.com', '正则表达式调试'),
    mkBm(g2, 'JSON Editor', 'https://jsoneditoronline.org', 'JSON 在线编辑'),
    mkBm(g3, '路由器后台', 'http://192.168.1.1', 'OpenWrt 管理页'),
    mkBm(g3, '群晖 NAS', 'http://192.168.1.10:5000', 'DSM 管理界面'),
    mkBm(g3, 'Jellyfin', 'http://192.168.1.10:8096', '家庭影音库'),
    mkBm(g3, 'GitLab 内网', 'http://gitlab.company.internal', '公司代码仓库'),
    mkBm(g3, 'Jenkins', 'http://10.0.0.8:8080', 'CI 构建平台'),
    mkBm(g3, 'Grafana', 'http://10.0.0.8:3000', '监控大盘'),
    mkBm(g4, '淘宝', 'https://www.taobao.com'),
    mkBm(g4, '京东', 'https://www.jd.com'),
    mkBm(g4, '什么值得买', 'https://www.smzdm.com', '消费决策平台'),
    mkBm(g4, '美团', 'https://www.meituan.com'),
  ];
  // “影音娱乐”分组放 26 条，用于演示“列表模式按屏幕高度自动切换网格”
  const media = ['YouTube|https://www.youtube.com', 'Netflix|https://www.netflix.com', '爱奇艺|https://www.iqiyi.com', '腾讯视频|https://v.qq.com', '优酷|https://youku.com', '芒果TV|https://www.mgtv.com', 'AcFun|https://www.acfun.cn', '斗鱼直播|https://www.douyu.com', '虎牙直播|https://www.huya.com', '哔哩哔哩直播|https://live.bilibili.com', 'Twitch|https://www.twitch.tv', '网易云音乐|https://music.163.com', 'QQ音乐|https://y.qq.com', 'Spotify|https://open.spotify.com', '喜马拉雅|https://www.ximalaya.com', '豆瓣电影|https://movie.douban.com', 'IMDb|https://www.imdb.com', '时光网|http://www.mtime.com', '猫眼电影|https://www.maoyan.com', '淘票票|https://www.taopiaopiao.com', '央视网|https://tv.cctv.com', 'PP视频|https://www.pptv.com', '搜狐视频|https://tv.sohu.com', '咪咕视频|https://www.miguvideo.com', '韩剧TV|https://www.hanjutv.com', '人人视频|https://www.renrendianying.com'];
  media.forEach(s => { const [name, url] = s.split('|'); bookmarks.push(mkBm(g5, name, url)); });
  bookmarks.forEach((b, i) => b.order = i);
  return { version: 1, updatedAt: Date.now(), settings: defaultSettings(), groups, bookmarks, engines: buildEngines() };
}

/* ---------- 新账号初始化数据 ---------- */
function starterData() {
  const g = { id: 'g_default', name: '默认分组', order: 0, hidden: false, collapsed: false, isPrivate: false };
  const bookmarks = [
    mkBm(g.id, '必应', 'https://www.bing.com', '点击右上角 ⚙ 可以自定义你的导航页'),
    mkBm(g.id, 'GitHub', 'https://github.com'),
  ];
  return { version: 1, updatedAt: Date.now(), settings: defaultSettings(), groups: [g], bookmarks, engines: buildEngines() };
}

/* ================= 存储层（模拟后端） ================= */
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { toast('存储失败：' + e.message); return false; } },
  del(k) { localStorage.removeItem(k); },
};
const loadUsers = () => LS.get('yiya:users', {});
const saveUsers = u => LS.set('yiya:users', u);
const dataKey = u => 'yiya:data:' + u;

let currentUser = null;
let data = null;

function saveData() { data.updatedAt = Date.now(); LS.set(dataKey(currentUser), data); }

function seedIfNeeded() {
  const users = loadUsers();
  if (!users.demo) {
    users.demo = { password: 'demo123', role: 'admin', createdAt: Date.now() };
    saveUsers(users);
  }
  if (!LS.get(dataKey('demo'), null)) LS.set(dataKey('demo'), demoData());
}

/* ================= Toast ================= */
function toast(msg, opts = {}) {
  const el = document.createElement('div');
  el.className = 'toast';
  el.innerHTML = `<span>${esc(msg)}</span>`;
  if (opts.actionText) {
    const btn = document.createElement('button');
    btn.textContent = opts.actionText;
    btn.onclick = () => { opts.onAction?.(); dismiss(); };
    el.appendChild(btn);
  }
  $('#toast-root').appendChild(el);
  let gone = false;
  const dismiss = () => { if (!gone) { gone = true; el.remove(); } };
  setTimeout(dismiss, opts.duration || 4200);
}

/* ================= 弹窗 ================= */
function openModal(html) {
  const overlay = document.createElement('div');
  overlay.className = 'modal-overlay';
  overlay.innerHTML = `<div class="modal">${html}</div>`;
  const close = () => overlay.remove();
  overlay.addEventListener('mousedown', e => { if (e.target === overlay) close(); });
  $('#modal-root').appendChild(overlay);
  return { overlay, close };
}

function confirmModal(title, bodyHtml, okText, onOk, danger = true) {
  const { close } = openModal(`
    <h3>${esc(title)}</h3>
    <div style="font-size:13.5px;line-height:1.8">${bodyHtml}</div>
    <div class="form-actions">
      <button class="btn ghost" data-x="cancel">取消</button>
      <button class="btn ${danger ? 'danger' : ''}" data-x="ok">${esc(okText)}</button>
    </div>`);
  $('[data-x="cancel"]').onclick = close;
  $('[data-x="ok"]').onclick = () => { onOk(); close(); };
}

/* ================= 认证 ================= */
let authMode = 'login';

function initAuth() {
  $$('.auth-tab').forEach(t => t.onclick = () => {
    authMode = t.dataset.mode;
    $$('.auth-tab').forEach(x => x.classList.toggle('active', x === t));
    $('#auth-password2').classList.toggle('hidden', authMode === 'login');
    $('#auth-submit').textContent = authMode === 'login' ? '登 录' : '注 册';
    authError('');
  });
  $('#auth-submit').onclick = submitAuth;
  $('#auth-password').addEventListener('keydown', e => { if (e.key === 'Enter') submitAuth(); });
  $('#auth-password2').addEventListener('keydown', e => { if (e.key === 'Enter') submitAuth(); });
}

function authError(msg) {
  const el = $('#auth-error');
  el.textContent = msg;
  el.classList.toggle('hidden', !msg);
}

function submitAuth() {
  const username = $('#auth-username').value.trim();
  const password = $('#auth-password').value;
  const users = loadUsers();
  if (!/^[a-zA-Z0-9_]{3,20}$/.test(username)) return authError('用户名需为 3~20 位字母/数字/下划线');
  if (authMode === 'register') {
    if (users[username]) return authError('用户名已被占用');
    if (password.length < 8 || !/[a-zA-Z]/.test(password) || !/\d/.test(password)) return authError('密码至少 8 位，且需包含字母和数字');
    if (password !== $('#auth-password2').value) return authError('两次输入的密码不一致');
    users[username] = { password, role: Object.keys(users).length === 0 ? 'admin' : 'user', createdAt: Date.now() };
    saveUsers(users);
    LS.set(dataKey(username), starterData());
    enterApp(username);
    toast('注册成功，欢迎使用 yiya_start');
  } else {
    if (!users[username] || users[username].password !== password) return authError('用户名或密码错误');
    enterApp(username);
  }
}

function enterApp(username) {
  currentUser = username;
  data = LS.get(dataKey(username), null) || starterData();
  if ($('#auth-remember').checked) LS.set('yiya:session', username); else sessionStorage.setItem('yiya:session', username);
  $('#auth-view').classList.add('hidden');
  $('#app-view').classList.remove('hidden');
  renderAll();
  setTimeout(() => $('#search-input').focus(), 60);
}

function logout() {
  LS.del('yiya:session'); sessionStorage.removeItem('yiya:session');
  location.reload();
}

/* ================= 主题与背景 ================= */
function applyTheme() {
  const t = data.settings.theme;
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

function applyBackground() {
  const b = data.settings.background;
  const bg = $('#bg');
  if (b.type === 'image' && b.value) {
    bg.style.background = `center/cover no-repeat url("${b.value}")`;
  } else if (b.type === 'color') {
    bg.style.background = b.color;
  } else if (b.type === 'gradient') {
    bg.style.background = GRADIENT_PRESETS[b.gradient] || GRADIENT_PRESETS[0];
  } else {
    bg.style.background = GRADIENT_PRESETS[0];
  }
  bg.classList.toggle('blur', b.blur > 0);
  bg.style.setProperty('--bg-blur', b.blur + 'px');
  $('#bg-mask').style.setProperty('--mask-opacity', b.maskOpacity);
}

function applyCardSize() {
  const map = { small: { w: 168, i: 32 }, medium: { w: 210, i: 40 }, large: { w: 260, i: 48 } };
  const c = map[data.settings.cardSize] || map.medium;
  document.documentElement.style.setProperty('--card-w', c.w + 'px');
  document.documentElement.style.setProperty('--icon-size', c.i + 'px');
}

/* ================= 渲染：整体 ================= */
function renderAll() {
  applyTheme(); applyBackground(); applyCardSize();
  renderHeader();
  renderGroups();
}

function currentEngine() {
  return data.engines.find(e => e.isDefault && e.enabled) || data.engines.find(e => e.enabled) || data.engines[0];
}

function letterIconHtml(name, url, small = false) {
  const hue = hashHue(name);
  const fav = url ? faviconFor(url) : null;
  return `<span class="letter-icon${small ? ' small' : ''}" style="background:hsl(${hue},55%,48%)">
    <span>${esc([...name][0] || '?')}</span>
    ${fav ? `<img src="${esc(fav)}" onerror="this.remove()" alt="">` : ''}
    ${url && isInternalUrl(url) ? '<span class="badge-intranet">内网</span>' : ''}
  </span>`;
}

function renderHeader() {
  const e = currentEngine();
  $('#engine-icon').outerHTML = letterIconHtml(e.name, null, true).replace('class="letter-icon small"', 'id="engine-icon" class="letter-icon small"');
  $('#engine-name').textContent = e.name;
  $('#view-toggle').innerHTML = data.settings.viewMode === 'grid' ? I.list : I.grid;
  $('#view-toggle').title = data.settings.viewMode === 'grid' ? '切换为列表视图' : '切换为网格视图';
  $('#user-btn').textContent = currentUser[0].toUpperCase();
}

/* ================= 自动切换（F6 核心规则） ================= */
const ROW_H = 48; // 与 --row-h 设计值一致
function isAutoGrid(groupBookmarks) {
  const s = data.settings, c = s.listAutoSwitch;
  if (s.viewMode !== 'list' || c.mode === 'off') return false;
  if (c.mode === 'fixed') return groupBookmarks.length > c.fixedCount;
  // auto：内容高度 > 视口高度 × 比例系数
  return groupBookmarks.length * ROW_H > window.innerHeight * (c.viewportRatio || 1.3);
}

/* ================= 渲染：分组与书签 ================= */
function groupBookmarks(gid) {
  return data.bookmarks.filter(b => b.groupId === gid).sort((a, b) => a.order - b.order);
}

function renderGroups() {
  const box = $('#groups-container');
  const groups = [...data.groups].sort((a, b) => a.order - b.order);
  box.innerHTML = '';
  groups.forEach(g => box.appendChild(groupEl(g)));
}

function groupEl(g) {
  const bms = groupBookmarks(g.id);
  const autoGrid = isAutoGrid(bms);
  const mode = data.settings.viewMode === 'list' && !autoGrid ? 'list' : 'grid';
  const section = document.createElement('section');
  section.className = 'group-section';
  section.dataset.groupId = g.id;

  const header = document.createElement('div');
  header.className = 'group-header';
  header.innerHTML = `
    <span class="drag-handle" draggable="true" title="拖拽调整分组顺序">${I.grip}</span>
    <span class="group-name">${esc(g.name)}</span>
    <span class="group-count">${bms.length}</span>
    ${autoGrid ? '<span class="badge-auto">已自动切换为网格</span>' : ''}
    ${g.hidden ? '<span class="badge-hidden">已隐藏</span>' : ''}
    <button class="gh-btn" data-act="add" title="向该分组添加网址">${I.plus}</button>
    <button class="gh-btn always" data-act="hide" title="${g.hidden ? '显示该分组网址' : '隐藏该分组网址'}">${g.hidden ? I.eyeOff : I.eye}</button>
    <button class="gh-btn always" data-act="collapse" title="${g.collapsed ? '展开' : '折叠'}" style="${g.collapsed ? 'transform:rotate(-90deg)' : ''}">${I.chevron}</button>
    <span class="group-more-wrap">
      <button class="gh-btn" data-act="more" title="分组操作">${I.more}</button>
    </span>`;
  header.querySelector('[data-act="add"]').onclick = () => bookmarkModal(null, g.id);
  header.querySelector('[data-act="hide"]').onclick = () => { g.hidden = !g.hidden; saveData(); renderGroups(); };
  header.querySelector('[data-act="collapse"]').onclick = () => { g.collapsed = !g.collapsed; saveData(); renderGroups(); };
  header.querySelector('[data-act="more"]').onclick = ev => { ev.stopPropagation(); openGroupMenu(ev.currentTarget.parentElement, g); };
  section.appendChild(header);

  const body = document.createElement('div');
  if (g.hidden || g.collapsed) {
    body.style.display = 'none';
  } else if (bms.length === 0) {
    body.innerHTML = '<div class="bm-body-empty">分组为空，点击上方 ＋ 添加网址</div>';
  } else {
    body.className = mode === 'grid' ? 'bm-grid' : 'bm-list';
    bms.forEach(b => body.appendChild(bookmarkEl(b, mode)));
  }
  body.dataset.body = g.id;
  section.appendChild(body);
  return section;
}

function bookmarkEl(b, mode) {
  const el = document.createElement(mode === 'grid' ? 'div' : 'div');
  el.className = mode === 'grid' ? 'bm-card' : 'bm-row';
  el.draggable = true;
  el.dataset.bmid = b.id;
  const desc = b.description || b.url;
  el.innerHTML = `
    ${letterIconHtml(b.name, b.url)}
    <span class="bm-name">${esc(b.name)}</span>
    ${mode === 'list' ? `<span class="bm-desc">${esc(desc)}</span>` : ''}
    <span class="bm-actions">
      <button class="bm-act" data-act="edit" title="编辑">${I.edit}</button>
      <button class="bm-act" data-act="del" title="删除">${I.trash}</button>
    </span>`;
  el.title = b.url;
  el.querySelector('[data-act="edit"]').onclick = ev => { ev.stopPropagation(); bookmarkModal(b); };
  el.querySelector('[data-act="del"]').onclick = ev => { ev.stopPropagation(); deleteBookmark(b.id); };
  el.onclick = () => openBookmark(b);
  return el;
}

function openBookmark(b) {
  b.visitCount = (b.visitCount || 0) + 1;
  b.lastVisitedAt = Date.now();
  saveData();
  if (data.settings.openInNewTab) window.open(b.url, '_blank'); else location.href = b.url;
}

function deleteBookmark(id) {
  const idx = data.bookmarks.findIndex(b => b.id === id);
  if (idx < 0) return;
  const [removed] = data.bookmarks.splice(idx, 1);
  saveData(); renderGroups();
  toast(`已删除「${removed.name}」`, {
    actionText: '撤销',
    onAction: () => { data.bookmarks.splice(idx, 0, removed); saveData(); renderGroups(); },
  });
}

/* ---------- 分组更多菜单 ---------- */
function openGroupMenu(wrapEl, g) {
  closeAllDropdowns();
  const menu = document.createElement('div');
  menu.className = 'dropdown';
  menu.style.cssText = 'position:absolute;right:0;top:calc(100% + 4px);';
  menu.innerHTML = `
    <div class="dd-item" data-a="rename">重命名分组</div>
    <div class="dd-item" data-a="addgroup">新建分组</div>
    ${g.id !== 'g_default' ? '<div class="dd-item danger" data-a="del">删除分组</div>' : ''}`;
  menu.querySelector('[data-a="rename"]').onclick = () => { groupModal(g); };
  menu.querySelector('[data-a="addgroup"]').onclick = () => { groupModal(null); };
  menu.querySelector('[data-a="del"]')?.addEventListener('click', () => deleteGroupFlow(g));
  wrapEl.appendChild(menu);
  activeDropdowns.push(menu);
}

function groupModal(g) {
  const { close } = openModal(`
    <h3>${g ? '重命名分组' : '新建分组'}</h3>
    <div class="form-row"><label>分组名称</label><input type="text" id="gm-name" maxlength="20" value="${g ? esc(g.name) : ''}" placeholder="如：工作、娱乐、内网系统"></div>
    <div class="form-actions">
      <button class="btn ghost" data-x="cancel">取消</button>
      <button class="btn" data-x="ok">${g ? '保存' : '创建'}</button>
    </div>`);
  const input = $('#gm-name'); input.focus();
  $('[data-x="cancel"]').onclick = close;
  const ok = () => {
    const name = input.value.trim();
    if (!name) return input.focus();
    if (g) { g.name = name; }
    else { data.groups.push({ id: uid('g'), name, order: Math.max(0, ...data.groups.map(x => x.order)) + 1, hidden: false, collapsed: false, isPrivate: false }); }
    saveData(); renderGroups(); close();
    toast(g ? '分组已重命名' : `已创建分组「${name}」`);
  };
  $('[data-x="ok"]').onclick = ok;
  input.addEventListener('keydown', e => { if (e.key === 'Enter') ok(); });
}

function deleteGroupFlow(g) {
  const count = groupBookmarks(g.id).length;
  if (count === 0) {
    data.groups = data.groups.filter(x => x.id !== g.id);
    saveData(); renderGroups(); toast(`已删除分组「${g.name}」`);
    return;
  }
  const { close } = openModal(`
    <h3>删除分组「${esc(g.name)}」</h3>
    <p style="font-size:13px;color:var(--text-dim);margin-bottom:14px">该分组下有 ${count} 个网址，请选择处理方式：</p>
    <label class="radio-line"><input type="radio" name="dg" value="move" checked> 网址移入「默认分组」</label>
    <label class="radio-line"><input type="radio" name="dg" value="cascade"> 同时删除组内全部网址</label>
    <div class="form-actions">
      <button class="btn ghost" data-x="cancel">取消</button>
      <button class="btn danger" data-x="ok">删除分组</button>
    </div>`);
  $('[data-x="cancel"]').onclick = close;
  $('[data-x="ok"]').onclick = () => {
    const mode = $('input[name="dg"]:checked').value;
    if (mode === 'move') data.bookmarks.forEach(b => { if (b.groupId === g.id) b.groupId = 'g_default'; });
    else data.bookmarks = data.bookmarks.filter(b => b.groupId !== g.id);
    data.groups = data.groups.filter(x => x.id !== g.id);
    saveData(); renderGroups(); close(); toast(`已删除分组「${g.name}」`);
  };
}

/* ---------- 添加 / 编辑网址弹窗 ---------- */
function bookmarkModal(b, presetGroupId) {
  const isEdit = !!b;
  const groups = [...data.groups].sort((a, c) => a.order - c.order);
  const { close } = openModal(`
    <h3>${isEdit ? '编辑网址' : '添加网址'}</h3>
    <div class="form-row"><label>名称 *</label><input type="text" id="bm-name" maxlength="30" value="${isEdit ? esc(b.name) : ''}" placeholder="如：GitHub"></div>
    <div class="form-row"><label>URL *（支持内网地址，未填协议自动补全）</label><input type="text" id="bm-url" value="${isEdit ? esc(b.url) : ''}" placeholder="如：https://github.com 或 192.168.1.1:8080"></div>
    <div class="form-row"><label>所属分组</label>
      <select id="bm-group">${groups.map(g => `<option value="${g.id}" ${(isEdit ? b.groupId : presetGroupId) === g.id ? 'selected' : ''}>${esc(g.name)}</option>`).join('')}</select>
    </div>
    <div class="form-row"><label>描述 / 备注（列表模式下展示）</label><input type="text" id="bm-desc" maxlength="60" value="${isEdit ? esc(b.description || '') : ''}"></div>
    <p class="hint-text">图标将自动抓取 favicon；抓取失败时使用首字母彩色图标（正式版支持手动上传）。</p>
    <div class="form-actions">
      <button class="btn ghost" data-x="cancel">取消</button>
      <button class="btn" data-x="ok">${isEdit ? '保存' : '添加'}</button>
    </div>`);
  $('#bm-name').focus();
  $('[data-x="cancel"]').onclick = close;
  const ok = () => {
    const name = $('#bm-name').value.trim();
    const url = normalizeUrl($('#bm-url').value);
    const groupId = $('#bm-group').value;
    const description = $('#bm-desc').value.trim();
    if (!name) { $('#bm-name').focus(); return; }
    if (!url) { toast('URL 格式不正确'); $('#bm-url').focus(); return; }
    if (!isEdit && data.bookmarks.some(x => x.url === url)) {
      // 演示 F1 重复 URL 提示
      confirmModal('网址已存在', `「${esc(url)}」已在收藏中，确定要重复添加吗？`, '仍然添加', () => doAdd(), false);
      return;
    }
    doAdd();
    function doAdd() {
      if (isEdit) Object.assign(b, { name, url, groupId, description, updatedAt: Date.now() });
      else data.bookmarks.push({ id: uid('b'), groupId, name, url, icon: '', description, order: Math.max(0, ...data.bookmarks.filter(x => x.groupId === groupId).map(x => x.order)) + 1, visitCount: 0, createdAt: Date.now(), updatedAt: Date.now() });
      saveData(); renderGroups(); close();
      toast(isEdit ? '已保存修改' : `已添加「${name}」`);
    }
  };
  $('[data-x="ok"]').onclick = ok;
  $('#bm-url').addEventListener('keydown', e => { if (e.key === 'Enter') ok(); });
}

/* ================= 搜索 ================= */
let searchSel = -1;

function initSearch() {
  const input = $('#search-input');
  input.addEventListener('input', debounce(renderSearchDropdown, 120));
  input.addEventListener('keydown', e => {
    const items = $$('#search-dropdown .dd-item');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!items.length) return;
      e.preventDefault();
      searchSel = e.key === 'ArrowDown' ? (searchSel + 1) % items.length : (searchSel - 1 + items.length) % items.length;
      items.forEach((it, i) => it.classList.toggle('dd-highlight', i === searchSel));
      items[searchSel].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      if (searchSel >= 0 && items[searchSel]) items[searchSel].click();
      else doSearch(input.value);
    } else if (e.key === 'Escape') {
      closeAllDropdowns();
    }
  });
  input.addEventListener('focus', () => { if (input.value.trim()) renderSearchDropdown(); });
  $('#search-go').onclick = () => doSearch(input.value);
  $('#engine-btn').onclick = ev => { ev.stopPropagation(); toggleEngineDropdown(); };
}

function doSearch(raw) {
  const q = raw.trim();
  if (!q) return;
  // 引擎关键字前缀，如 "g 天气"
  let engine = currentEngine(), keyword = q;
  const m = q.match(/^(\w+)\s+(.+)$/);
  if (m && ENGINE_ALIASES[m[1].toLowerCase()]) {
    const e2 = data.engines.find(e => e.id === ENGINE_ALIASES[m[1].toLowerCase()] && e.enabled);
    if (e2) { engine = e2; keyword = m[2]; }
  }
  const url = engine.urlTemplate.replace('%s', encodeURIComponent(keyword));
  closeAllDropdowns();
  if (data.settings.openInNewTab) window.open(url, '_blank'); else location.href = url;
}

function renderSearchDropdown() {
  const q = $('#search-input').value.trim();
  const dd = $('#search-dropdown');
  searchSel = -1;
  if (!q) { dd.classList.add('hidden'); return; }
  const ql = q.toLowerCase();
  const matched = data.bookmarks
    .filter(b => b.name.toLowerCase().includes(ql) || b.url.toLowerCase().includes(ql) || (b.description || '').toLowerCase().includes(ql))
    .slice(0, 6);
  let html = matched.map((b, i) => `
    <div class="dd-item" data-type="bm" data-i="${i}">
      ${letterIconHtml(b.name, b.url, true)}<span>${esc(b.name)}</span><span class="bm-url">${esc(b.url)}</span>
    </div>`).join('');
  html += `<div class="dd-item" data-type="engine"><span>使用 <b>${esc(currentEngine().name)}</b> 搜索“${esc(q)}”</span><span class="dd-tag">回车</span></div>`;
  dd.innerHTML = html;
  dd.classList.remove('hidden');
  $$('.dd-item', dd).forEach(item => item.onclick = () => {
    if (item.dataset.type === 'bm') openBookmark(matched[+item.dataset.i]);
    else doSearch(q);
  });
}

function toggleEngineDropdown() {
  const dd = $('#engine-dropdown');
  const wasHidden = dd.classList.contains('hidden');
  closeAllDropdowns();
  if (!wasHidden) return;
  const cur = currentEngine();
  dd.innerHTML = data.engines
    .filter(e => e.enabled)
    .sort((a, b) => a.order - b.order)
    .map(e => `<div class="dd-item" data-id="${e.id}">${letterIconHtml(e.name, null, true)}<span>${esc(e.name)}</span>${e.id === cur.id ? '<span class="dd-check">✓</span>' : ''}</div>`)
    .join('') + `<div class="dd-item" data-manage="1"><span style="color:var(--text-dim)">管理搜索引擎…</span></div>`;
  $$('.dd-item', dd).forEach(it => it.onclick = () => {
    if (it.dataset.manage) { closeAllDropdowns(); openSettings('engines'); return; }
    const e = data.engines.find(x => x.id === it.dataset.id);
    data.engines.forEach(x => x.isDefault = x === e);
    saveData(); renderHeader(); closeAllDropdowns();
  });
  dd.classList.remove('hidden');
}

/* ================= 下拉统一关闭 ================= */
const activeDropdowns = [];
function closeAllDropdowns() {
  ['#engine-dropdown', '#search-dropdown', '#user-menu'].forEach(s => $(s).classList.add('hidden'));
  activeDropdowns.splice(0).forEach(el => el.remove());
}
document.addEventListener('click', e => {
  if (!e.target.closest('#search-box') && !e.target.closest('#user-menu-wrap') && !e.target.closest('.group-more-wrap')) closeAllDropdowns();
});

/* ================= 拖拽排序（F4） ================= */
let dragCtx = null; // {type:'bookmark'|'group', id, fromGroup}

function initDnd() {
  const box = $('#groups-container');

  box.addEventListener('dragstart', e => {
    const bmEl = e.target.closest('[data-bmid]');
    const handle = e.target.closest('.drag-handle');
    if (bmEl) {
      dragCtx = { type: 'bookmark', id: bmEl.dataset.bmid };
      bmEl.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', '');
    } else if (handle) {
      const section = handle.closest('.group-section');
      dragCtx = { type: 'group', id: section.dataset.groupId };
      section.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', '');
    }
  });

  box.addEventListener('dragend', () => {
    dragCtx = null;
    $$('.dragging, .drag-over-before, .drag-over-after', box).forEach(el => el.classList.remove('dragging', 'drag-over-before', 'drag-over-after'));
  });

  box.addEventListener('dragover', e => {
    if (!dragCtx) return;
    e.preventDefault();
    $$('.drag-over-before, .drag-over-after', box).forEach(el => el.classList.remove('drag-over-before', 'drag-over-after'));
    if (dragCtx.type === 'bookmark') {
      const over = e.target.closest('[data-bmid]');
      if (over && over.dataset.bmid !== dragCtx.id) {
        const r = over.getBoundingClientRect();
        const grid = over.classList.contains('bm-card');
        const before = grid ? (e.clientX - r.left) < r.width / 2 : (e.clientY - r.top) < r.height / 2;
        over.classList.add(before ? 'drag-over-before' : 'drag-over-after');
        over.dataset.dropPos = before ? 'before' : 'after';
      }
    } else if (dragCtx.type === 'group') {
      const section = e.target.closest('.group-section');
      if (section && section.dataset.groupId !== dragCtx.id) {
        const r = section.getBoundingClientRect();
        const before = (e.clientY - r.top) < r.height / 2;
        section.classList.add(before ? 'drag-over-before' : 'drag-over-after');
        section.dataset.dropPos = before ? 'before' : 'after';
      }
    }
  });

  box.addEventListener('drop', e => {
    if (!dragCtx) return;
    e.preventDefault();
    if (dragCtx.type === 'bookmark') {
      const bm = data.bookmarks.find(b => b.id === dragCtx.id);
      const over = e.target.closest('[data-bmid]');
      const body = e.target.closest('[data-body]');
      if (!bm) return;
      if (over && over.dataset.bmid !== bm.id) {
        const target = data.bookmarks.find(b => b.id === over.dataset.bmid);
        bm.groupId = target.groupId;
        reorderAfterMove(bm, target, over.dataset.dropPos === 'after');
      } else if (body) {
        bm.groupId = body.dataset.body;
        reorderAfterMove(bm, null, true);
      }
      bm.updatedAt = Date.now();
    } else if (dragCtx.type === 'group') {
      const section = e.target.closest('.group-section');
      if (!section || section.dataset.groupId === dragCtx.id) return;
      const list = [...data.groups].sort((a, b) => a.order - b.order);
      const moved = list.find(g => g.id === dragCtx.id);
      const target = list.find(g => g.id === section.dataset.groupId);
      list.splice(list.indexOf(moved), 1);
      list.splice(list.indexOf(target) + (section.dataset.dropPos === 'after' ? 1 : 0), 0, moved);
      list.forEach((g, i) => g.order = i);
    }
    saveData(); renderGroups();
  });
}

function reorderAfterMove(bm, target, after) {
  const siblings = groupBookmarks(bm.groupId).filter(x => x.id !== bm.id);
  let idx = target ? siblings.indexOf(target) + (after ? 1 : 0) : siblings.length;
  siblings.splice(idx, 0, bm);
  siblings.forEach((x, i) => x.order = i);
}

/* ================= 设置抽屉 ================= */
function openSettings(anchor) {
  renderDrawer();
  $('#drawer-overlay').classList.remove('hidden');
  $('#settings-drawer').classList.remove('hidden');
  if (anchor === 'engines') setTimeout(() => $('#sec-engines')?.scrollIntoView({ behavior: 'smooth' }), 60);
}
function closeSettings() {
  $('#drawer-overlay').classList.add('hidden');
  $('#settings-drawer').classList.add('hidden');
}

function renderDrawer() {
  const s = data.settings;
  const drawer = $('#settings-drawer');
  drawer.innerHTML = `
    <div class="drawer-head"><h2>设置</h2><button class="gh-btn always" id="drawer-close">✕</button></div>
    <div class="drawer-body">

      <section>
        <h3>外观</h3>
        <div class="set-row"><span>主题</span>
          <div class="seg" data-set="theme">
            <button data-v="light" class="${s.theme === 'light' ? 'active' : ''}">浅色</button>
            <button data-v="dark" class="${s.theme === 'dark' ? 'active' : ''}">深色</button>
            <button data-v="auto" class="${s.theme === 'auto' ? 'active' : ''}">跟随系统</button>
          </div>
        </div>
        <div class="set-row"><span>卡片大小</span>
          <div class="seg" data-set="cardSize">
            <button data-v="small" class="${s.cardSize === 'small' ? 'active' : ''}">小</button>
            <button data-v="medium" class="${s.cardSize === 'medium' ? 'active' : ''}">中</button>
            <button data-v="large" class="${s.cardSize === 'large' ? 'active' : ''}">大</button>
          </div>
        </div>
      </section>

      <section>
        <h3>背景</h3>
        <div class="set-row"><span>类型</span>
          <div class="seg" data-set="bgtype">
            <button data-v="default" class="${s.background.type === 'default' ? 'active' : ''}">默认</button>
            <button data-v="gradient" class="${s.background.type === 'gradient' ? 'active' : ''}">渐变</button>
            <button data-v="color" class="${s.background.type === 'color' ? 'active' : ''}">纯色</button>
            <button data-v="image" class="${s.background.type === 'image' ? 'active' : ''}">图片</button>
          </div>
        </div>
        <div id="bg-config"></div>
        <div class="set-row"><span>遮罩透明度</span><input type="range" id="set-mask" min="0" max="0.8" step="0.05" value="${s.background.maskOpacity}"><span id="mask-val">${Math.round(s.background.maskOpacity * 100)}%</span></div>
        <div class="set-row"><span>背景模糊</span><input type="range" id="set-blur" min="0" max="20" step="1" value="${s.background.blur}"><span id="blur-val">${s.background.blur}px</span></div>
        <input type="file" id="bg-file" accept="image/*" class="hidden">
      </section>

      <section>
        <h3>布局</h3>
        <div class="set-row"><span>默认视图</span>
          <div class="seg" data-set="viewMode">
            <button data-v="grid" class="${s.viewMode === 'grid' ? 'active' : ''}">网格</button>
            <button data-v="list" class="${s.viewMode === 'list' ? 'active' : ''}">列表</button>
          </div>
        </div>
        <div class="set-row"><span>列表自动切网格</span>
          <div class="seg" data-set="autoMode">
            <button data-v="auto" class="${s.listAutoSwitch.mode === 'auto' ? 'active' : ''}">智能</button>
            <button data-v="fixed" class="${s.listAutoSwitch.mode === 'fixed' ? 'active' : ''}">固定条数</button>
            <button data-v="off" class="${s.listAutoSwitch.mode === 'off' ? 'active' : ''}">关闭</button>
          </div>
        </div>
        <div class="set-row" id="row-ratio" ${s.listAutoSwitch.mode !== 'auto' ? 'style="display:none"' : ''}>
          <span>超出一屏比例</span><input type="range" id="set-ratio" min="1" max="2" step="0.1" value="${s.listAutoSwitch.viewportRatio}"><span id="ratio-val">${Math.round(s.listAutoSwitch.viewportRatio * 100 - 100)}%</span>
        </div>
        <div class="set-row" id="row-fixed" ${s.listAutoSwitch.mode !== 'fixed' ? 'style="display:none"' : ''}>
          <span>条数阈值</span><input type="number" id="set-fixed" min="5" max="100" value="${s.listAutoSwitch.fixedCount}" style="width:90px">
        </div>
        <p class="hint-text">智能模式：分组内容高度超过一屏的设定比例时，该分组自动切换为网格展示（演示：将「影音娱乐」所在窗口调小，或切到列表视图观察徽标变化）。</p>
        <div class="set-row"><span>新标签页打开链接</span><input type="checkbox" id="set-newtab" ${s.openInNewTab ? 'checked' : ''}></div>
      </section>

      <section id="sec-engines">
        <h3>搜索引擎</h3>
        <div id="engine-list"></div>
        <div class="engine-add">
          <div class="set-row"><span>名称</span><input type="text" id="ne-name" placeholder="如：知乎搜索" maxlength="12"></div>
          <div class="set-row"><span>URL 模板</span><input type="text" id="ne-url" placeholder="如：https://www.zhihu.com/search?q=%s"></div>
          <p class="hint-text">用 <b>%s</b> 表示搜索关键词。预置引擎（必应/百度/Google）可禁用、不可删除。</p>
          <div style="display:flex;justify-content:flex-end"><button class="btn" id="ne-add">添加引擎</button></div>
        </div>
      </section>

      <section>
        <h3>数据</h3>
        <div class="set-row"><span>备份 / 迁移</span>
          <span style="display:flex;gap:8px">
            <button class="btn ghost" id="btn-export">导出 JSON</button>
            <button class="btn ghost" id="btn-import">导入 JSON</button>
          </span>
        </div>
        <input type="file" id="import-file" accept="application/json" class="hidden">
        <div class="set-row"><span>重置</span><button class="btn danger" id="btn-reset">恢复初始数据</button></div>
      </section>

      <section>
        <h3>账号（${esc(currentUser)}）</h3>
        <div class="set-row"><span>安全</span><button class="btn ghost" id="btn-chpwd">修改密码</button></div>
        <div class="set-row"><span>会话</span><button class="btn danger" id="btn-logout">退出登录</button></div>
      </section>
    </div>`;

  $('#drawer-close').onclick = closeSettings;
  bindDrawerEvents();
  renderBgConfig();
  renderEngineList();
}

function bindDrawerEvents() {
  const s = data.settings;
  // 分段选择器
  $$('.seg').forEach(seg => seg.addEventListener('click', e => {
    const btn = e.target.closest('button[data-v]');
    if (!btn) return;
    const key = seg.dataset.set, v = btn.dataset.v;
    if (key === 'theme') { s.theme = v; applyTheme(); }
    if (key === 'cardSize') { s.cardSize = v; applyCardSize(); }
    if (key === 'viewMode') { s.viewMode = v; renderHeader(); }
    if (key === 'bgtype') { s.background.type = v; applyBackground(); renderBgConfig(); }
    if (key === 'autoMode') {
      s.listAutoSwitch.mode = v;
      $('#row-ratio').style.display = v === 'auto' ? '' : 'none';
      $('#row-fixed').style.display = v === 'fixed' ? '' : 'none';
    }
    $$('button', seg).forEach(b => b.classList.toggle('active', b === btn));
    saveData(); renderGroups();
  }));

  $('#set-mask').oninput = e => { s.background.maskOpacity = +e.target.value; $('#mask-val').textContent = Math.round(e.target.value * 100) + '%'; applyBackground(); saveData(); };
  $('#set-blur').oninput = e => { s.background.blur = +e.target.value; $('#blur-val').textContent = e.target.value + 'px'; applyBackground(); saveData(); };
  $('#set-ratio').oninput = e => { s.listAutoSwitch.viewportRatio = +e.target.value; $('#ratio-val').textContent = Math.round(e.target.value * 100 - 100) + '%'; saveData(); renderGroups(); };
  $('#set-fixed').onchange = e => { s.listAutoSwitch.fixedCount = Math.max(5, +e.target.value || 20); saveData(); renderGroups(); };
  $('#set-newtab').onchange = e => { s.openInNewTab = e.target.checked; saveData(); };

  // 背景上传
  $('#bg-file').onchange = e => {
    const file = e.target.files[0];
    if (!file) return;
    if (file.size > 2.5 * 1024 * 1024) { toast('原型限制图片 ≤ 2.5MB（正式版会自动压缩并存储在服务端）'); return; }
    const reader = new FileReader();
    reader.onload = () => { s.background.type = 'image'; s.background.value = reader.result; saveData(); applyBackground(); renderDrawer(); toast('背景已更新'); };
    reader.readAsDataURL(file);
  };

  // 引擎管理
  $('#ne-add').onclick = () => {
    const name = $('#ne-name').value.trim();
    const tpl = $('#ne-url').value.trim();
    if (!name) { $('#ne-name').focus(); return; }
    if (!tpl.includes('%s')) { toast('URL 模板需包含 %s 占位符'); $('#ne-url').focus(); return; }
    data.engines.push({ id: uid('e'), name, urlTemplate: tpl, icon: '', isDefault: false, builtin: false, enabled: true, order: Math.max(0, ...data.engines.map(e => e.order)) + 1 });
    saveData(); renderEngineList(); toast(`已添加引擎「${name}」`);
  };

  // 数据
  $('#btn-export').onclick = exportData;
  $('#btn-import').onclick = () => $('#import-file').click();
  $('#import-file').onchange = importData;
  $('#btn-reset').onclick = () => confirmModal('恢复初始数据', '将清空当前账号的全部收藏与设置，恢复到初始状态。<br>建议先「导出 JSON」备份。确定继续吗？', '恢复初始数据', () => { data = starterData(); saveData(); renderAll(); closeSettings(); toast('已恢复初始数据'); });
  $('#btn-chpwd').onclick = changePwdModal;
  $('#btn-logout').onclick = logout;
}

function renderBgConfig() {
  const s = data.settings;
  const box = $('#bg-config');
  const t = s.background.type;
  if (t === 'gradient' || t === 'default') {
    box.innerHTML = `<div class="set-row"><span>渐变选择</span><div class="grad-swatches">${GRADIENT_PRESETS.map((g, i) => `<div class="sw ${s.background.gradient === i ? 'active' : ''}" data-i="${i}" style="background:${g}"></div>`).join('')}</div></div>`;
    $$('.sw', box).forEach(sw => sw.onclick = () => { s.background.type = 'gradient'; s.background.gradient = +sw.dataset.i; saveData(); applyBackground(); renderBgConfig(); });
  } else if (t === 'color') {
    box.innerHTML = `<div class="set-row"><span>颜色</span><input type="color" id="bg-color" value="${s.background.color}"></div>`;
    $('#bg-color').oninput = e => { s.background.color = e.target.value; saveData(); applyBackground(); };
  } else if (t === 'image') {
    box.innerHTML = `
      <div class="set-row"><span>图片 URL</span><span class="grow" style="display:flex;gap:6px"><input type="url" id="bg-url" placeholder="https://…"><button class="btn ghost" id="bg-url-ok">应用</button></span></div>
      <div class="set-row"><span>本地上传</span><button class="btn ghost" id="bg-upload">选择图片…</button></div>`;
    $('#bg-url-ok').onclick = () => { const v = $('#bg-url').value.trim(); if (!v) return; s.background.value = v; saveData(); applyBackground(); toast('背景已更新'); };
    $('#bg-upload').onclick = () => $('#bg-file').click();
  } else box.innerHTML = '';
}

function renderEngineList() {
  const list = $('#engine-list');
  const engines = [...data.engines].sort((a, b) => a.order - b.order);
  list.innerHTML = engines.map((e, i) => `
    <div class="engine-row">
      ${letterIconHtml(e.name, null, true)}
      <span class="ename">${esc(e.name)}</span>
      <span class="etag">${e.builtin ? '预置' : '自定义'}${e.isDefault ? ' · 默认' : ''}${e.enabled ? '' : ' · 已禁用'}</span>
      <span class="spacer"></span>
      <button class="mini-btn" data-a="up" ${i === 0 ? 'disabled' : ''}>↑</button>
      <button class="mini-btn" data-a="down" ${i === engines.length - 1 ? 'disabled' : ''}>↓</button>
      ${e.isDefault ? '' : `<button class="mini-btn" data-a="default" ${e.enabled ? '' : 'disabled'}>设为默认</button>`}
      ${e.builtin ? `<button class="mini-btn" data-a="toggle">${e.enabled ? '禁用' : '启用'}</button>` : `<button class="mini-btn" data-a="edit">编辑</button><button class="mini-btn danger" data-a="del">删除</button>`}
    </div>`).join('');

  $$('.engine-row', list).forEach((row, i) => {
    const e = engines[i];
    row.querySelectorAll('.mini-btn').forEach(btn => btn.onclick = () => {
      const a = btn.dataset.a;
      if (a === 'up' || a === 'down') {
        const j = a === 'up' ? i - 1 : i + 1;
        [engines[i].order, engines[j].order] = [engines[j].order, engines[i].order];
      } else if (a === 'default') {
        data.engines.forEach(x => x.isDefault = x === e);
      } else if (a === 'toggle') {
        if (e.enabled) {
          const rest = data.engines.filter(x => x.enabled && x !== e);
          if (rest.length === 0) { toast('至少保留一个启用的搜索引擎'); return; }
          e.enabled = false;
          if (e.isDefault) { e.isDefault = false; rest[0].isDefault = true; toast(`默认引擎已切换为「${rest[0].name}」`); }
        } else e.enabled = true;
      } else if (a === 'edit') {
        engineEditModal(e);
        return;
      } else if (a === 'del') {
        if (e.isDefault) { toast('默认引擎不可删除，请先切换默认引擎'); return; }
        data.engines = data.engines.filter(x => x !== e);
      }
      saveData(); renderEngineList(); renderHeader();
    });
  });
}

function engineEditModal(e) {
  const { close } = openModal(`
    <h3>编辑引擎</h3>
    <div class="form-row"><label>名称</label><input type="text" id="ee-name" maxlength="12" value="${esc(e.name)}"></div>
    <div class="form-row"><label>URL 模板（%s 为关键词占位符）</label><input type="text" id="ee-url" value="${esc(e.urlTemplate)}"></div>
    <div class="form-actions"><button class="btn ghost" data-x="cancel">取消</button><button class="btn" data-x="ok">保存</button></div>`);
  $('[data-x="cancel"]').onclick = close;
  $('[data-x="ok"]').onclick = () => {
    const name = $('#ee-name').value.trim(), tpl = $('#ee-url').value.trim();
    if (!name || !tpl.includes('%s')) { toast('请填写名称，且 URL 模板需包含 %s'); return; }
    Object.assign(e, { name, urlTemplate: tpl });
    saveData(); renderEngineList(); renderHeader(); close(); toast('引擎已保存');
  };
}

/* ================= 数据导入导出 ================= */
function exportData() {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `yiya-start-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  toast('已导出备份文件');
}

function importData(e) {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    let parsed;
    try { parsed = JSON.parse(reader.result); } catch { toast('文件不是合法的 JSON'); return; }
    if (!parsed || !Array.isArray(parsed.groups) || !Array.isArray(parsed.bookmarks) || !parsed.settings) { toast('文件格式不正确，无法导入'); return; }
    if (!Array.isArray(parsed.engines) || parsed.engines.length === 0) parsed.engines = buildEngines();
    confirmModal('导入数据', `包含 ${parsed.groups.length} 个分组、${parsed.bookmarks.length} 个网址。<br>导入将<b>覆盖</b>当前账号数据（合并模式将在正式版提供），确定继续吗？`, '覆盖导入', () => {
      data = parsed;
      saveData(); renderAll(); closeSettings(); toast('导入完成');
    });
  };
  reader.readAsText(file);
}

/* ================= 账号 ================= */
function changePwdModal() {
  const { close } = openModal(`
    <h3>修改密码</h3>
    <div class="form-row"><label>当前密码</label><input type="password" id="cp-old"></div>
    <div class="form-row"><label>新密码（至少 8 位，含字母和数字）</label><input type="password" id="cp-new"></div>
    <div class="form-row"><label>确认新密码</label><input type="password" id="cp-new2"></div>
    <div class="form-actions"><button class="btn ghost" data-x="cancel">取消</button><button class="btn" data-x="ok">保存</button></div>`);
  $('[data-x="cancel"]').onclick = close;
  $('[data-x="ok"]').onclick = () => {
    const users = loadUsers();
    const oldP = $('#cp-old').value, newP = $('#cp-new').value;
    if (users[currentUser].password !== oldP) { toast('当前密码错误'); return; }
    if (newP.length < 8 || !/[a-zA-Z]/.test(newP) || !/\d/.test(newP)) { toast('新密码至少 8 位且包含字母和数字'); return; }
    if (newP !== $('#cp-new2').value) { toast('两次输入的新密码不一致'); return; }
    users[currentUser].password = newP;
    saveUsers(users); close(); toast('密码已修改');
  };
}

/* ================= 帮助 ================= */
function helpModal() {
  openModal(`
    <h3>原型功能说明</h3>
    <ul class="help-list">
      <li><b>演示账号</b>：demo / demo123（含 5 个分组、26 条大分组示例数据）</li>
      <li><b>搜索框</b>：回车用当前引擎搜索（真实跳转）；输入时自动匹配收藏网址可直接打开；支持前缀切换引擎，如 <b>g 天气</b>（Google）、<b>bd 天气</b>（百度）；快捷键 <b>/</b> 聚焦</li>
      <li><b>网格 / 列表</b>：右上角按钮切换；列表模式下分组内容高度超过一屏 30%（设置里可调）时该分组<b>自动切网格</b>——可切到列表视图，观察「影音娱乐」分组的徽标提示</li>
      <li><b>拖拽排序</b>：拖动卡片调整顺序、跨分组移动；拖动分组左侧 ⋮⋮ 手柄调整分组顺序</li>
      <li><b>分组</b>：眼睛 = 隐藏/显示组内网址；箭头 = 折叠；⋯ = 重命名/删除/新建</li>
      <li><b>网址</b>：悬停卡片出现编辑/删除；删除支持 5 秒撤销；支持内网地址（自动标「内网」角标）</li>
      <li><b>设置</b>：主题、背景（渐变/纯色/图片URL/上传、遮罩、模糊）、卡片大小、自动切换阈值、搜索引擎管理、JSON 导入导出、修改密码</li>
      <li><b>数据</b>：保存在浏览器 localStorage，模拟"轻量后端 + 按账号隔离"；注册新账号可体验空白初始化</li>
    </ul>
    <div class="form-actions"><button class="btn" data-x="ok">知道了</button></div>`)
    .overlay.querySelector('[data-x="ok"]').onclick = e => e.target.closest('.modal-overlay').remove();
}

/* ================= 快捷键 ================= */
document.addEventListener('keydown', e => {
  if ($('#app-view').classList.contains('hidden')) return;
  const inInput = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '');
  if (e.key === '/' && !inInput) { e.preventDefault(); $('#search-input').focus(); }
  if (e.key === 'Escape') { closeAllDropdowns(); }
  if ((e.key === 'n' || e.key === 'N') && !inInput) { e.preventDefault(); bookmarkModal(null, 'g_default'); }
});

/* ================= 视图切换 / 头部按钮 ================= */
function initHeader() {
  $('#view-toggle').onclick = () => {
    data.settings.viewMode = data.settings.viewMode === 'grid' ? 'list' : 'grid';
    saveData(); renderHeader(); renderGroups();
  };
  $('#add-bookmark-btn').onclick = () => bookmarkModal(null, 'g_default');
  $('#settings-btn').onclick = () => openSettings();
  $('#drawer-overlay').onclick = closeSettings;
  $('#user-btn').onclick = ev => {
    ev.stopPropagation();
    const menu = $('#user-menu');
    const wasHidden = menu.classList.contains('hidden');
    closeAllDropdowns();
    if (wasHidden) menu.classList.remove('hidden');
  };
  $('#user-menu').addEventListener('click', e => {
    const act = e.target.closest('.dd-item')?.dataset.action;
    if (act === 'logout') logout();
    if (act === 'change-pwd') { closeAllDropdowns(); changePwdModal(); }
  });
  $('#help-btn').onclick = helpModal;
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (data?.settings.theme === 'auto') applyTheme(); });
}

/* ================= 初始化 ================= */
(function init() {
  seedIfNeeded();
  initAuth();
  initHeader();
  initSearch();
  initDnd();
  window.addEventListener('resize', debounce(() => { if (data) renderGroups(); }, 160));

  const session = LS.get('yiya:session', null) || sessionStorage.getItem('yiya:session');
  if (session && loadUsers()[session]) {
    $('#auth-view').classList.add('hidden');
    $('#app-view').classList.remove('hidden');
    currentUser = session;
    data = LS.get(dataKey(session), null) || starterData();
    renderAll();
    setTimeout(() => $('#search-input').focus(), 60);
  } else {
    $('#auth-view').classList.remove('hidden');
    setTimeout(() => $('#auth-username').focus(), 60);
  }
})();

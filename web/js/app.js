/* =====================================================
   yiya_start 前端主逻辑
   轻量后端 + Cookie 会话 + 全量文档同步（乐观并发控制）
   ===================================================== */
import { api } from './api.js';
'use strict';

/* ================= 工具 ================= */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const uid = p => p + '_' + Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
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
    u = (isInternalUrl('http://' + u) ? 'http://' : 'https://') + u;
  }
  try { new URL(u); return u; } catch { return null; }
}

/** favicon 走后端代理（内网地址也可抓取，前提是服务器与其同网络）；ver 用于手动刷新后绕过浏览器缓存 */
function faviconFor(url, ver) {
  const urls = [...new Set((Array.isArray(url) ? url : [url]).filter(Boolean))];
  if (!urls.length) return '';
  const qs = urls.map(u => 'url=' + encodeURIComponent(u)).join('&');
  return '/api/favicon?' + qs + (ver ? '&v=' + ver : '');
}

/** 服务端 favicon 改为后台抓取后首次请求会先返回 404；这里做有限次退避重试，抓取完成即可显示图标 */
const FAVICON_RETRY_DELAYS = [1200, 2500, 5000, 10000];
window.__faviconError = img => {
  img.style.visibility = 'hidden'; // 后台抓取返回 404 重试期间不显示浏览器的裂图图标
  const tries = Number(img.dataset.favRetry || 0);
  const base = img.dataset.favBase || '';
  if (!base || tries >= FAVICON_RETRY_DELAYS.length) { img.remove(); return; }
  img.dataset.favRetry = String(tries + 1);
  setTimeout(() => {
    if (!img.isConnected) return;
    img.src = `${base}${base.includes('?') ? '&' : '?'}retry=${tries + 1}`;
  }, FAVICON_RETRY_DELAYS[tries]);
};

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
  refresh: '<svg viewBox="0 0 24 24" width="15" height="15"><path d="M20.5 12a8.5 8.5 0 11-2.49-6.01M21 3v5h-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

/* ================= 常量 ================= */
const ENGINE_ALIASES = { bing: 'e_bing', bd: 'e_baidu', baidu: 'e_baidu', g: 'e_google', gg: 'e_google', google: 'e_google' };

const GRADIENT_PRESETS = [
  'linear-gradient(160deg,#0f2027,#203a43 45%,#2c5364)',
  'linear-gradient(135deg,#232526,#414345)',
  'linear-gradient(135deg,#355c7d,#6c5b7b,#c06c84)',
  'linear-gradient(135deg,#134e5e,#71b280)',
  'linear-gradient(135deg,#41295a,#2f0743)',
  'linear-gradient(135deg,#e96443,#904e95)',
];

function defaultSettings() {
  return {
    theme: 'dark',
    background: { type: 'default', value: '', color: '#2c5364', gradient: 0, maskOpacity: 0.3, blur: 0 },
    viewMode: 'grid',
    listAutoSwitch: { mode: 'auto', viewportRatio: 1.3, fixedCount: 20 },
    openInNewTab: true,
    showRecentGroup: false,
    cardSize: 'medium',
    networkMode: 'public',
    avatar: '',
  };
}

const NET_MODE_KEY = 'yiya.netMode';

/** 当前打开模式：public（公网）| intranet（内网） */
function netMode() {
  return data?.settings?.networkMode === 'intranet' ? 'intranet' : 'public';
}

/** 书签实际使用的地址：双地址按当前模式选择；只填一个时始终用它 */
function bookmarkUrl(b) {
  const pub = b.publicUrl || '';
  const lan = b.intranetUrl || '';
  if (pub && lan) return netMode() === 'intranet' ? lan : pub;
  return pub || lan;
}

/** 悬停提示中同时展示公网/内网地址 */
function bookmarkUrlTitle(b) {
  return [
    b.publicUrl ? `公网：${b.publicUrl}` : '',
    b.intranetUrl ? `内网：${b.intranetUrl}` : '',
  ].filter(Boolean).join('\n');
}

function defaultEngines() {
  return [
    { id: 'e_bing', name: '必应', urlTemplate: 'https://www.bing.com/search?q=%s', icon: '', isDefault: true, builtin: true, enabled: true, order: 0 },
    { id: 'e_baidu', name: '百度', urlTemplate: 'https://www.baidu.com/s?wd=%s', icon: '', isDefault: false, builtin: true, enabled: true, order: 1 },
    { id: 'e_google', name: 'Google', urlTemplate: 'https://www.google.com/search?q=%s', icon: '', isDefault: false, builtin: true, enabled: true, order: 2 },
  ];
}

/** 游客（未登录）的本地展示数据：只有共享站点与默认设置/引擎 */
function guestDoc() {
  return { version: 1, settings: defaultSettings(), groups: [], bookmarks: [], engines: defaultEngines() };
}

/** 旧数据只有单个 url：内网地址迁到 intranetUrl，公网地址迁到 publicUrl */
function normalizeBookmarks(doc) {
  doc.bookmarks = Array.isArray(doc.bookmarks) ? doc.bookmarks : [];
  for (const b of doc.bookmarks) {
    if (typeof b.url === 'string' && b.url) {
      if (!b.publicUrl && !b.intranetUrl) {
        if (isInternalUrl(b.url)) b.intranetUrl = b.url;
        else b.publicUrl = b.url;
      }
      delete b.url;
    }
    b.publicUrl = b.publicUrl || '';
    b.intranetUrl = b.intranetUrl || '';
  }
}

function normalizeSharedDoc(doc) {
  doc.groups = Array.isArray(doc.groups) ? doc.groups : [];
  normalizeBookmarks(doc);
  return doc;
}

/** 宽容合并，保证旧版本/导入数据字段完整 */
function normalizeDoc(doc, ensureDefaultGroup = true) {
  doc.groups = Array.isArray(doc.groups) ? doc.groups : [];
  doc.groupOrder = Array.isArray(doc.groupOrder) ? doc.groupOrder.filter(id => typeof id === 'string') : [];
  normalizeBookmarks(doc);
  if (!Array.isArray(doc.engines) || !doc.engines.length) doc.engines = defaultEngines();
  doc.settings = { ...defaultSettings(), ...(doc.settings || {}) };
  doc.settings.background = { ...defaultSettings().background, ...(doc.settings.background || {}) };
  doc.settings.listAutoSwitch = { ...defaultSettings().listAutoSwitch, ...(doc.settings.listAutoSwitch || {}) };
  if (ensureDefaultGroup && !doc.groups.some(g => g.id === 'g_default')) {
    doc.groups.unshift({ id: 'g_default', name: '默认分组', order: -1, hidden: false, collapsed: false, isPrivate: false });
  }
  return doc;
}

/* ================= 全局状态与同步 ================= */
let currentUser = null;   // { id, username, role }；null 表示游客
let data = null;          // 当前账号的数据文档（游客时为本地默认文档）
let baseUpdatedAt = 0;    // 已与服务端一致的 updatedAt
let dirty = false;        // 有未同步的本地修改
let syncing = false;

let shared = null;        // { doc, canEdit } 共享站点文档（所有人可见）
let baseSharedUpdatedAt = 0;
let sharedDirty = false;
let sharedSyncing = false;

const isAdmin = () => currentUser?.role === 'admin';
const isSharedGroupId = gid => !!shared && shared.doc.groups.some(g => g.id === gid);
const isSharedBookmark = id => !!shared && shared.doc.bookmarks.some(b => b.id === id);

/** 本地数据变更后调用：防抖同步到服务端（游客仅本地展示，不落库） */
function saveData() {
  if (!currentUser) return;
  data.updatedAt = Date.now();
  dirty = true;
  scheduleSync();
}
const scheduleSync = debounce(() => syncNow(), 600);

/** 共享站点变更后调用：仅管理员可写 */
function saveShared() {
  if (!isAdmin() || !shared) return;
  shared.doc.updatedAt = Date.now();
  sharedDirty = true;
  scheduleSharedSync();
}
const scheduleSharedSync = debounce(() => syncSharedNow(), 600);

async function syncSharedNow() {
  if (sharedSyncing || !sharedDirty || !isAdmin()) return;
  sharedSyncing = true;
  try {
    const r = await api('/api/shared', { method: 'PUT', body: { doc: shared.doc, baseUpdatedAt: baseSharedUpdatedAt } });
    baseSharedUpdatedAt = r.updatedAt;
    sharedDirty = false;
  } catch (e) {
    if (e.status === 409 && e.data?.doc) {
      shared.doc = normalizeSharedDoc(e.data.doc);
      baseSharedUpdatedAt = e.data.updatedAt;
      sharedDirty = false;
      renderAll();
      toast('共享站点已在其他设备修改，已同步最新内容');
    } else if (e.status === 403) {
      sharedDirty = false;
      toast('无权限修改共享站点');
    } else if (e.status === 401) {
      location.reload();
    } else {
      toast('共享站点同步失败：' + e.message + '，稍后自动重试');
      setTimeout(() => { if (sharedDirty) syncSharedNow(); }, 5000);
    }
  } finally {
    sharedSyncing = false;
  }
}

async function loadShared() {
  const r = await api('/api/shared');
  shared = { doc: normalizeSharedDoc(r.doc), canEdit: !!r.canEdit };
  baseSharedUpdatedAt = r.updatedAt;
  sharedDirty = false;
}

async function syncNow() {
  if (syncing || !dirty) return;
  syncing = true;
  try {
    const r = await api('/api/data', { method: 'PUT', body: { doc: data, baseUpdatedAt } });
    baseUpdatedAt = r.updatedAt;
    dirty = false;
  } catch (e) {
    if (e.status === 409 && e.data?.doc) {
      // 冲突：服务端数据更新（其他设备改过），以服务端为准
      data = normalizeDoc(e.data.doc);
      baseUpdatedAt = e.data.updatedAt;
      dirty = false;
      renderAll();
      toast('数据已在其他设备修改，已同步最新内容');
    } else if (e.status === 401) {
      location.reload();
      return;
    } else {
      toast('同步失败：' + e.message + '，稍后自动重试');
      setTimeout(() => { if (dirty) syncNow(); }, 5000);
    }
  } finally {
    syncing = false;
  }
}

/** 窗口重新聚焦时拉取最新数据（多端同步；共享站点对所有人生效） */
async function pullLatest() {
  if (dirty) syncNow();
  try {
    const s = await api('/api/shared');
    let changed = false;
    if (!sharedDirty && s.updatedAt > baseSharedUpdatedAt) {
      shared = { doc: normalizeSharedDoc(s.doc), canEdit: !!s.canEdit };
      baseSharedUpdatedAt = s.updatedAt;
      changed = true;
    }
    if (currentUser) {
      const r = await api('/api/data');
      if (!dirty && r.updatedAt > baseUpdatedAt) {
        data = normalizeDoc(r.doc);
        baseUpdatedAt = r.updatedAt;
        changed = true;
      }
    }
    if (changed) renderAll();
  } catch (e) {
    if (e.status === 401 && currentUser) location.reload();
  }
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
  $('#auth-back').onclick = closeAuth;
  $$('.auth-tab').forEach(t => t.onclick = () => {
    authMode = t.dataset.mode;
    $$('.auth-tab').forEach(x => x.classList.toggle('active', x === t));
    $('#auth-password2').classList.toggle('hidden', authMode === 'login');
    $('#remember-row').classList.toggle('hidden', authMode === 'register');
    $('#auth-submit').textContent = authMode === 'login' ? '登 录' : '注 册';
    authError('');
  });
  $('#auth-submit').onclick = submitAuth;
  ['#auth-username', '#auth-password', '#auth-password2'].forEach(s =>
    $(s).addEventListener('keydown', e => { if (e.key === 'Enter') submitAuth(); }));
}

function authError(msg) {
  const el = $('#auth-error');
  el.textContent = msg;
  el.classList.toggle('hidden', !msg);
}

async function submitAuth() {
  const username = $('#auth-username').value.trim();
  const password = $('#auth-password').value;
  authError('');
  try {
    if (authMode === 'register') {
      if (password !== $('#auth-password2').value) return authError('两次输入的密码不一致');
      const r = await api('/api/auth/register', { method: 'POST', body: { username, password } });
      enterApp(r.user);
      toast('注册成功，欢迎使用 yiya_start');
    } else {
      const r = await api('/api/auth/login', { method: 'POST', body: { username, password, remember: $('#auth-remember').checked } });
      enterApp(r.user);
    }
  } catch (e) {
    authError(e.message);
  }
}

async function enterApp(user) {
  currentUser = user;
  const [r, s] = await Promise.all([api('/api/data'), api('/api/shared')]);
  data = normalizeDoc(r.doc);
  baseUpdatedAt = r.updatedAt;
  dirty = false;
  shared = { doc: normalizeSharedDoc(s.doc), canEdit: !!s.canEdit };
  baseSharedUpdatedAt = s.updatedAt;
  sharedDirty = false;
  loadKuma(); // 异步加载监控状态，不阻塞首屏
  closeAuth();
  $('#app-view').classList.remove('hidden');
  renderAll();
  setTimeout(() => $('#search-input').focus(), 60);
}

/** 游客模式：不登录也能浏览共享站点 */
async function enterGuest() {
  currentUser = null;
  data = normalizeDoc(guestDoc(), false);
  try {
    const m = localStorage.getItem(NET_MODE_KEY);
    if (m === 'public' || m === 'intranet') data.settings.networkMode = m;
  } catch { /* 隐私模式下不可用，忽略 */ }
  baseUpdatedAt = 0;
  dirty = false;
  await loadShared();
  closeAuth();
  $('#app-view').classList.remove('hidden');
  renderAll();
  setTimeout(() => $('#search-input').focus(), 60);
}

function openAuth() {
  $('#app-view').classList.add('hidden');
  $('#auth-view').classList.remove('hidden');
  $('#auth-back').classList.toggle('hidden', !!currentUser);
  authError('');
  setTimeout(() => $('#auth-username').focus(), 60);
}

function closeAuth() {
  $('#auth-view').classList.add('hidden');
  $('#app-view').classList.remove('hidden');
}

async function logout() {
  try { await api('/api/auth/logout', { method: 'POST' }); } catch { /* 忽略 */ }
  location.reload();
}

/* ================= 主题与背景 ================= */
function applyTheme() {
  const t = data.settings.theme;
  const dark = t === 'dark' || (t === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
}

/** 背景明暗检测：用于自动切换页面文字/图标颜色 */
let bgToneSeq = 0;
const bgImageLumCache = new Map();

function perceivedLuminance(r, g, b) {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function cssColorLuminance(str) {
  const hexes = String(str).match(/#([0-9a-f]{3}|[0-9a-f]{6})\b/gi);
  if (!hexes?.length) return null;
  const values = hexes.map(h => {
    let c = h.slice(1);
    if (c.length === 3) c = c.split('').map(x => x + x).join('');
    return perceivedLuminance(parseInt(c.slice(0, 2), 16), parseInt(c.slice(2, 4), 16), parseInt(c.slice(4, 6), 16)) / 255;
  });
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function sampleImageLuminance(url) {
  if (bgImageLumCache.has(url)) return bgImageLumCache.get(url);
  const p = new Promise(resolve => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const size = 32;
        const canvas = document.createElement('canvas');
        canvas.width = size; canvas.height = size;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        const scale = Math.max(size / img.naturalWidth, size / img.naturalHeight);
        const w = img.naturalWidth * scale;
        const h = img.naturalHeight * scale;
        ctx.drawImage(img, (size - w) / 2, (size - h) / 2, w, h);
        const pixels = ctx.getImageData(0, 0, size, size).data;
        let sum = 0, count = 0;
        for (let i = 0; i < pixels.length; i += 4) {
          if (pixels[i + 3] < 16) continue;
          sum += perceivedLuminance(pixels[i], pixels[i + 1], pixels[i + 2]);
          count++;
        }
        resolve(count ? sum / count / 255 : null);
      } catch { resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
  bgImageLumCache.set(url, p);
  return p;
}

function setBgTone(tone) {
  const mask = $('#bg-mask');
  if (tone === 'dark' || tone === 'light') {
    document.body.dataset.bgTone = tone;
    // 遮罩与文字颜色相反，进一步提升可读性
    mask.style.setProperty('--mask-color', tone === 'dark' ? '0,0,0' : '255,255,255');
  } else {
    delete document.body.dataset.bgTone;
    mask.style.removeProperty('--mask-color');
  }
}

async function applyBackgroundContrast(b) {
  const seq = ++bgToneSeq;
  let lum = null;
  if (b.type === 'color') lum = cssColorLuminance(b.color);
  else if (b.type === 'gradient') lum = cssColorLuminance(GRADIENT_PRESETS[b.gradient] || GRADIENT_PRESETS[0]);
  else if (b.type === 'image' && b.value) lum = await sampleImageLuminance(b.value);
  else lum = cssColorLuminance(GRADIENT_PRESETS[0]);

  if (seq !== bgToneSeq) return;
  setBgTone(lum == null ? null : lum < 0.52 ? 'dark' : 'light');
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
  applyBackgroundContrast(b);
}

function applyCardSize() {
  const map = { small: { w: 84, i: 34 }, medium: { w: 104, i: 42 }, large: { w: 128, i: 52 } };
  const c = map[data.settings.cardSize] || map.medium;
  document.documentElement.style.setProperty('--card-w', c.w + 'px');
  document.documentElement.style.setProperty('--icon-size', c.i + 'px');
}

function setNetMode(mode) {
  if (mode !== 'public' && mode !== 'intranet') return;
  data.settings.networkMode = mode;
  if (currentUser) saveData();
  else { try { localStorage.setItem(NET_MODE_KEY, mode); } catch { /* 忽略 */ } }
  renderHeader();
  renderGroups();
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

function letterIconHtml(name, url, small = false, ver = '', icon = '', badgeUrl = null) {
  const hue = hashHue(name);
  const urls = (Array.isArray(url) ? url : [url]).filter(Boolean);
  const effective = badgeUrl ?? urls[0] ?? '';
  const autoFav = !icon && urls.length > 0;
  const fav = icon || (autoFav ? faviconFor(urls, ver) : null);
  const imgAttrs = autoFav
    ? ` data-fav-base="${esc(fav)}" data-fav-retry="0" loading="lazy" decoding="async" onerror="window.__faviconError(this)"`
    : ' onerror="this.remove()"';
  return `<span class="letter-icon${small ? ' small' : ''}" style="background:hsl(${hue},55%,48%)">
    <span class="letter">${esc([...name][0] || '?')}</span>
    ${fav ? `<img src="${esc(fav)}" onload="this.style.visibility='';this.parentElement.classList.add('has-icon')"${imgAttrs} alt="">` : ''}
    ${effective && isInternalUrl(effective) ? '<span class="badge-intranet">内网</span>' : ''}
  </span>`;
}

/** 书签图标：优先自定义图标，其次自动 favicon；双地址时优先公网，失败再回退内网 */
function iconHtml(b, small = false) {
  const urls = [b.publicUrl, b.intranetUrl].filter(Boolean);
  return letterIconHtml(b.name, urls, small, b.iconVer || '', b.icon || '', bookmarkUrl(b));
}

function renderHeader() {
  const e = currentEngine();
  $('#engine-icon').outerHTML = letterIconHtml(e.name, null, true).replace('class="letter-icon small"', 'id="engine-icon" class="letter-icon small"');
  $('#engine-name').textContent = e.name;
  $('#view-toggle').innerHTML = data.settings.viewMode === 'grid' ? I.list : I.grid;
  $('#view-toggle').title = data.settings.viewMode === 'grid' ? '切换为列表视图' : '切换为网格视图';
  const mode = netMode();
  $$('#net-mode-toggle button').forEach(btn => btn.classList.toggle('active', btn.dataset.mode === mode));
  $('#net-mode-toggle').title = mode === 'intranet'
    ? '当前内网模式：同时配置两种地址时打开内网地址'
    : '当前公网模式：同时配置两种地址时打开公网地址';
  const kumaView = mainView === 'kuma';
  $('#main-view-toggle').classList.toggle('hidden', !(kumaState.enabled && currentUser));
  $$('#main-view-toggle button').forEach(b => b.classList.toggle('active', b.dataset.view === mainView));
  $('#net-mode-toggle').classList.toggle('hidden', kumaView);
  $('#view-toggle').classList.toggle('hidden', kumaView);
  $('#add-bookmark-btn').classList.toggle('hidden', !currentUser || kumaView);
  $('#gallery-btn').classList.toggle('hidden', !currentUser || kumaView);
  $('#settings-btn').classList.toggle('hidden', !currentUser);
  $('#user-menu-users').classList.toggle('hidden', !isAdmin());
  const btn = $('#user-btn');
  const avatar = currentUser ? (data.settings.avatar || '') : '';
  btn.classList.toggle('guest', !currentUser);
  btn.classList.toggle('has-avatar', !!avatar);
  btn.title = currentUser ? currentUser.username : '登录 / 注册';
  if (avatar) btn.innerHTML = `<img src="${esc(avatar)}" alt="头像">`;
  else btn.innerHTML = currentUser ? currentUser.username[0].toUpperCase() : '登录';
}

/* ================= 自动切换（F6 核心规则） ================= */
const ROW_H = 48; // 与 --row-h 设计值一致
function isAutoGrid(groupBookmarks) {
  const s = data.settings, c = s.listAutoSwitch;
  if (s.viewMode !== 'list' || c.mode === 'off') return false;
  if (c.mode === 'fixed') return groupBookmarks.length > c.fixedCount;
  return groupBookmarks.length * ROW_H > window.innerHeight * (c.viewportRatio || 1.3);
}

/* ================= 渲染：分组与书签 ================= */
function bookmarksOf(src) {
  return src === 'shared' ? (shared?.doc.bookmarks || []) : data.bookmarks;
}

function groupBookmarks(gid) {
  const src = isSharedGroupId(gid) ? 'shared' : 'private';
  return bookmarksOf(src).filter(b => b.groupId === gid).sort((a, b) => a.order - b.order);
}

/** 共享与私有分组统一排序：优先按用户自定义的 groupOrder，未记录的分组按“共享在前、各自 order”追加 */
function allGroups() {
  const out = [];
  if (shared) {
    [...shared.doc.groups].sort((a, b) => a.order - b.order)
      .forEach(g => out.push({ g, src: 'shared' }));
  }
  [...data.groups].sort((a, b) => a.order - b.order)
    .forEach(g => out.push({ g, src: 'private' }));
  const pos = new Map((data.groupOrder || []).map((id, i) => [id, i]));
  const rank = item => pos.has(item.g.id) ? pos.get(item.g.id) : Infinity;
  return out.sort((a, b) => {
    const ra = rank(a), rb = rank(b);
    return ra === rb ? 0 : (ra < rb ? -1 : 1);
  });
}

function allBookmarks() {
  return [...(shared?.doc.bookmarks || []), ...(data?.bookmarks || [])];
}

/** 编辑网址时可选的目标分组：管理员可跨共享/私有选择，其他用户仅限自己的私有分组 */
function bookmarkGroupOptions(src) {
  if (isAdmin()) return allGroups().map(({ g, src: s }) => ({ id: g.id, name: g.name, src: s }));
  return [...(src === 'shared' ? shared.doc.groups : data.groups)]
    .sort((a, b) => a.order - b.order)
    .map(g => ({ id: g.id, name: g.name, src }));
}

function renderGroups() {
  const box = $('#groups-container');
  const groups = allGroups().filter(({ g, src }) => {
    // 空的共享分组只对管理员展示（方便直接添加），普通用户/游客无需看到空分组
    if (src === 'shared' && !isAdmin() && groupBookmarks(g.id).length === 0) return false;
    return true;
  });
  box.innerHTML = '';
  if (!groups.length) {
    box.innerHTML = `<div class="guest-empty">
      <p>${currentUser ? '还没有分组，点击右上角 ＋ 添加网址' : '暂无共享站点'}</p>
      ${currentUser ? '' : '<button class="btn" id="guest-login">登录 / 注册，管理我的收藏</button>'}
    </div>`;
    $('#guest-login')?.addEventListener('click', openAuth);
    return;
  }
  groups.forEach(({ g, src }) => box.appendChild(groupEl(g, src)));
}

function groupEl(g, src) {
  const isShared = src === 'shared';
  const editable = isShared ? isAdmin() : !!currentUser;
  const bms = groupBookmarks(g.id);
  const autoGrid = isAutoGrid(bms);
  const mode = data.settings.viewMode === 'list' && !autoGrid ? 'list' : 'grid';
  const section = document.createElement('section');
  section.className = 'group-section';
  section.dataset.groupId = g.id;
  section.dataset.src = src;

  const header = document.createElement('div');
  header.className = 'group-header';
  header.innerHTML = `
    ${editable ? `<span class="drag-handle" draggable="true" title="拖拽调整分组顺序">${I.grip}</span>` : ''}
    <span class="group-name">${esc(g.name)}</span>
    <span class="group-count">${bms.length}</span>
    ${isShared ? '<span class="badge-shared">共享</span>' : ''}
    ${autoGrid ? '<span class="badge-auto">已自动切换为网格</span>' : ''}
    ${!isShared && g.hidden ? '<span class="badge-hidden">已隐藏</span>' : ''}
    ${editable ? `<button class="gh-btn" data-act="add" title="向该分组添加网址">${I.plus}</button>` : ''}
    ${isShared ? '' : `<button class="gh-btn always" data-act="hide" title="${g.hidden ? '显示该分组网址' : '隐藏该分组网址'}">${g.hidden ? I.eyeOff : I.eye}</button>
    <button class="gh-btn always" data-act="collapse" title="${g.collapsed ? '展开' : '折叠'}" style="${g.collapsed ? 'transform:rotate(-90deg)' : ''}">${I.chevron}</button>`}
    ${editable ? `<span class="group-more-wrap">
      <button class="gh-btn" data-act="more" title="分组操作">${I.more}</button>
    </span>` : ''}`;
  header.querySelector('[data-act="add"]')?.addEventListener('click', () => bookmarkModal(null, g.id, src));
  header.querySelector('[data-act="hide"]')?.addEventListener('click', () => { g.hidden = !g.hidden; saveData(); renderGroups(); });
  header.querySelector('[data-act="collapse"]')?.addEventListener('click', () => { g.collapsed = !g.collapsed; saveData(); renderGroups(); });
  header.querySelector('[data-act="more"]')?.addEventListener('click', ev => { ev.stopPropagation(); openGroupMenu(ev.currentTarget.parentElement, g, src); });
  section.appendChild(header);

  const body = document.createElement('div');
  if (!isShared && (g.hidden || g.collapsed)) {
    body.style.display = 'none';
  } else if (bms.length === 0) {
    body.innerHTML = `<div class="bm-body-empty">${editable ? '分组为空，点击上方 ＋ 添加网址' : '该分组暂无网站'}</div>`;
  } else {
    body.className = mode === 'grid' ? 'bm-grid' : 'bm-list';
    bms.forEach(b => body.appendChild(bookmarkEl(b, mode, src)));
  }
  body.dataset.body = g.id;
  body.dataset.src = src;
  section.appendChild(body);
  return section;
}

function bookmarkEl(b, mode, src) {
  const editable = src === 'shared' ? isAdmin() : !!currentUser;
  const el = document.createElement('div');
  el.className = mode === 'grid' ? 'bm-card' : 'bm-row';
  el.draggable = editable;
  el.dataset.bmid = b.id;
  el.dataset.src = src;
  const desc = b.description || bookmarkUrl(b);
  el.innerHTML = `
    ${iconHtml(b)}
    <span class="bm-name">${esc(b.name)}</span>
    ${mode === 'list' ? `<span class="bm-desc">${esc(desc)}</span>` : ''}`;
  el.title = [b.name, bookmarkUrlTitle(b) || bookmarkUrl(b), '右键查看更多操作'].filter(Boolean).join('\n');
  el.onclick = () => openBookmark(b);
  return el;
}

/** 打开指定地址（不受当前公网/内网模式影响） */
function openBookmarkAt(b, url) {
  if (!url) return;
  // 共享站点不记录个人访问统计，避免所有访客共同改写共享文档
  if (!isSharedBookmark(b.id)) {
    b.visitCount = (b.visitCount || 0) + 1;
    b.lastVisitedAt = Date.now();
    saveData();
  }
  if (data.settings.openInNewTab) window.open(url, '_blank'); else location.href = url;
}

function openBookmark(b) {
  openBookmarkAt(b, bookmarkUrl(b));
}

/** 书签右键菜单：打开指定地址 / 编辑 / 删除 */
function openBookmarkMenu(b, src, x, y) {
  closeAllDropdowns();
  const editable = src === 'shared' ? isAdmin() : !!currentUser;
  const items = [
    { a: 'public', label: '打开公网地址', disabled: !b.publicUrl },
    { a: 'intranet', label: '打开内网地址', disabled: !b.intranetUrl },
  ];
  if (editable) {
    items.push({ sep: true });
    items.push({ a: 'edit', label: '编辑' });
    items.push({ a: 'del', label: '删除', danger: true });
  }

  const menu = document.createElement('div');
  menu.className = 'dropdown context-menu';
  menu.innerHTML = items.map(it => (it.sep
    ? '<div class="dd-sep"></div>'
    : `<div class="dd-item${it.danger ? ' danger' : ''}${it.disabled ? ' disabled' : ''}" data-a="${it.a}">${it.label}</div>`)).join('');
  menu.style.cssText = 'position:fixed;left:-9999px;top:-9999px;';
  document.body.appendChild(menu);
  const rect = menu.getBoundingClientRect();
  menu.style.left = `${Math.max(6, Math.min(x, window.innerWidth - rect.width - 6))}px`;
  menu.style.top = `${Math.max(6, Math.min(y, window.innerHeight - rect.height - 6))}px`;

  if (b.publicUrl) menu.querySelector('[data-a="public"]')?.addEventListener('click', () => { closeAllDropdowns(); openBookmarkAt(b, b.publicUrl); });
  if (b.intranetUrl) menu.querySelector('[data-a="intranet"]')?.addEventListener('click', () => { closeAllDropdowns(); openBookmarkAt(b, b.intranetUrl); });
  menu.querySelector('[data-a="edit"]')?.addEventListener('click', () => { closeAllDropdowns(); bookmarkModal(b, null, src); });
  menu.querySelector('[data-a="del"]')?.addEventListener('click', () => { closeAllDropdowns(); deleteBookmark(b.id); });
  activeDropdowns.push(menu);
}

function deleteBookmark(id) {
  const src = isSharedBookmark(id) ? 'shared' : 'private';
  const doc = src === 'shared' ? shared.doc : data;
  const idx = doc.bookmarks.findIndex(b => b.id === id);
  if (idx < 0) return;
  const [removed] = doc.bookmarks.splice(idx, 1);
  const persist = () => (src === 'shared' ? saveShared() : saveData());
  persist(); renderGroups();
  toast(`已删除「${removed.name}」`, {
    actionText: '撤销',
    onAction: () => { doc.bookmarks.splice(idx, 0, removed); persist(); renderGroups(); },
  });
}

/* ---------- 分组更多菜单 ---------- */
function openGroupMenu(wrapEl, g, src = 'private') {
  const isShared = src === 'shared';
  closeAllDropdowns();
  const menu = document.createElement('div');
  menu.className = 'dropdown';
  menu.style.cssText = 'position:absolute;right:0;top:calc(100% + 4px);';
  menu.innerHTML = `
    <div class="dd-item" data-a="rename">重命名分组</div>
    <div class="dd-item" data-a="addgroup">新建${isShared ? '共享' : ''}分组</div>
    ${isShared || g.id !== 'g_default' ? '<div class="dd-item danger" data-a="del">删除分组</div>' : ''}`;
  menu.querySelector('[data-a="rename"]').onclick = () => { groupModal(g, src); };
  menu.querySelector('[data-a="addgroup"]').onclick = () => { groupModal(null, src); };
  menu.querySelector('[data-a="del"]')?.addEventListener('click', () => deleteGroupFlow(g, src));
  wrapEl.appendChild(menu);
  activeDropdowns.push(menu);
}

function groupModal(g, src = 'private') {
  const isShared = src === 'shared';
  if (isShared ? !isAdmin() : !currentUser) return;
  const doc = isShared ? shared.doc : data;
  const { close } = openModal(`
    <h3>${g ? '重命名' : '新建'}${isShared ? '共享' : ''}分组</h3>
    <div class="form-row"><label>分组名称</label><input type="text" id="gm-name" maxlength="20" value="${g ? esc(g.name) : ''}" placeholder="如：工作、娱乐、内网系统"></div>
    ${isShared ? '<p class="hint-text">共享分组对所有访客可见（含未登录用户）。</p>' : ''}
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
    else {
      doc.groups.push({
        id: uid(isShared ? 'sg' : 'g'), name,
        order: Math.max(-1, ...doc.groups.map(x => x.order)) + 1,
        hidden: false, collapsed: false, isPrivate: false,
      });
    }
    if (isShared) saveShared(); else saveData();
    renderGroups(); close();
    toast(g ? '分组已重命名' : `已创建${isShared ? '共享' : ''}分组「${name}」`);
  };
  $('[data-x="ok"]').onclick = ok;
  input.addEventListener('keydown', e => { if (e.key === 'Enter') ok(); });
}

function deleteGroupFlow(g, src = 'private') {
  const isShared = src === 'shared';
  const doc = isShared ? shared.doc : data;
  const persist = () => (isShared ? saveShared() : saveData());
  const count = groupBookmarks(g.id).length;
  const others = doc.groups.filter(x => x.id !== g.id);
  const fallback = isShared ? others[0] : (others.find(x => x.id === 'g_default') || others[0]);

  if (count === 0 || !fallback) {
    doc.groups = doc.groups.filter(x => x.id !== g.id);
    if (!fallback) doc.bookmarks = doc.bookmarks.filter(b => b.groupId !== g.id);
    persist(); renderGroups();
    toast(`已删除分组「${g.name}」${fallback ? '' : '及组内网址'}`);
    return;
  }
  const { close } = openModal(`
    <h3>删除分组「${esc(g.name)}」</h3>
    <p style="font-size:13px;color:var(--text-dim);margin-bottom:14px">该分组下有 ${count} 个网址，请选择处理方式：</p>
    <label class="radio-line"><input type="radio" name="dg" value="move" checked> 网址移入「${esc(fallback.name)}」</label>
    <label class="radio-line"><input type="radio" name="dg" value="cascade"> 同时删除组内全部网址</label>
    <div class="form-actions">
      <button class="btn ghost" data-x="cancel">取消</button>
      <button class="btn danger" data-x="ok">删除分组</button>
    </div>`);
  $('[data-x="cancel"]').onclick = close;
  $('[data-x="ok"]').onclick = () => {
    const mode = $('input[name="dg"]:checked').value;
    if (mode === 'move') doc.bookmarks.forEach(b => { if (b.groupId === g.id) b.groupId = fallback.id; });
    else doc.bookmarks = doc.bookmarks.filter(b => b.groupId !== g.id);
    doc.groups = doc.groups.filter(x => x.id !== g.id);
    persist(); renderGroups(); close(); toast(`已删除分组「${g.name}」`);
  };
}

/* ---------- 添加 / 编辑网址弹窗 ---------- */
function bookmarkModal(b, presetGroupId, presetSrc) {
  const isEdit = !!b;
  const src = presetSrc || (isEdit ? (isSharedBookmark(b.id) ? 'shared' : 'private') : (isSharedGroupId(presetGroupId) ? 'shared' : 'private'));
  if (src === 'shared' ? !isAdmin() : !currentUser) return;
  const isShared = src === 'shared';
  const doc = isShared ? shared.doc : data;
  const persist = () => (isShared ? saveShared() : saveData());
  const groups = bookmarkGroupOptions(src);
  if (!groups.length) {
    toast(isShared ? '请先在设置中新建共享分组' : '请先新建分组');
    return;
  }
  const groupId = isEdit ? b.groupId : (presetGroupId || groups[0].id);
  const { close } = openModal(`
    <h3 id="bm-title">${isEdit ? '编辑' : '添加'}${isShared ? '共享' : ''}网址</h3>
    <div class="form-row"><label>名称 *</label><input type="text" id="bm-name" maxlength="30" value="${isEdit ? esc(b.name) : ''}" placeholder="如：GitHub"></div>
    <div class="form-row"><label>公网地址</label><input type="text" id="bm-url" value="${isEdit ? esc(b.publicUrl || '') : ''}" placeholder="如：https://github.com"></div>
    <div class="form-row"><label>内网地址</label><input type="text" id="bm-intranet-url" value="${isEdit ? esc(b.intranetUrl || '') : ''}" placeholder="如：http://192.168.1.1:8080 或 http://nas.local"></div>
    <p class="hint-text" style="margin:-4px 0 13px">公网 / 内网地址至少填写一个。两者都填时按顶部「公网 / 内网」模式打开，只填一个时始终打开该地址。</p>
    <div class="form-row"><label>所属分组</label>
      <select id="bm-group">${groups.map(g => `<option value="${g.id}" ${groupId === g.id ? 'selected' : ''}>${g.src === 'shared' ? '共享 · ' : ''}${esc(g.name)}</option>`).join('')}</select>
    </div>
    ${isAdmin() ? '<p class="hint-text" style="margin:-4px 0 13px">管理员可选择共享或私有分组；跨来源保存时网址会移动到对应分组。</p>' : ''}
    <div class="form-row"><label>描述 / 备注（列表模式下展示）</label><input type="text" id="bm-desc" maxlength="60" value="${isEdit ? esc(b.description || '') : ''}"></div>
    <div class="form-row"><label>图标（留空自动抓取网站 favicon）</label>
      <div class="icon-pick">
        <span id="bm-icon-preview" class="icon-pick-preview"></span>
        <div class="icon-pick-body">
          <input type="text" id="bm-icon-url" placeholder="自定义图标 URL，或点击下方上传图片" value="${isEdit ? esc(b.icon || '') : ''}">
          <div class="icon-pick-btns">
            <button class="btn ghost mini" id="bm-icon-upload" type="button">上传图片</button>
            <button class="btn ghost mini" id="bm-icon-gallery" type="button">从图库选择</button>
            <button class="btn ghost mini" id="bm-icon-auto" type="button">使用自动图标</button>
          </div>
        </div>
      </div>
    </div>
    <input type="file" id="bm-icon-file" accept="image/png,image/jpeg,image/webp,image/gif" class="hidden">
    ${isShared ? '<p id="bm-shared-hint" class="hint-text">共享网址对所有访客可见，未登录也可使用。</p>' : '<p id="bm-shared-hint" class="hint-text hidden">共享网址对所有访客可见，未登录也可使用。</p>'}
    <div class="form-actions">
      <button class="btn ghost" data-x="cancel">取消</button>
      <button class="btn" data-x="ok">${isEdit ? '保存' : '添加'}</button>
    </div>`);
  $('#bm-name').focus();
  $('[data-x="cancel"]').onclick = close;
  $('#bm-group').addEventListener('change', () => {
    const toShared = isSharedGroupId($('#bm-group').value);
    $('#bm-title').textContent = `${isEdit ? '编辑' : '添加'}${toShared ? '共享' : ''}网址`;
    $('#bm-shared-hint')?.classList.toggle('hidden', !toShared);
  });

  const formPrimaryUrl = () => {
    const pub = normalizeUrl($('#bm-url').value);
    const lan = normalizeUrl($('#bm-intranet-url').value);
    return netMode() === 'intranet' ? (lan || pub) : (pub || lan);
  };

  // 只对看起来完整的地址抓取预览图标，避免输入过程中产生大量无效请求
  const previewUrl = () => {
    const pubRaw = $('#bm-url').value.trim();
    const lanRaw = $('#bm-intranet-url').value.trim();
    const raw = netMode() === 'intranet' ? (lanRaw || pubRaw) : (pubRaw || lanRaw);
    const url = formPrimaryUrl();
    if (!url) return '';
    try {
      const host = new URL(url).hostname;
      const explicitScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw);
      if (explicitScheme || host.includes('.') || host === 'localhost' || host.startsWith('[')) return url;
    } catch { /* 忽略 */ }
    return '';
  };

  const updatePreview = () => {
    const name = $('#bm-name').value.trim() || '?';
    const url = previewUrl();
    const icon = $('#bm-icon-url').value.trim();
    $('#bm-icon-preview').innerHTML = letterIconHtml(name, url, false, isEdit ? (b.iconVer || '') : '', icon);
  };
  const previewSoon = debounce(updatePreview, 400);
  $('#bm-name').addEventListener('input', updatePreview);
  $('#bm-url').addEventListener('input', previewSoon);
  $('#bm-intranet-url').addEventListener('input', previewSoon);
  $('#bm-icon-url').addEventListener('input', updatePreview);
  updatePreview();

  // 上传自定义图标（共享网址的图标存入公开目录）
  $('#bm-icon-upload').addEventListener('click', () => $('#bm-icon-file').click());
  $('#bm-icon-file').addEventListener('change', e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) { toast('图片超过 8MB，请压缩后再试'); return; }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const r = await api('/api/upload', {
          method: 'POST',
          body: { kind: 'icon', filename: file.name, dataBase64: reader.result, shared: isSharedGroupId($('#bm-group').value) },
        });
        $('#bm-icon-url').value = r.path;
        updatePreview();
        toast('图标已上传，保存后生效');
      } catch (err) { toast('上传失败：' + err.message); }
    };
    reader.readAsDataURL(file);
  });

  // 从图库选择已上传的图片作为图标
  $('#bm-icon-gallery').addEventListener('click', () => {
    const isSharedGroup = isSharedGroupId($('#bm-group').value);
    openIconPicker(isSharedGroup, path => {
      $('#bm-icon-url').value = path;
      updatePreview();
      toast('已选择图标，保存后生效');
    });
  });

  // 清空自定义图标并强制刷新服务端 favicon 缓存
  $('#bm-icon-auto').addEventListener('click', async () => {
    $('#bm-icon-url').value = '';
    const urls = [normalizeUrl($('#bm-url').value), normalizeUrl($('#bm-intranet-url').value)].filter(Boolean);
    if (!urls.length) { updatePreview(); return; }
    const btn = $('#bm-icon-auto');
    btn.disabled = true;
    btn.textContent = '抓取中…';
    try {
      await api(faviconFor(urls) + '&refresh=1');
      if (isEdit) b.iconVer = Date.now();
      toast('已切换为自动图标，保存后生效');
    } catch {
      toast('仍未抓取到图标，将使用字母图标');
    } finally {
      btn.disabled = false;
      btn.textContent = '使用自动图标';
      updatePreview();
    }
  });

  const ok = () => {
    const name = $('#bm-name').value.trim();
    const publicUrl = normalizeUrl($('#bm-url').value);
    const intranetUrl = normalizeUrl($('#bm-intranet-url').value);
    const group = $('#bm-group').value;
    const description = $('#bm-desc').value.trim();
    const icon = $('#bm-icon-url').value.trim();
    if (!name) { $('#bm-name').focus(); return; }
    if ($('#bm-url').value.trim() && !publicUrl) { toast('公网地址格式不正确'); $('#bm-url').focus(); return; }
    if ($('#bm-intranet-url').value.trim() && !intranetUrl) { toast('内网地址格式不正确'); $('#bm-intranet-url').focus(); return; }
    if (!publicUrl && !intranetUrl) {
      toast('请至少填写公网地址或内网地址');
      $('#bm-url').focus();
      return;
    }
    const targetSrc = isSharedGroupId(group) ? 'shared' : 'private';
    if (targetSrc === 'shared' && !isAdmin()) return;
    const targetDoc = targetSrc === 'shared' ? shared.doc : data;
    if (!targetDoc.groups.some(g => g.id === group)) return;
    const persistTarget = () => (targetSrc === 'shared' ? saveShared() : saveData());
    const dup = !isEdit && [publicUrl, intranetUrl].find(u =>
      u && targetDoc.bookmarks.some(x => u === x.publicUrl || u === x.intranetUrl));
    if (dup) {
      confirmModal('地址已存在', `「${esc(dup)}」已在收藏中，确定要重复添加吗？`, '仍然添加', () => doAdd(), false);
      return;
    }
    doAdd();
    function doAdd() {
      if (isEdit) {
        Object.assign(b, { name, publicUrl, intranetUrl, groupId: group, description, icon, updatedAt: Date.now() });
        if (targetSrc !== src) {
          // 跨共享/私有来源：从原文档移入目标文档，并排到目标分组末尾
          doc.bookmarks = doc.bookmarks.filter(x => x.id !== b.id);
          b.order = Math.max(-1, ...targetDoc.bookmarks.filter(x => x.groupId === group).map(x => x.order)) + 1;
          targetDoc.bookmarks.push(b);
          persist();
        }
        persistTarget();
      } else {
        targetDoc.bookmarks.push({
          id: uid(targetSrc === 'shared' ? 'sb' : 'b'), groupId: group, name, publicUrl, intranetUrl, icon, description,
          order: Math.max(-1, ...targetDoc.bookmarks.filter(x => x.groupId === group).map(x => x.order)) + 1,
          visitCount: 0, createdAt: Date.now(), updatedAt: Date.now(),
        });
        persistTarget();
      }
      renderGroups(); close();
      toast(isEdit ? '已保存修改' : `已添加「${name}」`);
    }
  };
  $('[data-x="ok"]').onclick = ok;
  $('#bm-url').addEventListener('keydown', e => { if (e.key === 'Enter') ok(); });
  $('#bm-intranet-url').addEventListener('keydown', e => { if (e.key === 'Enter') ok(); });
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
  let engine = currentEngine(), keyword = q;
  const m = q.match(/^(\w+)\s+(.+)$/);
  if (m && ENGINE_ALIASES[m[1].toLowerCase()]) {
    const e2 = data.engines.find(e => e.id === ENGINE_ALIASES[m[1].toLowerCase()] && e.enabled);
    if (e2) { engine = e2; keyword = m[2]; }
  }
  const url = engine.urlTemplate.replace('%s', encodeURIComponent(keyword));
  closeAllDropdowns();
  $('#search-input').value = '';
  if (data.settings.openInNewTab) window.open(url, '_blank'); else location.href = url;
}

function renderSearchDropdown() {
  const q = $('#search-input').value.trim();
  const dd = $('#search-dropdown');
  searchSel = -1;
  if (!q) { dd.classList.add('hidden'); return; }
  const ql = q.toLowerCase();
  const matched = allBookmarks()
    .filter(b => [b.name, b.publicUrl, b.intranetUrl, b.description]
      .some(v => (v || '').toLowerCase().includes(ql)))
    .slice(0, 6);
  let html = matched.map((b, i) => `
    <div class="dd-item" data-type="bm" data-i="${i}">
      ${iconHtml(b, true)}<span>${esc(b.name)}</span><span class="bm-url">${esc(bookmarkUrl(b))}</span>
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
    .join('') + (currentUser ? `<div class="dd-item" data-manage="1"><span style="color:var(--text-dim)">管理搜索引擎…</span></div>` : '');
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
window.addEventListener('scroll', () => {
  if (activeDropdowns.some(el => el.classList.contains('context-menu'))) closeAllDropdowns();
}, true);

/* ================= 拖拽排序（F4） ================= */
let dragCtx = null;

function initDnd() {
  const box = $('#groups-container');

  box.addEventListener('contextmenu', e => {
    const bmEl = e.target.closest('[data-bmid]');
    if (!bmEl) return;
    e.preventDefault();
    const src = bmEl.dataset.src || 'private';
    const doc = src === 'shared' ? shared?.doc : data;
    const b = doc?.bookmarks.find(x => x.id === bmEl.dataset.bmid);
    if (b) openBookmarkMenu(b, src, e.clientX, e.clientY);
  });

  box.addEventListener('dragstart', e => {
    const bmEl = e.target.closest('[data-bmid]');
    const handle = e.target.closest('.drag-handle');
    if (bmEl) {
      const src = bmEl.dataset.src || 'private';
      if (src === 'shared' ? !isAdmin() : !currentUser) return;
      dragCtx = { type: 'bookmark', id: bmEl.dataset.bmid, src };
      bmEl.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', '');
    } else if (handle) {
      const section = handle.closest('.group-section');
      const src = section?.dataset.src || 'private';
      if (!section || (src === 'shared' ? !isAdmin() : !currentUser)) return;
      dragCtx = { type: 'group', id: section.dataset.groupId, src };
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
      if (over && over.dataset.bmid !== dragCtx.id && (over.dataset.src || 'private') === dragCtx.src) {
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
    const doc = dragCtx.src === 'shared' ? shared.doc : data;
    let moved = false;
    if (dragCtx.type === 'bookmark') {
      const bm = doc.bookmarks.find(b => b.id === dragCtx.id);
      if (!bm) return;
      const over = e.target.closest('[data-bmid]');
      const body = e.target.closest('[data-body]');
      if (over && over.dataset.bmid !== bm.id && (over.dataset.src || 'private') === dragCtx.src) {
        const target = doc.bookmarks.find(b => b.id === over.dataset.bmid);
        bm.groupId = target.groupId;
        reorderAfterMove(bm, target, over.dataset.dropPos === 'after');
        moved = true;
      } else if (body && (body.dataset.src || 'private') === dragCtx.src) {
        bm.groupId = body.dataset.body;
        reorderAfterMove(bm, null, true);
        moved = true;
      }
      if (moved) bm.updatedAt = Date.now();
    } else if (dragCtx.type === 'group') {
      const section = e.target.closest('.group-section');
      if (!section || section.dataset.groupId === dragCtx.id) return;
      const list = allGroups();
      const movedGroup = list.find(x => x.g.id === dragCtx.id);
      const target = list.find(x => x.g.id === section.dataset.groupId);
      if (!movedGroup || !target) return;
      list.splice(list.indexOf(movedGroup), 1);
      list.splice(list.indexOf(target) + (section.dataset.dropPos === 'after' ? 1 : 0), 0, movedGroup);
      data.groupOrder = list.map(x => x.g.id);
      if (dragCtx.src === 'shared') {
        // 共享分组自身的顺序仍写回共享文档，供其他未自定义顺序的用户使用
        list.filter(x => x.src === 'shared').forEach((x, i) => { x.g.order = i; });
        saveShared();
      }
      moved = true;
    }
    if (!moved) return;
    saveData();
    renderGroups();
  });
}

function reorderAfterMove(bm, target, after) {
  const siblings = groupBookmarks(bm.groupId).filter(x => x.id !== bm.id);
  let idx = target ? siblings.indexOf(target) + (after ? 1 : 0) : siblings.length;
  siblings.splice(idx, 0, bm);
  siblings.forEach((x, i) => x.order = i);
}

/* ================= 服务监控（Uptime Kuma） ================= */
let mainView = 'nav'; // nav = 书签导航；kuma = 服务监控
const kumaState = { enabled: false, loaded: false, loading: false, error: '', data: null, fetchedAt: 0 };
let kumaConfig = { enabled: false, url: '', interval: 60, pages: [] };
const KUMA_BEAT_SLOTS = 20; // 与服务端 beats 上限一致，不足补空槽，历史条数一眼可见

function kumaMonitors() {
  return (kumaState.data?.pages || []).flatMap(p => (p.groups || []).flatMap(g => g.monitors || []));
}

/** Kuma 心跳状态码 → 样式类与中文文案 */
function kumaStatusInfo(status) {
  switch (status) {
    case 1: return { cls: 'up', label: '正常' };
    case 0: return { cls: 'down', label: '宕机' };
    case 2: return { cls: 'pending', label: '待定' };
    case 3: return { cls: 'maint', label: '维护中' };
    default: return { cls: 'unknown', label: '未知' };
  }
}

/** 拉取监控数据：未启用静默隐藏页签；失败且无旧数据时显示错误与重试 */
async function loadKuma(force = false) {
  if (!currentUser || kumaState.loading) return;
  const interval = (kumaState.data?.interval || 60) * 1000;
  const stale = !kumaState.data || Date.now() - kumaState.fetchedAt >= interval;
  if (!force && kumaState.loaded && !stale) return;
  kumaState.loading = true;
  try {
    const d = await api('/api/kuma' + (force ? '?refresh=1' : ''));
    kumaState.data = d;
    kumaState.enabled = true;
    kumaState.loaded = true;
    kumaState.error = '';
    kumaState.fetchedAt = Date.now();
  } catch (e) {
    if (e.status === 400 || e.status === 401) {
      kumaState.enabled = false;
      kumaState.loaded = false;
      kumaState.error = '';
      if (mainView === 'kuma') setMainView('nav');
    } else {
      kumaState.enabled = true;
      kumaState.error = e.message;
    }
  } finally {
    kumaState.loading = false;
    renderHeader();
    if (mainView === 'kuma') renderKuma();
  }
}

function setMainView(v) {
  if (v !== 'nav' && v !== 'kuma') return;
  mainView = v;
  const kuma = v === 'kuma';
  $('#groups-container').classList.toggle('hidden', kuma);
  $('#kuma-container').classList.toggle('hidden', !kuma);
  renderHeader();
  if (kuma) { renderKuma(); loadKuma(); }
}

function renderKuma() {
  const box = $('#kuma-container');
  if (!currentUser || !kumaState.enabled) { box.innerHTML = ''; return; }
  if (!kumaState.data) {
    box.innerHTML = `<div class="guest-empty">
      <p>${kumaState.error ? '加载失败：' + esc(kumaState.error) : '正在获取监控数据…'}</p>
      ${kumaState.error ? '<button class="btn" id="kuma-retry">重试</button>' : ''}
    </div>`;
    $('#kuma-retry')?.addEventListener('click', () => loadKuma(true));
    return;
  }
  const d = kumaState.data;
  const pages = Array.isArray(d.pages) ? d.pages : [];
  const monitors = kumaMonitors();
  const up = monitors.filter(m => m.status === 1).length;
  const down = monitors.filter(m => m.status === 0).length;
  const other = monitors.length - up - down;
  const failedPages = pages.filter(p => p.error).length;
  const updated = new Date(d.updatedAt).toLocaleTimeString('zh-CN', { hour12: false });
  box.innerHTML = `
    <div class="kuma-toolbar">
      <div class="kuma-summary">
        <span class="kuma-pill up">正常 ${up}</span>
        <span class="kuma-pill down">宕机 ${down}</span>
        ${other ? `<span class="kuma-pill other">其他 ${other}</span>` : ''}
        ${failedPages ? `<span class="kuma-pill other">状态页异常 ${failedPages}</span>` : ''}
        <span class="kuma-meta">共 ${pages.length} 个状态页 · ${monitors.length} 项 · 更新于 ${esc(updated)}${kumaState.loading ? ' · 刷新中…' : ''}${kumaState.error ? ' · 刷新失败：' + esc(kumaState.error) : ''}</span>
      </div>
      <div class="kuma-actions">
        <button class="icon-btn" id="kuma-refresh" title="立即刷新">${I.refresh}</button>
      </div>
    </div>
    <div id="kuma-page-list"></div>`;
  const wrap = $('#kuma-page-list');
  if (!pages.length) {
    wrap.innerHTML = '<div class="guest-empty"><p>还没有配置状态页，请在 设置 → 服务监控 中添加状态页 Slug</p></div>';
  } else {
    pages.forEach(p => wrap.appendChild(kumaPageEl(p)));
  }
  $('#kuma-refresh').onclick = () => loadKuma(true);
}

function kumaPageEl(page) {
  const section = document.createElement('section');
  section.className = 'kuma-page';
  const head = document.createElement('div');
  head.className = 'kuma-page-head';
  head.innerHTML = `<h2 class="kuma-title">${esc(page.title || page.slug)}</h2>
    ${page.statusUrl ? `<a class="kuma-link" href="${esc(page.statusUrl)}" target="_blank" rel="noopener">打开状态页</a>` : ''}`;
  section.appendChild(head);
  if (page.error) {
    const err = document.createElement('div');
    err.className = 'kuma-incident danger';
    err.innerHTML = `<b>状态页 ${esc(page.slug)} 加载失败</b><p>${esc(page.error)}</p>`;
    section.appendChild(err);
    return section;
  }
  (page.incidents || []).forEach(incident => {
    const node = document.createElement('div');
    node.className = `kuma-incident ${esc(incident.style || 'danger')}`;
    node.innerHTML = `<b>${esc(incident.title)}</b>${incident.content ? `<p>${esc(incident.content)}</p>` : ''}`;
    section.appendChild(node);
  });
  const groups = Array.isArray(page.groups) ? page.groups : [];
  if (!groups.length) {
    const empty = document.createElement('div');
    empty.className = 'guest-empty';
    empty.innerHTML = '<p>该状态页暂无公开分组或监控项</p>';
    section.appendChild(empty);
  } else {
    groups.forEach(g => section.appendChild(kumaGroupEl(g)));
  }
  return section;
}

function kumaGroupEl(g) {
  const section = document.createElement('section');
  section.className = 'group-section';
  const header = document.createElement('div');
  header.className = 'group-header';
  header.innerHTML = `<span class="group-name">${esc(g.name)}</span><span class="group-count">${g.monitors.length}</span>`;
  const body = document.createElement('div');
  body.className = 'kuma-grid';
  if (!g.monitors.length) {
    body.innerHTML = '<div class="bm-body-empty">该分组暂无监控项</div>';
  } else {
    g.monitors.forEach(m => body.appendChild(kumaCardEl(m)));
  }
  section.appendChild(header);
  section.appendChild(body);
  return section;
}

function kumaCardEl(m) {
  const st = kumaStatusInfo(m.status);
  const ping = m.ping == null ? '—' : `${m.ping} ms`;
  const uptime = m.uptime == null ? '—' : `${m.uptime.toFixed(2)}%`;
  const el = document.createElement('div');
  el.className = `bm-card kuma-card st-${st.cls}` + (m.url ? '' : ' nolink');
  el.innerHTML = `
    ${letterIconHtml(m.name, m.url || null, false, '', m.icon || '')}
    <span class="bm-name">${esc(m.name)}</span>
    <span class="kuma-stats"><span class="kuma-dot"></span><span class="kuma-label">${esc(st.label)}</span><span class="kuma-num">${esc(ping)}</span><span class="kuma-num">${esc(uptime)}</span></span>
    <span class="kuma-beats">${'<span class="kuma-beat empty"></span>'.repeat(Math.max(0, KUMA_BEAT_SLOTS - m.beats.length))}${m.beats.map(b => {
      const s = kumaStatusInfo(b.status);
      return `<span class="kuma-beat ${s.cls}" title="${esc(b.time)}${b.ping == null ? '' : ' · ' + b.ping + ' ms'}"></span>`;
    }).join('')}</span>
    ${isAdmin() ? `<button type="button" class="kuma-icon-btn" title="设置图标">${I.edit}</button>` : ''}`;
  el.title = [m.name, m.url, `状态：${st.label}`, `响应：${ping} · 24h 可用率 ${uptime}`].filter(Boolean).join('\n');
  if (m.url) el.onclick = () => { if (data.settings.openInNewTab) window.open(m.url, '_blank'); else location.href = m.url; };
  el.querySelector('.kuma-icon-btn')?.addEventListener('click', ev => {
    ev.stopPropagation();
    openMonitorIconModal(m);
  });
  return el;
}

function applyMonitorIcon(monitorId, icon) {
  let found = false;
  (kumaState.data?.pages || []).forEach(page => (page.groups || []).forEach(g => (g.monitors || []).forEach(m => {
    if (String(m.id) === String(monitorId)) { m.icon = icon; found = true; }
  })));
  if (found && mainView === 'kuma') renderKuma();
}

function openMonitorIconModal(m) {
  if (!isAdmin()) return;
  const { overlay, close } = openModal(`
    <h3>监控项图标</h3>
    <p class="hint-text" style="margin-bottom:12px">${esc(m.name)}</p>
    <div class="form-row"><label>图片链接（http/https，或从共享图库选择）</label>
      <input type="text" id="mi-icon" placeholder="https://example.com/logo.png" value="${esc(m.icon || '')}">
    </div>
    <div class="icon-pick" style="margin-bottom:4px">
      <span id="mi-preview" class="icon-pick-preview"></span>
      <div class="icon-pick-body">
        <div class="icon-pick-btns">
          <button class="btn ghost mini" id="mi-upload" type="button">上传图片</button>
          <button class="btn ghost mini" id="mi-gallery" type="button">从图库选择</button>
          <button class="btn ghost mini" id="mi-default" type="button">使用默认图标</button>
        </div>
        <p class="hint-text">建议使用共享图库或 http(s) 图片链接，确保其他登录用户也能看到。</p>
      </div>
    </div>
    <input type="file" id="mi-file" accept="image/png,image/jpeg,image/webp,image/gif" class="hidden">
    <div class="form-actions">
      <button class="btn ghost" data-x="cancel">取消</button>
      <button class="btn" data-x="ok">保存</button>
    </div>`);
  const input = overlay.querySelector('#mi-icon');
  const preview = overlay.querySelector('#mi-preview');
  const fileInput = overlay.querySelector('#mi-file');
  const updatePreview = () => {
    preview.innerHTML = letterIconHtml(m.name, m.url || null, false, '', input.value.trim());
  };
  input.addEventListener('input', debounce(updatePreview, 200));
  updatePreview();
  overlay.querySelector('#mi-upload').onclick = () => fileInput.click();
  fileInput.addEventListener('change', e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) { toast('图片超过 8MB，请压缩后再试'); return; }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const r = await api('/api/upload', {
          method: 'POST',
          body: { kind: 'icon', filename: file.name, dataBase64: reader.result, shared: true },
        });
        input.value = r.path;
        updatePreview();
        toast('图标已上传，保存后生效');
      } catch (err) { toast('上传失败：' + err.message); }
    };
    reader.readAsDataURL(file);
  });
  overlay.querySelector('#mi-gallery').onclick = () => openIconPicker(true, path => {
    input.value = path;
    updatePreview();
  }, { onlyShared: true });
  overlay.querySelector('#mi-default').onclick = () => { input.value = ''; updatePreview(); };
  overlay.querySelector('[data-x="cancel"]').onclick = close;
  overlay.querySelector('[data-x="ok"]').onclick = async () => {
    const icon = input.value.trim();
    if (icon && !/^(https?:\/\/|\/uploads\/shared\/)/i.test(icon)) {
      toast('图标需为 http(s) 图片链接或共享图库图片');
      return;
    }
    try {
      const r = await api('/api/admin/kuma/icons', { method: 'PUT', body: { monitorId: String(m.id), icon } });
      applyMonitorIcon(m.id, r.icon || '');
      close();
      toast(icon ? '监控项图标已保存' : '已恢复默认图标');
    } catch (e) { toast('保存失败：' + e.message); }
  };
}

/* ================= 设置（弹窗） ================= */
let settingsTab = 'appearance';
function openSettings(anchor) {
  const tabs = ['appearance', 'engines', 'data', 'kuma', 'users', 'shared', 'storage', 'account'];
  settingsTab = tabs.includes(anchor) ? anchor : 'appearance';
  renderDrawer();
  $('#drawer-overlay').classList.remove('hidden');
  $('#settings-drawer').classList.remove('hidden');
}
function closeSettings() {
  $('#drawer-overlay').classList.add('hidden');
  $('#settings-drawer').classList.add('hidden');
}

function switchSettingsTab(tab) {
  if (!tab) return;
  settingsTab = tab;
  $$('#settings-drawer .settings-nav button').forEach(btn => btn.classList.toggle('active', btn.dataset.tab === tab));
  $$('#settings-drawer .drawer-body > section').forEach(sec => sec.classList.toggle('hidden', sec.dataset.tab !== tab));
  const body = $('#settings-drawer .drawer-body');
  if (body) body.scrollTop = 0;
  if (tab === 'users' && isAdmin()) refreshAdminUsers();
}

/* ---------- 图库 ---------- */
let galleryScope = 'private';
let galleryLoadToken = 0;

const activeGalleryScope = () => (isAdmin() && galleryScope === 'shared' ? 'shared' : 'private');

function formatBytes(n) {
  if (!n) return '0 B';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function formatDate(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

async function loadGallery(scope = activeGalleryScope()) {
  const grid = $('#gallery-grid');
  if (!grid) return;
  galleryScope = activeGalleryScope() === 'shared' || scope === 'shared' ? 'shared' : 'private';
  const token = ++galleryLoadToken;
  grid.innerHTML = '<p class="hint-text">加载中…</p>';
  const hint = $('#gallery-hint');
  if (hint) hint.textContent = '';
  try {
    const r = await api('/api/images' + (galleryScope === 'shared' ? '?scope=shared' : ''));
    if (token !== galleryLoadToken || !$('#gallery-grid')) return;
    if (r.warning && hint) hint.textContent = 'RustFS 读取失败：' + r.warning;
    renderGallery(r.images || []);
  } catch (e) {
    if (token !== galleryLoadToken) return;
    grid.innerHTML = `<p class="hint-text">加载失败：${esc(e.message)}</p>`;
  }
}

function renderGallery(images) {
  const grid = $('#gallery-grid');
  if (!images.length) {
    grid.innerHTML = '<p class="hint-text">还没有上传图片，点击上方按钮上传</p>';
    return;
  }
  grid.innerHTML = images.map(img => `
    <div class="gallery-item">
      <img src="${esc(img.path)}" alt="${esc(img.name)}" loading="lazy" data-view="${esc(img.path)}">
      <button class="gallery-del" type="button" data-del="${esc(img.path)}" title="删除图片">删除</button>
      <span class="gallery-meta"><span>${formatBytes(img.size)}</span><span>${formatDate(img.updatedAt)}</span></span>
    </div>`).join('');
  $$('.gallery-item img', grid).forEach(el => { el.onclick = () => previewImage(el.dataset.view); });
  $$('.gallery-del', grid).forEach(btn => { btn.onclick = () => deleteGalleryImage(btn.dataset.del); });
}

function previewImage(path) {
  const { close } = openModal(`
    <h3>查看图片</h3>
    <div class="gallery-preview"><img src="${esc(path)}" alt=""></div>
    <div class="form-actions"><button class="btn" data-x="ok">关闭</button></div>`);
  $('.modal [data-x="ok"]').onclick = close;
}

function imageUsageCount(scope, imgPath) {
  const doc = scope === 'shared' ? shared?.doc : data;
  if (!doc) return 0;
  let count = (doc.bookmarks || []).filter(b => b.icon === imgPath).length;
  if (scope === 'shared') {
    count += kumaMonitors().filter(m => m.icon === imgPath).length;
  } else {
    if (data.settings.background.type === 'image' && data.settings.background.value === imgPath) count++;
    if (data.settings.avatar === imgPath) count++;
  }
  return count;
}

function clearImageReferences(scope, imgPath) {
  const doc = scope === 'shared' ? shared.doc : data;
  let changed = false;
  (doc.bookmarks || []).forEach(b => { if (b.icon === imgPath) { b.icon = ''; changed = true; } });
  if (scope !== 'shared') {
    if (data.settings.background.type === 'image' && data.settings.background.value === imgPath) {
      data.settings.background.type = 'default';
      data.settings.background.value = '';
      changed = true;
      applyBackground();
      renderBgConfig();
    }
    if (data.settings.avatar === imgPath) {
      data.settings.avatar = '';
      changed = true;
      renderHeader();
    }
  }
  if (!changed) return;
  if (scope === 'shared') saveShared(); else saveData();
  renderGroups();
}

function deleteGalleryImage(imgPath) {
  const scope = activeGalleryScope();
  const used = imageUsageCount(scope, imgPath);
  const body = used
    ? `该图片正被 <b>${used}</b> 处使用，删除后将回退为自动图标 / 默认背景 / 移除头像，并清除引用它的监控项图标。确定删除吗？`
    : '删除后无法恢复，确定删除该图片吗？';
  confirmModal('删除图片', body, '删除', async () => {
    try {
      await api('/api/images', { method: 'DELETE', body: { path: imgPath } });
      clearImageReferences(scope, imgPath);
      if (scope === 'shared' && kumaState.enabled) loadKuma(true);
      toast('图片已删除');
      loadGallery(scope);
    } catch (e) {
      toast('删除失败：' + e.message);
    }
  });
}

/** 从已上传图片中选择图标（图库选择器）；onlyShared 用于监控项图标，只允许共享图片 */
function openIconPicker(presetShared, onPick, { onlyShared = false } = {}) {
  const admin = isAdmin();
  const lockShared = onlyShared && admin;
  let scope = (lockShared || (admin && presetShared)) ? 'shared' : 'private';
  const { overlay, close } = openModal(`
    <h3>从图库选择图标</h3>
    ${admin && !lockShared ? `<div class="seg gallery-scope" style="margin-bottom:10px">
      <button type="button" data-scope="private" class="${scope === 'private' ? 'active' : ''}">我的图片</button>
      <button type="button" data-scope="shared" class="${scope === 'shared' ? 'active' : ''}">共享图片</button>
    </div>` : ''}
    ${lockShared ? '<p class="hint-text" style="margin-bottom:10px">监控项图标使用共享图片，所有登录用户可见。</p>' : presetShared ? '<p class="hint-text" style="margin-bottom:10px">共享网址建议选择「共享图片」，未登录访客才能看到图标。</p>' : ''}
    <div id="ip-grid" class="icon-picker-grid"><p class="hint-text">加载中…</p></div>
    <div class="form-actions"><button class="btn ghost" data-x="cancel">取消</button></div>`);
  const grid = overlay.querySelector('#ip-grid');
  const scopeBtns = overlay.querySelectorAll('.gallery-scope button');

  const load = async () => {
    grid.innerHTML = '<p class="hint-text">加载中…</p>';
    try {
      const r = await api('/api/images' + (scope === 'shared' ? '?scope=shared' : ''));
      const images = r.images || [];
      if (!images.length) {
        grid.innerHTML = '<p class="hint-text">还没有上传图片：请先上传图片，或返回填写图片链接。</p>';
        return;
      }
      grid.innerHTML = images.map(img => `
        <div class="gallery-item pick" data-path="${esc(img.path)}">
          <img src="${esc(img.path)}" alt="${esc(img.name)}" loading="lazy">
          <span class="gallery-meta"><span>${esc(img.name)}</span></span>
        </div>`).join('');
      grid.querySelectorAll('.gallery-item.pick').forEach(el => {
        el.onclick = () => { onPick(el.dataset.path); close(); };
      });
    } catch (e) {
      grid.innerHTML = `<p class="hint-text">加载失败：${esc(e.message)}</p>`;
    }
  };

  scopeBtns.forEach(btn => btn.addEventListener('click', () => {
    scope = btn.dataset.scope === 'shared' ? 'shared' : 'private';
    scopeBtns.forEach(b => b.classList.toggle('active', b === btn));
    load();
  }));
  overlay.querySelector('[data-x="cancel"]').onclick = close;
  load();
}

function openGallery() {
  if (!currentUser || $('#gallery-modal-root')) return;
  const { overlay, close } = openModal(`
    <div id="gallery-modal-root">
      <h3>图库</h3>
      <p class="hint-text" style="margin-bottom:10px">管理上传过的图片：点击缩略图查看，可直接用于背景、网址图标或监控项图标。</p>
      <div class="gallery-toolbar">
        ${isAdmin() ? `<div class="seg" id="gallery-scope">
          <button type="button" data-scope="private" class="${galleryScope === 'shared' ? '' : 'active'}">我的图片</button>
          <button type="button" data-scope="shared" class="${galleryScope === 'shared' ? 'active' : ''}">共享图片</button>
        </div>` : '<span class="hint-text">我的图片</span>'}
        <button class="btn ghost mini" id="gallery-upload" type="button">上传图片</button>
      </div>
      <input type="file" id="gallery-file" accept="image/png,image/jpeg,image/webp,image/gif" class="hidden">
      <div id="gallery-hint" class="hint-text"></div>
      <div id="gallery-grid" class="gallery-grid"><p class="hint-text">加载中…</p></div>
      <div class="form-actions"><button class="btn ghost" data-x="close">关闭</button></div>
    </div>`);
  overlay.querySelector('.modal').classList.add('modal-wide');
  const root = overlay.querySelector('#gallery-modal-root');
  const scopeBtns = root.querySelectorAll('#gallery-scope button');
  scopeBtns.forEach(btn => btn.addEventListener('click', () => {
    galleryScope = btn.dataset.scope === 'shared' ? 'shared' : 'private';
    scopeBtns.forEach(b => b.classList.toggle('active', b === btn));
    loadGallery(galleryScope);
  }));
  root.querySelector('#gallery-upload').addEventListener('click', () => root.querySelector('#gallery-file').click());
  root.querySelector('#gallery-file').addEventListener('change', e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) { toast('图片超过 8MB，请压缩后再试'); return; }
    const scope = activeGalleryScope();
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        await api('/api/upload', {
          method: 'POST',
          body: { kind: 'icon', filename: file.name, dataBase64: reader.result, shared: scope === 'shared' },
        });
        toast('图片已上传');
        loadGallery(scope);
      } catch (err) {
        toast('上传失败：' + err.message);
      }
    };
    reader.readAsDataURL(file);
  });
  root.querySelector('[data-x="close"]').onclick = close;
  loadGallery(activeGalleryScope());
}

function renderDrawer() {
  const s = data.settings;
  const drawer = $('#settings-drawer');
  const tabs = [
    { id: 'appearance', label: '外观与布局' },
    { id: 'engines', label: '搜索引擎' },
    { id: 'data', label: '数据' },
    ...(isAdmin() ? [
      { id: 'kuma', label: '服务监控' },
      { id: 'users', label: '用户管理' },
      { id: 'shared', label: '共享站点' },
      { id: 'storage', label: '对象存储' },
    ] : []),
    { id: 'account', label: '账号' },
  ];
  if (!tabs.some(t => t.id === settingsTab)) settingsTab = 'appearance';
  drawer.innerHTML = `
    <div class="drawer-head"><h2>设置</h2><button class="gh-btn always" id="drawer-close">✕</button></div>
    <div class="settings-body">
    <nav class="settings-nav">
      ${tabs.map(t => `<button type="button" data-tab="${t.id}" class="${settingsTab === t.id ? 'active' : ''}">${t.label}</button>`).join('')}
    </nav>
    <div class="drawer-body">

      <section data-tab="appearance">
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

      <section data-tab="appearance">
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
        <input type="file" id="bg-file" accept="image/png,image/jpeg,image/webp,image/gif" class="hidden">
      </section>

      <section data-tab="appearance">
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
        <div class="set-row"><span>新标签页打开链接</span><input type="checkbox" id="set-newtab" ${s.openInNewTab ? 'checked' : ''}></div>
      </section>

      <section id="sec-engines" data-tab="engines">
        <h3>搜索引擎</h3>
        <div id="engine-list"></div>
        <div class="engine-add">
          <div class="set-row"><span>名称</span><input type="text" id="ne-name" placeholder="如：知乎搜索" maxlength="12"></div>
          <div class="set-row"><span>URL 模板</span><input type="text" id="ne-url" placeholder="如：https://www.zhihu.com/search?q=%s"></div>
          <p class="hint-text">用 <b>%s</b> 表示搜索关键词。预置引擎（必应/百度/Google）可禁用、不可删除。</p>
          <div style="display:flex;justify-content:flex-end"><button class="btn" id="ne-add">添加引擎</button></div>
        </div>
      </section>

      <section data-tab="data">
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

      ${isAdmin() ? `
      <section id="sec-users" data-tab="users">
        <h3>用户管理（管理员）</h3>
        <p class="hint-text" style="margin-bottom:10px">查看全部账号，新建用户、禁用/启用、设置管理员、重置密码或删除账号。</p>
        <div id="um-list" class="um-list"><p class="hint-text">加载中…</p></div>
        <div class="um-add">
          <h4>新建用户</h4>
          <div class="um-add-grid">
            <div class="form-row"><label>用户名</label><input type="text" id="um-new-name" maxlength="20" placeholder="3~20 位字母/数字/下划线"></div>
            <div class="form-row"><label>初始密码</label><input type="password" id="um-new-pass" placeholder="至少 8 位，含字母和数字"></div>
            <div class="form-row"><label>角色</label><select id="um-new-role"><option value="user">普通用户</option><option value="admin">管理员</option></select></div>
          </div>
          <div style="display:flex;justify-content:flex-end"><button class="btn" id="um-add-btn" type="button">创建用户</button></div>
        </div>
      </section>

      <section id="sec-shared" data-tab="shared">
        <h3>共享站点（管理员）</h3>
        <p class="hint-text" style="margin-bottom:10px">共享站点对所有人可见，未登录访客也能浏览；仅管理员可以编辑。</p>
        <div class="set-row"><span>共享分组</span><button class="btn ghost" id="btn-add-shared-group">新建共享分组</button></div>
      </section>

      <section id="sec-storage" data-tab="storage">
        <h3>对象存储（RustFS）</h3>
        <p class="hint-text" style="margin-bottom:12px">启用后，新上传的图标与背景图片写入 RustFS；访问地址保持不变，私有文件仍由服务端鉴权后代理读取。</p>
        <div class="set-row"><span>启用</span><input type="checkbox" id="rs-enabled"></div>
        <div class="set-row"><span>服务地址</span><input type="url" id="rs-endpoint" placeholder="http://192.168.1.10:9000"></div>
        <div class="set-row"><span>存储桶</span><input type="text" id="rs-bucket" placeholder="如：yiya"></div>
        <div class="set-row"><span>区域</span><input type="text" id="rs-region" placeholder="us-east-1"></div>
        <div class="set-row"><span>Access Key</span><input type="text" id="rs-access" autocomplete="off" placeholder="RustFS Access Key"></div>
        <div class="set-row"><span>Secret Key</span><input type="password" id="rs-secret" autocomplete="new-password" placeholder="留空表示不修改已保存的密钥"></div>
        <div class="set-row"><span>寻址方式</span><label class="rs-check"><input type="checkbox" id="rs-pathstyle"> Path-style（RustFS 通常需要）</label></div>
        <div class="set-row" style="justify-content:flex-end">
          <span style="display:flex;gap:8px">
            <button class="btn ghost" id="rs-test" type="button">测试连接</button>
            <button class="btn" id="rs-save" type="button">保存</button>
          </span>
        </div>
        <p class="hint-text" id="rs-status"></p>
      </section>

      <section id="sec-kuma" data-tab="kuma">
        <h3>服务监控（Uptime Kuma）</h3>
        <p class="hint-text" style="margin-bottom:12px">通过 Kuma 状态页的公开接口读取监控状态与响应时间，无需 Kuma 账号密码，由服务器抓取（HTTPS 证书需被服务器信任）。Kuma 公开 API 不提供状态页列表，请手动添加要展示的状态页 Slug（状态页地址形如 /status/&lt;slug&gt;，可添加多个）；确保要展示的分组为公开并加入监控项。若希望卡片显示站点图标/可点击跳转，需在监控项上开启「在状态页显示 URL」。监控项卡片右上角可为单个监控项设置图标（图片链接或共享图库）。</p>
        <div class="set-row"><span>启用</span><input type="checkbox" id="kuma-enabled"></div>
        <div class="set-row"><span>Kuma 地址</span><input type="url" id="kuma-url" placeholder="http://192.168.1.10:3001"></div>
        <div class="set-row" style="align-items:flex-start">
          <span>状态页 Slug</span>
          <div class="grow">
            <div id="kuma-slug-list" class="kuma-pages"></div>
            <button class="btn ghost mini" id="kuma-add-page" type="button">添加状态页</button>
          </div>
        </div>
        <div class="set-row"><span>刷新间隔（秒）</span><input type="number" id="kuma-interval" min="10" max="3600" style="width:90px"></div>
        <div class="set-row" style="justify-content:flex-end">
          <span style="display:flex;gap:8px">
            <button class="btn ghost" id="kuma-test" type="button">测试连接</button>
            <button class="btn" id="kuma-save" type="button">保存</button>
          </span>
        </div>
        <p class="hint-text" id="kuma-status"></p>
      </section>` : ''}

      <section data-tab="account">
        <h3>账号（${esc(currentUser.username)}${currentUser.role === 'admin' ? ' · 管理员' : ''}）</h3>
        <div class="set-row"><span>头像</span>
          <span class="avatar-pick">
            <span id="avatar-preview" class="avatar-circle">${s.avatar ? `<img src="${esc(s.avatar)}" alt="头像">` : esc((currentUser.username[0] || '?').toUpperCase())}</span>
            <span class="avatar-btns">
              <button class="btn ghost mini" id="avatar-upload" type="button">上传</button>
              <button class="btn ghost mini" id="avatar-remove" type="button" ${s.avatar ? '' : 'disabled'}>移除</button>
            </span>
          </span>
        </div>
        <div class="set-row"><span>安全</span><button class="btn ghost" id="btn-chpwd">修改密码</button></div>
        <div class="set-row"><span>会话</span><button class="btn danger" id="btn-logout">退出登录</button></div>
        <input type="file" id="avatar-file" accept="image/png,image/jpeg,image/webp,image/gif" class="hidden">
      </section>
      </div>
    </div>`;

  $('#drawer-close').onclick = closeSettings;
  $$('#settings-drawer .settings-nav button').forEach(btn => btn.onclick = () => switchSettingsTab(btn.dataset.tab));
  bindDrawerEvents();
  renderBgConfig();
  renderEngineList();
  fillKumaSlugInputs(kumaConfig.pages);
  switchSettingsTab(settingsTab);
}

/* ---------- 对象存储（RustFS） ---------- */
function storageFormValues() {
  return {
    enabled: $('#rs-enabled').checked,
    endpoint: $('#rs-endpoint').value.trim(),
    bucket: $('#rs-bucket').value.trim(),
    region: $('#rs-region').value.trim() || 'us-east-1',
    accessKey: $('#rs-access').value.trim(),
    secretKey: $('#rs-secret').value,
    pathStyle: $('#rs-pathstyle').checked,
  };
}

async function loadStorageSettings() {
  if (!$('#sec-storage')) return;
  const status = $('#rs-status');
  try {
    const c = await api('/api/admin/storage');
    if (!$('#sec-storage')) return; // 抽屉已重新渲染
    status.style.color = '';
    $('#rs-enabled').checked = !!c.enabled;
    $('#rs-endpoint').value = c.endpoint || '';
    $('#rs-bucket').value = c.bucket || '';
    $('#rs-region').value = c.region || 'us-east-1';
    $('#rs-access').value = c.accessKey || '';
    $('#rs-secret').value = '';
    $('#rs-secret').placeholder = c.hasSecret ? '已保存，留空不修改' : '填写 Secret Key';
    $('#rs-pathstyle').checked = c.pathStyle !== false;
    status.textContent = c.enabled ? '当前已启用 RustFS 存储'
      : (c.hasSecret ? '当前未启用：新上传文件保存在服务器本地磁盘' : '尚未配置');
  } catch (e) {
    if (status) status.textContent = '读取配置失败：' + e.message;
  }
}

async function saveStorageSettings() {
  const btn = $('#rs-save');
  btn.disabled = true;
  try {
    await api('/api/admin/storage', { method: 'PUT', body: storageFormValues() });
    toast('对象存储配置已保存');
    await loadStorageSettings();
  } catch (e) {
    toast('保存失败：' + e.message);
  } finally {
    btn.disabled = false;
  }
}

async function testStorageConnection() {
  const btn = $('#rs-test');
  const status = $('#rs-status');
  btn.disabled = true;
  status.style.color = '';
  status.textContent = '正在测试连接…';
  try {
    const r = await api('/api/admin/storage/test', { method: 'POST', body: storageFormValues() });
    status.textContent = (r.ok ? '成功：' : '失败：') + r.message;
    status.style.color = r.ok ? 'var(--accent)' : 'var(--danger)';
  } catch (e) {
    status.textContent = '测试失败：' + e.message;
    status.style.color = 'var(--danger)';
  } finally {
    btn.disabled = false;
  }
}

/* ---------- 服务监控（Uptime Kuma） ---------- */
function kumaSlugRowEl(slug) {
  const row = document.createElement('div');
  row.className = 'kuma-page-row';
  row.innerHTML = `<input type="text" class="kuma-page-slug" placeholder="如：default" maxlength="60" value="${esc(slug || '')}">
    <button type="button" class="btn ghost mini kuma-page-remove" title="移除">✕</button>`;
  row.querySelector('.kuma-page-remove').onclick = () => row.remove();
  return row;
}

function fillKumaSlugInputs(pages) {
  const list = $('#kuma-slug-list');
  if (!list) return;
  list.innerHTML = '';
  const items = Array.isArray(pages) && pages.length ? pages : [''];
  items.forEach(slug => list.appendChild(kumaSlugRowEl(slug)));
}

function kumaFormValues() {
  return {
    enabled: $('#kuma-enabled').checked,
    url: $('#kuma-url').value.trim(),
    pages: $$('#kuma-slug-list .kuma-page-slug').map(input => input.value.trim().toLowerCase()).filter(Boolean),
    interval: Number($('#kuma-interval').value) || 60,
  };
}

async function loadKumaSettings() {
  if (!$('#sec-kuma')) return;
  const status = $('#kuma-status');
  try {
    const c = await api('/api/admin/kuma');
    if (!$('#sec-kuma')) return; // 设置弹窗已重新渲染
    status.style.color = '';
    kumaConfig = {
      enabled: !!c.enabled,
      url: c.url || '',
      interval: c.interval || 60,
      pages: Array.isArray(c.pages) ? c.pages : [],
    };
    $('#kuma-enabled').checked = kumaConfig.enabled;
    $('#kuma-url').value = kumaConfig.url;
    $('#kuma-interval').value = kumaConfig.interval;
    fillKumaSlugInputs(kumaConfig.pages);
    status.textContent = kumaConfig.enabled
      ? `当前已启用：${kumaConfig.pages.length} 个状态页，顶部出现「监控」页签，按设置的间隔自动刷新`
      : '当前未启用';
  } catch (e) {
    if (status) status.textContent = '读取配置失败：' + e.message;
  }
}

async function saveKumaSettings() {
  const btn = $('#kuma-save');
  btn.disabled = true;
  try {
    await api('/api/admin/kuma', { method: 'PUT', body: kumaFormValues() });
    toast('服务监控配置已保存');
    kumaState.loaded = false; // 让主界面按新配置重新拉取
    kumaState.data = null;
    kumaState.error = '';
    kumaState.fetchedAt = 0;
    await loadKuma(true);
    await loadKumaSettings();
  } catch (e) {
    toast('保存失败：' + e.message);
  } finally {
    btn.disabled = false;
  }
}

async function testKumaConnection() {
  const btn = $('#kuma-test');
  const status = $('#kuma-status');
  btn.disabled = true;
  status.style.color = '';
  status.textContent = '正在测试连接…';
  try {
    const r = await api('/api/admin/kuma/test', { method: 'POST', body: kumaFormValues() });
    status.textContent = (r.ok ? '成功：' : '失败：') + r.message;
    status.style.color = r.ok ? 'var(--accent)' : 'var(--danger)';
  } catch (e) {
    status.textContent = '测试失败：' + e.message;
    status.style.color = 'var(--danger)';
  } finally {
    btn.disabled = false;
  }
}

function bindDrawerEvents() {
  const s = data.settings;
  $$('.seg').forEach(seg => seg.addEventListener('click', e => {
    const btn = e.target.closest('button[data-v]');
    if (!btn) return;
    const key = seg.dataset.set, v = btn.dataset.v;
    if (!key) return;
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

  // 背景上传（≤8MB，存储在服务端）
  $('#bg-file').onchange = async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) { toast('图片超过 8MB，请压缩后再试'); return; }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const r = await api('/api/upload', { method: 'POST', body: { kind: 'background', filename: file.name, dataBase64: reader.result } });
        s.background.type = 'image';
        s.background.value = r.path;
        saveData(); applyBackground(); renderDrawer(); toast('背景已更新');
      } catch (err) { toast('上传失败：' + err.message); }
    };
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
  $('#btn-reset').onclick = () => confirmModal('恢复初始数据', '将清空当前账号的全部收藏与设置，恢复到初始状态。<br>建议先「导出 JSON」备份。确定继续吗？', '恢复初始数据', async () => {
    try {
      const r = await api('/api/data/reset', { method: 'POST' });
      data = normalizeDoc(r.doc);
      baseUpdatedAt = r.updatedAt;
      dirty = false;
      renderAll(); closeSettings(); toast('已恢复初始数据');
    } catch (err) { toast('重置失败：' + err.message); }
  });
  $('#btn-chpwd').onclick = changePwdModal;
  $('#btn-logout').onclick = logout;

  // 头像：上传 / 移除（路径存 settings.avatar，随文档多端同步）
  $('#avatar-upload')?.addEventListener('click', () => $('#avatar-file').click());
  $('#avatar-file')?.addEventListener('change', e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) { toast('头像图片请控制在 2MB 以内'); return; }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const r = await api('/api/upload', { method: 'POST', body: { kind: 'avatar', filename: file.name, dataBase64: reader.result } });
        s.avatar = r.path;
        saveData(); renderHeader(); renderDrawer(); toast('头像已更新');
      } catch (err) { toast('上传失败：' + err.message); }
    };
    reader.readAsDataURL(file);
  });
  $('#avatar-remove')?.addEventListener('click', () => {
    s.avatar = '';
    saveData(); renderHeader(); renderDrawer(); toast('头像已移除');
  });
  $('#btn-add-shared-group')?.addEventListener('click', () => groupModal(null, 'shared'));
  $('#um-add-btn')?.addEventListener('click', async () => {
    const nameEl = $('#um-new-name');
    const passEl = $('#um-new-pass');
    const roleEl = $('#um-new-role');
    if (!nameEl || !passEl || !roleEl) return;
    const username = nameEl.value.trim();
    const password = passEl.value;
    const role = roleEl.value;
    try {
      await api('/api/admin/users', { method: 'POST', body: { username, password, role } });
      nameEl.value = '';
      passEl.value = '';
      roleEl.value = 'user';
      toast(`已创建用户「${username}」`);
      refreshAdminUsers();
    } catch (e) { toast(e.message); }
  });

  $('#rs-save')?.addEventListener('click', saveStorageSettings);
  $('#rs-test')?.addEventListener('click', testStorageConnection);
  if (isAdmin()) loadStorageSettings();
  $('#kuma-add-page')?.addEventListener('click', () => {
    const list = $('#kuma-slug-list');
    if (!list) return;
    const row = kumaSlugRowEl('');
    list.appendChild(row);
    row.querySelector('input')?.focus();
  });
  $('#kuma-save')?.addEventListener('click', saveKumaSettings);
  $('#kuma-test')?.addEventListener('click', testKumaConnection);
  if (isAdmin()) loadKumaSettings();
}

function renderBgConfig() {
  const s = data.settings;
  const box = $('#bg-config');
  if (!box) return; // 设置弹窗未打开时无需更新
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
    if (!Array.isArray(parsed.engines) || parsed.engines.length === 0) { toast('备份文件缺少搜索引擎数据'); return; }
    confirmModal('导入数据', `包含 ${parsed.groups.length} 个分组、${parsed.bookmarks.length} 个网址。<br>导入将<b>覆盖</b>当前账号数据（合并模式将在后续版本提供），确定继续吗？`, '覆盖导入', () => {
      data = normalizeDoc(parsed);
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
  $('[data-x="ok"]').onclick = async () => {
    const oldPassword = $('#cp-old').value, newPassword = $('#cp-new').value;
    if (newPassword !== $('#cp-new2').value) { toast('两次输入的新密码不一致'); return; }
    try {
      await api('/api/auth/password', { method: 'POST', body: { oldPassword, newPassword } });
      close(); toast('密码已修改，其他设备需重新登录');
    } catch (e) { toast(e.message); }
  };
}

/* ================= 用户管理（管理员，内嵌在设置弹窗） ================= */
let adminUsers = [];
let adminUsersToken = 0;

function umUserRowHtml(u) {
  const self = u.id === currentUser.id;
  return `<div class="um-row" data-id="${u.id}">
    <div class="um-main">
      <span class="um-name">${esc(u.username)}${self ? '<span class="um-self">当前账号</span>' : ''}</span>
      <span class="um-meta">${u.role === 'admin' ? '管理员' : '普通用户'} · ${u.disabled ? '已禁用' : '正常'} · ${new Date(u.createdAt).toLocaleDateString()}</span>
    </div>
    <div class="um-actions">
      ${self ? '' : `
        <button class="btn ghost mini" data-act="password">重置密码</button>
        <button class="btn ghost mini" data-act="toggle">${u.disabled ? '启用' : '禁用'}</button>
        <button class="btn ghost mini" data-act="role">${u.role === 'admin' ? '设为普通' : '设为管理员'}</button>
        <button class="btn danger mini" data-act="delete">删除</button>`}
    </div>
  </div>`;
}

function bindUmRowActions(listEl) {
  listEl.querySelectorAll('.um-row').forEach(rowEl => {
    const u = adminUsers.find(x => x.id === rowEl.dataset.id);
    if (!u) return;
    const on = (act, fn) => rowEl.querySelector(`[data-act="${act}"]`)?.addEventListener('click', fn);

    on('password', () => resetUserPassword(u));
    on('toggle', () => confirmModal(
      u.disabled ? '启用用户' : '禁用用户',
      u.disabled
        ? `确定启用「${esc(u.username)}」吗？`
        : `禁用后「${esc(u.username)}」将立即退出登录，且无法再次登录。确定继续吗？`,
      u.disabled ? '启用' : '禁用',
      async () => {
        try {
          await api('/api/admin/users/update', { method: 'POST', body: { id: u.id, disabled: !u.disabled } });
          toast(u.disabled ? '用户已启用' : '用户已禁用');
          refreshAdminUsers();
        } catch (e) { toast(e.message); }
      },
      !u.disabled,
    ));
    on('role', () => confirmModal(
      '修改角色',
      `将「${esc(u.username)}」${u.role === 'admin' ? '降为普通用户' : '设为管理员'}？`,
      '确定',
      async () => {
        try {
          await api('/api/admin/users/update', { method: 'POST', body: { id: u.id, role: u.role === 'admin' ? 'user' : 'admin' } });
          toast('角色已修改');
          refreshAdminUsers();
        } catch (e) { toast(e.message); }
      },
      false,
    ));
    on('delete', () => confirmModal(
      '删除用户',
      `将永久删除「${esc(u.username)}」及其全部收藏、设置和上传文件，<b>不可恢复</b>。确定继续吗？`,
      '删除用户',
      async () => {
        try {
          await api('/api/admin/users/delete', { method: 'POST', body: { id: u.id } });
          toast('用户已删除');
          refreshAdminUsers();
        } catch (e) { toast(e.message); }
      },
    ));
  });
}

async function refreshAdminUsers() {
  const listEl = $('#um-list');
  if (!listEl || !isAdmin()) return;
  const token = ++adminUsersToken;
  try {
    const r = await api('/api/admin/users');
    const current = $('#um-list');
    if (token !== adminUsersToken || !current) return; // 设置弹窗已关闭/重渲染
    adminUsers = Array.isArray(r.users) ? r.users : [];
    current.innerHTML = adminUsers.map(umUserRowHtml).join('');
    bindUmRowActions(current);
  } catch (e) {
    const current = $('#um-list');
    if (token !== adminUsersToken || !current) return;
    current.innerHTML = `<p class="hint-text">加载失败：${esc(e.message)}</p>`;
  }
}

function resetUserPassword(u) {
  const { overlay, close } = openModal(`
    <h3>重置密码</h3>
    <p class="hint-text" style="margin-bottom:14px">为「${esc(u.username)}」设置新密码。保存后该用户所有设备将退出登录。</p>
    <div class="form-row"><label>新密码</label><input type="password" id="um-pwd" placeholder="至少 8 位，含字母和数字"></div>
    <div class="form-row"><label>确认新密码</label><input type="password" id="um-pwd2"></div>
    <div class="form-actions">
      <button class="btn ghost" data-x="cancel">取消</button>
      <button class="btn" data-x="ok">保存</button>
    </div>`);
  const q = s => overlay.querySelector(s);
  q('[data-x="cancel"]').onclick = close;
  q('#um-pwd').focus();
  q('[data-x="ok"]').onclick = async () => {
    const password = q('#um-pwd').value;
    if (password !== q('#um-pwd2').value) { toast('两次输入的密码不一致'); return; }
    try {
      await api('/api/admin/users/password', { method: 'POST', body: { id: u.id, password } });
      close();
      toast(`已重置「${u.username}」的密码`);
    } catch (e) { toast(e.message); }
  };
}

/* ================= 帮助 ================= */
function helpModal() {
  const { close } = openModal(`
    <h3>使用说明</h3>
    <ul class="help-list">
      <li><b>搜索框</b>：回车用当前引擎搜索；输入时自动匹配收藏网址可直接打开；前缀切引擎：<b>g 天气</b>（Google）、<b>bd 天气</b>（百度）；快捷键 <b>/</b> 聚焦</li>
      <li><b>网格 / 列表</b>：右上角按钮切换；列表模式下分组内容超出一屏设定比例时该分组<b>自动切网格</b>（设置中可调）</li>
      <li><b>拖拽排序</b>：拖动卡片调整顺序、跨分组移动；拖动分组左侧 ⋮⋮ 手柄调整分组顺序（共享与私有分组可自由混排）</li>
      <li><b>分组</b>：眼睛 = 隐藏/显示组内网址；箭头 = 折叠；⋯ = 重命名/删除/新建</li>
      <li><b>网址</b>：右键卡片可打开指定公网/内网地址、编辑或删除；删除支持 5 秒撤销；内网地址自动标「内网」角标</li>
      <li><b>公网 / 内网</b>：顶部切换打开模式；网址可同时保存公网和内网地址，两者都填时按模式打开，只填一个时始终打开该地址</li>
      <li><b>图标</b>：默认自动抓取网站 favicon；编辑网址时可填写图标 URL、上传图片，或从图库选择已上传的图片，也可随时切回自动图标</li>
      <li><b>图库</b>：顶部图库按钮可查看、上传和删除已上传的图片；添加网址或设置监控项图标时可直接选用；管理员可切换管理共享图片，删除被引用的图片时会提示并回退为自动图标 / 默认背景 / 移除头像</li>
      <li><b>头像</b>：设置 → 账号可上传 / 更换 / 移除自定义头像，随账号数据多端同步</li>
      <li><b>共享站点</b>：标记「共享」的分组所有人可见（含未登录访客），由管理员统一维护；其余为个人私有收藏，仅自己可见。管理员编辑网址时可在共享与私有分组间移动</li>
      <li><b>服务监控</b>：管理员在 设置 → 服务监控 填写 Uptime Kuma 地址和多个状态页 Slug 后，顶部出现「监控」页签，按状态页和 Kuma 分组展示监控状态、响应时间与 24h 可用率；管理员可在监控卡片右上角为单个监控项设置图标</li>
      <li><b>用户管理（管理员）</b>：右上角账号菜单 → 用户管理（或 设置 → 用户管理）直接在设置弹窗中查看账号列表，可新建用户、禁用/启用、设置管理员、重置密码或删除账号</li>
      <li><b>多设备</b>：数据保存在服务端，其他设备登录同一账号自动同步</li>
      <li><b>备份</b>：设置 → 数据 → 导出 JSON，建议定期备份</li>
    </ul>
    <div class="form-actions"><button class="btn" data-x="ok">知道了</button></div>`);
  $('.modal [data-x="ok"]').onclick = close;
}

/* ================= 快捷键 ================= */
document.addEventListener('keydown', e => {
  if ($('#app-view').classList.contains('hidden')) return;
  const inInput = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '');
  if (e.key === '/' && !inInput) { e.preventDefault(); $('#search-input').focus(); }
  if (e.key === 'Escape') { closeAllDropdowns(); }
  if ((e.key === 'n' || e.key === 'N') && !inInput) {
    e.preventDefault();
    if (currentUser) bookmarkModal(null, 'g_default'); else openAuth();
  }
});

/* ================= 视图切换 / 头部按钮 ================= */
function initHeader() {
  $('#view-toggle').onclick = () => {
    data.settings.viewMode = data.settings.viewMode === 'grid' ? 'list' : 'grid';
    saveData(); renderHeader(); renderGroups();
  };
  $('#net-mode-toggle').addEventListener('click', e => {
    const btn = e.target.closest('button[data-mode]');
    if (btn) setNetMode(btn.dataset.mode);
  });
  $('#main-view-toggle').addEventListener('click', e => {
    const btn = e.target.closest('button[data-view]');
    if (btn) setMainView(btn.dataset.view);
  });
  $('#add-bookmark-btn').onclick = () => bookmarkModal(null, 'g_default');
  $('#gallery-btn').onclick = openGallery;
  $('#settings-btn').onclick = () => openSettings();
  $('#drawer-overlay').onclick = closeSettings;
  $('#user-btn').onclick = ev => {
    ev.stopPropagation();
    if (!currentUser) { openAuth(); return; }
    const menu = $('#user-menu');
    const wasHidden = menu.classList.contains('hidden');
    closeAllDropdowns();
    if (wasHidden) menu.classList.remove('hidden');
  };
  $('#user-menu').addEventListener('click', e => {
    const act = e.target.closest('.dd-item')?.dataset.action;
    if (act === 'logout') logout();
    if (act === 'change-pwd') { closeAllDropdowns(); changePwdModal(); }
    if (act === 'users') { closeAllDropdowns(); openSettings('users'); }
  });
  $('#help-btn').onclick = helpModal;
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (data?.settings.theme === 'auto') applyTheme(); });
}

/* ================= 初始化 ================= */
(async function init() {
  initAuth();
  initHeader();
  initSearch();
  initDnd();
  window.addEventListener('resize', debounce(() => { if (data) renderGroups(); }, 160));
  window.addEventListener('focus', pullLatest);
  window.addEventListener('beforeunload', () => { if (dirty) syncNow(); if (sharedDirty) syncSharedNow(); });
  // 监控页按配置间隔自动刷新（仅监控页可见且页面在前台时）
  setInterval(() => {
    if (mainView === 'kuma' && currentUser && !document.hidden && kumaState.loaded) loadKuma();
  }, 15000);

  // 注册开关：关闭时隐藏注册页签
  try {
    const cfg = await api('/api/auth/config');
    if (!cfg.allowRegistration) $('#tab-register').classList.add('hidden');
  } catch { /* 忽略 */ }

  // 已登录（Cookie 有效）则直接进入主界面；否则进入游客模式（仅浏览共享站点）
  try {
    const r = await api('/api/auth/me');
    await enterApp(r.user);
  } catch (e) {
    if (e.status === 401) {
      try { await enterGuest(); return; } catch { /* 共享站点加载失败时退回登录页 */ }
    }
    $('#auth-view').classList.remove('hidden');
    $('#auth-back').classList.add('hidden');
    setTimeout(() => $('#auth-username').focus(), 60);
  }
})();

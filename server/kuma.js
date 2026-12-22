import { db } from './db.js';
import { now } from './util.js';

/** Uptime Kuma 服务监控：读状态页的公开 API（无需 Kuma 账号），配置存 app_settings */
const SETTING_KEY = 'kuma';
export const MAX_KUMA_PAGES = 30;
const DEFAULTS = { enabled: false, url: '', interval: 60, pages: [], icons: {} };
const FETCH_TIMEOUT = 8000; // 上游抓取超时
const CACHE_TTL = 10e3;     // 服务端内存缓存；Kuma 状态页接口自身还有 1~5 分钟缓存
const FAIL_TTL = 5e3;       // 失败结果短暂缓存，避免前端重试打爆 Kuma
const BEAT_LIMIT = 20;      // 每个监控项保留的心跳条数（渲染迷你状态条）
const INCIDENT_STYLES = new Set(['danger', 'warning', 'info', 'success', 'primary', 'secondary', 'dark', 'light']);

// 心跳状态码以 Kuma 源码为准（server/model/heartbeat.js）：0=DOWN 1=UP 2=PENDING 3=MAINTENANCE；-1 表示无心跳（如暂停）

/** 监控项自定义图标只接受 http(s) 链接或共享图库路径，避免危险协议 */
function normalizeIcon(icon) {
  if (typeof icon !== 'string') return '';
  const value = icon.trim();
  return /^(https?:\/\/|\/uploads\/shared\/)/i.test(value) ? value : '';
}

/** 兼容旧配置（单 slug）并补齐默认值 */
function normalizeStoredConfig(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const cfg = { ...DEFAULTS, ...src };
  let pages = Array.isArray(cfg.pages) ? cfg.pages : [];
  if (!pages.length && typeof cfg.slug === 'string' && cfg.slug.trim()) pages = [cfg.slug];
  cfg.pages = [...new Set(pages
    .map(p => typeof p === 'string' ? p : (p && typeof p.slug === 'string' ? p.slug : ''))
    .map(s => s.trim().toLowerCase())
    .filter(Boolean))].slice(0, MAX_KUMA_PAGES);
  const rawIcons = cfg.icons && typeof cfg.icons === 'object' && !Array.isArray(cfg.icons) ? cfg.icons : {};
  cfg.icons = Object.fromEntries(Object.entries(rawIcons)
    .map(([id, icon]) => [String(id), normalizeIcon(icon)])
    .filter(([, icon]) => icon));
  cfg.enabled = cfg.enabled === true;
  cfg.url = typeof cfg.url === 'string' ? cfg.url : '';
  cfg.interval = Math.min(3600, Math.max(10, Math.round(Number(cfg.interval) || 60)));
  delete cfg.slug;
  return cfg;
}

export function getKumaConfig() {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(SETTING_KEY);
  if (!row) return normalizeStoredConfig({});
  try {
    return normalizeStoredConfig(JSON.parse(row.value));
  } catch {
    return normalizeStoredConfig({});
  }
}

export function saveKumaConfig(cfg) {
  const saved = normalizeStoredConfig(cfg);
  db.prepare(`
    INSERT INTO app_settings (key, value) VALUES (?,?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
    .run(SETTING_KEY, JSON.stringify(saved));
  return saved;
}

/** 对外返回的配置（不暴露图标映射，图标随监控项返回） */
export function publicKumaConfig(cfg = getKumaConfig()) {
  return { enabled: !!cfg.enabled, url: cfg.url, interval: cfg.interval, pages: [...cfg.pages] };
}

export function setKumaMonitorIcon(monitorId, icon) {
  const cfg = getKumaConfig();
  if (icon) cfg.icons[monitorId] = icon;
  else delete cfg.icons[monitorId];
  saveKumaConfig(cfg);
  resetKumaCache();
  return cfg.icons;
}

/** 删除共享图片时清理引用它的监控项图标 */
export function removeKumaIconReferences(iconPath) {
  const cfg = getKumaConfig();
  let changed = false;
  for (const [id, icon] of Object.entries(cfg.icons)) {
    if (icon === iconPath) {
      delete cfg.icons[id];
      changed = true;
    }
  }
  if (!changed) return false;
  saveKumaConfig(cfg);
  resetKumaCache();
  return true;
}

let memCache = { at: 0, data: null };
let inflight = null;
let lastError = null;
let lastErrorAt = 0;

export function resetKumaCache() {
  memCache = { at: 0, data: null };
  inflight = null;
  lastError = null;
  lastErrorAt = 0;
}

async function fetchJson(target, timeoutMs = FETCH_TIMEOUT) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const resp = await fetch(target, { signal: ctrl.signal, redirect: 'follow' });
    if (!resp.ok) throw Object.assign(new Error(`HTTP ${resp.status}`), { kumaStatus: resp.status });
    return await resp.json();
  } catch (e) {
    if (e.name === 'AbortError') throw new Error('请求超时');
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

/** uptimeList 兼容不同版本：2.x/1.23+ 键为 "<id>_24"，更早版本为 "<id>"；值按 0-1 小数处理，0-100 也能兜住 */
function readUptime(uptimeList, id) {
  if (!uptimeList) return null;
  const v = uptimeList[`${id}_24`] ?? uptimeList[id] ?? uptimeList[String(id)];
  const n = Number(v);
  if (!isFinite(n)) return null;
  return Math.round((n <= 1 ? n * 100 : n) * 100) / 100;
}

function normalizeBeat(b) {
  const status = Number(b?.status);
  return { status: Number.isFinite(status) ? status : -1, ping: b?.ping ?? null, time: b?.time || '' };
}

function normalizeMonitor(m, beats, uptime, icon) {
  const list = (Array.isArray(beats) ? beats : []).filter(Boolean).map(normalizeBeat)
    .sort((a, b) => String(a.time).localeCompare(String(b.time))); // 统一为旧→新，最后一条是当前状态
  const current = list.length ? list[list.length - 1] : null;
  const rawUrl = typeof m.url === 'string' ? m.url : '';
  return {
    id: m.id,
    name: m.name || `监控项 ${m.id}`,
    type: m.type || '',
    // 仅当监控项开启「在状态页显示 URL」时 Kuma 才返回；只接受 http(s)，避免 javascript: 等协议进入链接
    url: /^https?:\/\//i.test(rawUrl) ? rawUrl : '',
    icon: normalizeIcon(icon),
    status: current ? current.status : -1,
    ping: current ? current.ping : null,
    lastTime: current ? current.time : '',
    uptime,
    beats: list.slice(-BEAT_LIMIT),
  };
}

function mapKumaError(e) {
  if (e.kumaStatus === 404) return Object.assign(new Error('状态页不存在或未发布，请检查 Slug'), { status: 502 });
  if (e.kumaStatus) return Object.assign(new Error(`Kuma 返回 HTTP ${e.kumaStatus}`), { status: 502 });
  return Object.assign(new Error('无法连接 Uptime Kuma：' + e.message), { status: 502 });
}

/** 抓取单个状态页；失败时返回带 error 的页面对象，便于多状态页部分成功 */
async function fetchStatusPage(cfg, slug) {
  const base = cfg.url.replace(/\/+$/, '');
  const encoded = encodeURIComponent(slug);
  const statusUrl = `${base}/status/${slug}`;
  try {
    const [page, beat] = await Promise.all([
      fetchJson(`${base}/api/status-page/${encoded}`),
      fetchJson(`${base}/api/status-page/heartbeat/${encoded}`),
    ]);
    const groups = (Array.isArray(page.publicGroupList) ? page.publicGroupList : []).map(g => ({
      id: g.id,
      name: g.name || '未命名分组',
      monitors: (Array.isArray(g.monitorList) ? g.monitorList : [])
        .filter(m => m && m.type !== 'group')
        .map(m => normalizeMonitor(m, beat.heartbeatList?.[m.id], readUptime(beat.uptimeList, m.id), cfg.icons?.[String(m.id)])),
    }));
    // 2.x 为 incidents 数组，更早版本为单个 incident 对象
    const incidents = Array.isArray(page.incidents) ? page.incidents : (page.incident ? [page.incident] : []);
    return {
      slug,
      title: page.config?.title || slug,
      statusUrl,
      incidents: incidents.map(i => ({
        title: i.title || '',
        content: i.content || '',
        style: INCIDENT_STYLES.has(i.style) ? i.style : 'danger',
      })),
      groups,
      error: '',
    };
  } catch (e) {
    const mapped = mapKumaError(e);
    return { slug, title: slug, statusUrl, incidents: [], groups: [], error: mapped.message, errorStatus: mapped.status };
  }
}

async function buildKumaStatus(cfg) {
  const pages = await Promise.all(cfg.pages.map(slug => fetchStatusPage(cfg, slug)));
  if (!pages.some(p => !p.error)) {
    const first = pages[0];
    throw Object.assign(new Error(first?.error || '无法获取状态页'), { status: first?.errorStatus || 502 });
  }
  return { pages: pages.map(({ errorStatus, ...page }) => page), updatedAt: now() };
}

/** 读取 Kuma 状态页数据（内存缓存 + 并发合并 + 失败短缓存） */
export async function getKumaStatus({ refresh = false } = {}) {
  const cfg = getKumaConfig();
  if (!cfg.enabled || !cfg.url || !cfg.pages.length) {
    throw Object.assign(new Error('未启用服务监控'), { status: 400 });
  }
  if (!refresh && memCache.data && now() - memCache.at < CACHE_TTL) return memCache.data;
  if (!refresh && lastError && now() - lastErrorAt < FAIL_TTL) {
    throw Object.assign(new Error(lastError.message), { status: lastError.status });
  }
  if (inflight) return inflight;
  inflight = buildKumaStatus(cfg)
    .then(data => {
      memCache = { at: now(), data: { ...data, interval: cfg.interval } };
      lastError = null;
      return memCache.data;
    })
    .catch(e => {
      const mapped = e.status ? e : mapKumaError(e);
      lastError = { message: mapped.message, status: mapped.status || 502 };
      lastErrorAt = now();
      throw mapped;
    })
    .finally(() => { inflight = null; });
  return inflight;
}

/** 管理员测试配置：按表单值直接请求 Kuma，不落库 */
export async function testKumaConfig(cfg) {
  const pages = await Promise.all(cfg.pages.map(slug => fetchStatusPage(cfg, slug)));
  const failed = pages.filter(p => p.error);
  const okPages = pages.filter(p => !p.error);
  const groups = okPages.reduce((n, p) => n + p.groups.length, 0);
  const monitors = okPages.reduce((n, p) => n + p.groups.reduce((m, g) => m + g.monitors.length, 0), 0);
  let message;
  if (!failed.length) {
    message = `连接成功：${pages.length} 个状态页 / ${groups} 个分组 / ${monitors} 个监控项`;
  } else if (failed.length === pages.length) {
    message = failed[0].error;
  } else {
    message = `部分状态页失败：${failed.map(p => `${p.slug}（${p.error}）`).join('；')}`;
  }
  return {
    ok: failed.length === 0,
    message,
    pages: pages.map(p => ({
      slug: p.slug,
      title: p.title,
      ok: !p.error,
      error: p.error || '',
      groups: p.groups.length,
      monitors: p.groups.reduce((n, g) => n + g.monitors.length, 0),
    })),
  };
}

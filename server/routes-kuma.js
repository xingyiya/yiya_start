import { sendJson, readJson } from './util.js';
import {
  getKumaConfig, getKumaStatus, testKumaConfig, resetKumaCache, publicKumaConfig, saveKumaConfig,
  setKumaMonitorIcon, MAX_KUMA_PAGES,
} from './kuma.js';

function requireAdmin(user, res) {
  if (user.role !== 'admin') {
    sendJson(res, 403, { error: '仅管理员可管理服务监控' });
    return false;
  }
  return true;
}

/** 规整 Kuma 基础地址：保留协议/主机/路径与凭据，去掉查询串、哈希与结尾斜杠 */
function normalizeUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return s;
    u.search = '';
    u.hash = '';
    u.pathname = u.pathname.replace(/\/+$/, '');
    return u.href.replace(/\/+$/, '');
  } catch {
    return s.replace(/\/+$/, '');
  }
}

/** 兼容新的 pages 数组与旧的单 slug 字段 */
function normalizePages(body = {}) {
  const raw = Array.isArray(body.pages) ? body.pages : (body.slug ? [body.slug] : []);
  return [...new Set(raw
    .map(item => typeof item === 'string' ? item : (item && typeof item.slug === 'string' ? item.slug : ''))
    .map(s => s.trim().toLowerCase())
    .filter(Boolean))];
}

function normalize(body = {}) {
  return {
    enabled: body.enabled === true,
    url: normalizeUrl(body.url),
    interval: Math.min(3600, Math.max(10, Math.round(Number(body.interval) || 60))),
    pages: normalizePages(body),
  };
}

function validate(cfg, res, { requireComplete }) {
  if (cfg.url) {
    try {
      const url = new URL(cfg.url);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('bad protocol');
    } catch {
      sendJson(res, 400, { error: 'Kuma 地址需为合法的 http(s) URL' });
      return false;
    }
  }
  if (cfg.pages.length > MAX_KUMA_PAGES) {
    sendJson(res, 400, { error: `状态页数量过多（最多 ${MAX_KUMA_PAGES} 个）` });
    return false;
  }
  const badSlug = cfg.pages.find(slug => !/^[a-z0-9][a-z0-9_-]*$/i.test(slug));
  if (badSlug) {
    sendJson(res, 400, { error: `状态页 Slug 不合法：${badSlug}` });
    return false;
  }
  if (requireComplete) {
    const missing = [];
    if (!cfg.url) missing.push('Kuma 地址');
    if (!cfg.pages.length) missing.push('状态页 Slug');
    if (missing.length) {
      sendJson(res, 400, { error: '请填写：' + missing.join('、') });
      return false;
    }
  }
  return true;
}

export const kumaRoutes = {
  /** GET /api/kuma — 登录用户读取归一化的监控状态（?refresh=1 跳过缓存） */
  async 'GET /api/kuma'(req, res, { query }) {
    try {
      const data = await getKumaStatus({ refresh: query.get('refresh') === '1' });
      sendJson(res, 200, data, { 'Cache-Control': 'no-store' });
    } catch (e) {
      sendJson(res, e.status || 502, { error: e.message }, { 'Cache-Control': 'no-store' });
    }
  },

  /** GET /api/admin/kuma — 读取配置（仅管理员） */
  'GET /api/admin/kuma'(req, res, { user }) {
    if (!requireAdmin(user, res)) return;
    sendJson(res, 200, publicKumaConfig());
  },

  /** PUT /api/admin/kuma — 保存配置（仅管理员），保存后重置服务端缓存 */
  async 'PUT /api/admin/kuma'(req, res, { user }) {
    if (!requireAdmin(user, res)) return;
    const cfg = normalize(await readJson(req));
    if (!validate(cfg, res, { requireComplete: cfg.enabled })) return;
    cfg.icons = getKumaConfig().icons; // 配置表单不含图标，保存时保留已有图标映射
    saveKumaConfig(cfg);
    resetKumaCache();
    sendJson(res, 200, { config: publicKumaConfig(cfg) });
  },

  /** POST /api/admin/kuma/test — 用表单值测试连接（HTTP 恒 200，结果看 ok 字段） */
  async 'POST /api/admin/kuma/test'(req, res, { user }) {
    if (!requireAdmin(user, res)) return;
    const cfg = normalize(await readJson(req));
    if (!validate(cfg, res, { requireComplete: true })) return;
    sendJson(res, 200, await testKumaConfig(cfg));
  },

  /** PUT /api/admin/kuma/icons — 设置/清除单个监控项的自定义图标（仅管理员） */
  async 'PUT /api/admin/kuma/icons'(req, res, { user }) {
    if (!requireAdmin(user, res)) return;
    const { monitorId, icon } = await readJson(req);
    const id = String(monitorId ?? '').trim();
    if (!/^[A-Za-z0-9_-]{1,64}$/.test(id)) return sendJson(res, 400, { error: '监控项 ID 不合法' });
    const value = String(icon ?? '').trim();
    if (value.length > 2048) return sendJson(res, 400, { error: '图标链接过长' });
    if (value && !/^(https?:\/\/|\/uploads\/shared\/)/i.test(value)) {
      return sendJson(res, 400, { error: '图标需为 http(s) 图片链接或共享图库图片' });
    }
    setKumaMonitorIcon(id, value);
    sendJson(res, 200, { monitorId: id, icon: value });
  },
};

import { sendJson, readJson } from './util.js';
import {
  getStorageConfig, saveStorageConfig, publicStorageConfig, testStorage,
} from './storage.js';

function requireAdmin(user, res) {
  if (user.role !== 'admin') {
    sendJson(res, 403, { error: '仅管理员可管理对象存储' });
    return false;
  }
  return true;
}

function normalize(body = {}) {
  return {
    enabled: body.enabled === true,
    endpoint: String(body.endpoint || '').trim().replace(/\/+$/, ''),
    region: String(body.region || '').trim() || 'us-east-1',
    bucket: String(body.bucket || '').trim(),
    accessKey: String(body.accessKey || '').trim(),
    secretKey: String(body.secretKey || ''),
    pathStyle: body.pathStyle !== false,
  };
}

function validate(cfg, res, { requireComplete }) {
  if (cfg.endpoint) {
    try {
      const url = new URL(cfg.endpoint);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('bad protocol');
    } catch {
      sendJson(res, 400, { error: '服务地址需为合法的 http(s) URL' });
      return false;
    }
  }
  if (cfg.bucket && !/^[a-zA-Z0-9][a-zA-Z0-9._-]{1,61}[a-zA-Z0-9]$/.test(cfg.bucket)) {
    sendJson(res, 400, { error: '存储桶名称不合法（3~63 位字母、数字、点、横线）' });
    return false;
  }
  if (requireComplete) {
    const missing = [];
    if (!cfg.endpoint) missing.push('服务地址');
    if (!cfg.bucket) missing.push('存储桶');
    if (!cfg.accessKey) missing.push('Access Key');
    if (!cfg.secretKey) missing.push('Secret Key');
    if (missing.length) {
      sendJson(res, 400, { error: '请填写：' + missing.join('、') });
      return false;
    }
  }
  return true;
}

export const storageRoutes = {
  /** GET /api/admin/storage — 读取配置（Secret 不回传） */
  'GET /api/admin/storage'(req, res, { user }) {
    if (!requireAdmin(user, res)) return;
    sendJson(res, 200, publicStorageConfig());
  },

  /** PUT /api/admin/storage — 保存配置；Secret 留空表示沿用已保存值 */
  async 'PUT /api/admin/storage'(req, res, { user }) {
    if (!requireAdmin(user, res)) return;
    const cfg = normalize(await readJson(req));
    const existing = getStorageConfig();
    if (!cfg.secretKey) cfg.secretKey = existing.secretKey;
    if (!validate(cfg, res, { requireComplete: cfg.enabled })) return;
    saveStorageConfig(cfg);
    sendJson(res, 200, { config: publicStorageConfig(cfg) });
  },

  /** POST /api/admin/storage/test — 用表单值测试连接（未填 Secret 时使用已保存的） */
  async 'POST /api/admin/storage/test'(req, res, { user }) {
    if (!requireAdmin(user, res)) return;
    const cfg = normalize(await readJson(req));
    if (!cfg.secretKey) cfg.secretKey = getStorageConfig().secretKey;
    if (!validate(cfg, res, { requireComplete: true })) return;
    sendJson(res, 200, await testStorage(cfg));
  },
};

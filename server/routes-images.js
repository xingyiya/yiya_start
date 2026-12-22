import { readdir, stat, unlink } from 'node:fs/promises';
import path from 'node:path';
import { UPLOAD_DIR } from './db.js';
import { storageReadable, listObjects, deleteObject } from './storage.js';
import { removeKumaIconReferences } from './kuma.js';
import { sendJson, readJson } from './util.js';

const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif']);
const NAME_RE = /^[\w.-]+$/;
const extOf = name => name.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1] || '';
const isImage = name => NAME_RE.test(name) && !name.startsWith('.') && IMAGE_EXT.has(extOf(name));

async function localImages(owner) {
  const dir = path.join(UPLOAD_DIR, owner);
  let names;
  try { names = await readdir(dir); } catch { return []; }
  const out = [];
  for (const name of names) {
    if (!isImage(name)) continue;
    try {
      const st = await stat(path.join(dir, name));
      if (st.isFile()) out.push({ name, size: st.size, updatedAt: st.mtimeMs });
    } catch { /* 忽略读取失败的文件 */ }
  }
  return out;
}

async function remoteImages(owner) {
  if (!storageReadable()) return [];
  const prefix = `uploads/${owner}/`;
  const objects = await listObjects(prefix);
  return objects.map(o => {
    const name = o.key.slice(prefix.length);
    if (!name || name.includes('/') || !isImage(name)) return null;
    return { name, size: o.size, updatedAt: o.updatedAt };
  }).filter(Boolean);
}

export const imageRoutes = {
  /** GET /api/images?scope=private|shared — 列出本人（管理员可含共享）上传的图片 */
  async 'GET /api/images'(req, res, { user, query }) {
    const scope = query.get('scope') === 'shared' ? 'shared' : 'private';
    if (scope === 'shared' && user.role !== 'admin') return sendJson(res, 403, { error: '仅管理员可查看共享图片' });
    const owner = scope === 'shared' ? 'shared' : user.id;

    let warning = '';
    let remote = [];
    try {
      remote = await remoteImages(owner);
    } catch (e) {
      warning = e.message;
    }
    const local = await localImages(owner);
    const merged = new Map();
    for (const item of [...remote, ...local]) {
      const prev = merged.get(item.name);
      if (!prev || item.updatedAt > prev.updatedAt) {
        merged.set(item.name, { ...item, path: `/uploads/${owner}/${item.name}` });
      }
    }
    const images = [...merged.values()].sort((a, b) => b.updatedAt - a.updatedAt);
    sendJson(res, 200, { scope, images, warning: warning || undefined });
  },

  /** DELETE /api/images — 删除本人图片；管理员可删除共享图片 */
  async 'DELETE /api/images'(req, res, { user }) {
    const { path: target = '' } = await readJson(req);
    const m = String(target).match(/^\/uploads\/([\w.-]+)\/([\w.-]+)$/);
    if (!m) return sendJson(res, 400, { error: '图片路径不合法' });
    const [, owner, name] = m;
    if (owner !== user.id && !(user.role === 'admin' && owner === 'shared')) {
      return sendJson(res, 403, { error: '无权删除该图片' });
    }
    if (!isImage(name)) return sendJson(res, 400, { error: '图片路径不合法' });

    const dir = path.join(UPLOAD_DIR, owner);
    const full = path.join(dir, name);
    if (!full.startsWith(dir + path.sep)) return sendJson(res, 400, { error: '图片路径不合法' });

    let removedRemote = false;
    try {
      removedRemote = await deleteObject(`uploads/${owner}/${name}`);
    } catch (e) {
      return sendJson(res, 502, { error: `RustFS 删除失败：${e.message}` });
    }
    let removedLocal = false;
    try {
      await unlink(full);
      removedLocal = true;
    } catch (e) {
      if (e.code !== 'ENOENT') return sendJson(res, 500, { error: '删除本地文件失败' });
    }
    if (!removedRemote && !removedLocal) return sendJson(res, 404, { error: '图片不存在' });
    if (owner === 'shared') {
      try {
        removeKumaIconReferences(`/uploads/shared/${name}`);
      } catch (e) {
        console.error('[kuma] 清理监控项图标引用失败:', e.message);
      }
    }
    sendJson(res, 200, { ok: true });
  },
};

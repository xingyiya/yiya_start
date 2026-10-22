import { db } from './db.js';
import { starterSharedDoc } from './default-doc.js';
import { sendJson, readJson, now, isValidSharedDoc } from './util.js';

function getRow() {
  let row = db.prepare('SELECT doc, updated_at FROM shared_data WHERE id = 1').get();
  if (!row) {
    const ts = now();
    const doc = JSON.stringify(starterSharedDoc());
    db.prepare('INSERT INTO shared_data (id, doc, updated_at) VALUES (1,?,?)').run(doc, ts);
    row = { doc, updated_at: ts };
  }
  return row;
}

/** 共享站点中出现的全部主机名（用于限制游客的 favicon 抓取范围） */
export function sharedHostSet() {
  const hosts = new Set();
  for (const b of JSON.parse(getRow().doc).bookmarks || []) {
    for (const target of [b.publicUrl, b.intranetUrl, b.url]) {
      if (typeof target !== 'string' || !target) continue;
      try { hosts.add(new URL(target).host); } catch { /* 忽略非法地址 */ }
    }
  }
  return hosts;
}

export const sharedRoutes = {
  /** GET /api/shared — 公开读取共享站点；登录管理员额外获得 canEdit */
  'GET /api/shared'(req, res, { user }) {
    const row = getRow();
    sendJson(res, 200, {
      doc: JSON.parse(row.doc),
      updatedAt: row.updated_at,
      canEdit: user?.role === 'admin',
    });
  },

  /** PUT /api/shared — 管理员全量保存共享文档（乐观并发控制） */
  async 'PUT /api/shared'(req, res, { user }) {
    if (user.role !== 'admin') return sendJson(res, 403, { error: '仅管理员可管理共享站点' });
    const { doc, baseUpdatedAt } = await readJson(req, 8 * 1024 * 1024);
    if (!isValidSharedDoc(doc)) return sendJson(res, 400, { error: '共享数据格式不正确' });

    const row = getRow();
    if (row.updated_at !== baseUpdatedAt) {
      return sendJson(res, 409, { error: 'conflict', doc: JSON.parse(row.doc), updatedAt: row.updated_at });
    }
    const ts = now();
    db.prepare('UPDATE shared_data SET doc = ?, updated_at = ? WHERE id = 1')
      .run(JSON.stringify(doc), ts);
    sendJson(res, 200, { updatedAt: ts });
  },
};

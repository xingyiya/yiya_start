import { db } from './db.js';
import { starterDoc } from './default-doc.js';
import { sendJson, readJson, now, isValidDoc } from './util.js';

function getRow(userId) {
  return db.prepare('SELECT doc, updated_at FROM user_data WHERE user_id = ?').get(userId);
}

export const dataRoutes = {
  /** GET /api/data — 拉取本人数据文档 */
  'GET /api/data'(req, res, { user }) {
    let row = getRow(user.id);
    if (!row) { // 老账号缺数据时兜底
      row = { doc: JSON.stringify(starterDoc()), updated_at: now() };
      db.prepare('INSERT INTO user_data (user_id, doc, updated_at) VALUES (?,?,?)').run(user.id, row.doc, row.updated_at);
    }
    sendJson(res, 200, { doc: JSON.parse(row.doc), updatedAt: row.updated_at });
  },

  /**
   * PUT /api/data — 全量保存（乐观并发控制）
   * body: { doc, baseUpdatedAt }；服务端 updatedAt 与 base 不一致时返回 409 + 最新数据
   */
  async 'PUT /api/data'(req, res, { user }) {
    const { doc, baseUpdatedAt } = await readJson(req, 8 * 1024 * 1024);
    if (!isValidDoc(doc)) return sendJson(res, 400, { error: '数据文档格式不正确' });

    const row = getRow(user.id);
    if (row && row.updated_at !== baseUpdatedAt) {
      return sendJson(res, 409, { error: 'conflict', doc: JSON.parse(row.doc), updatedAt: row.updated_at });
    }
    const ts = now();
    db.prepare(`
      INSERT INTO user_data (user_id, doc, updated_at) VALUES (?,?,?)
      ON CONFLICT(user_id) DO UPDATE SET doc = excluded.doc, updated_at = excluded.updated_at`)
      .run(user.id, JSON.stringify(doc), ts);
    sendJson(res, 200, { updatedAt: ts });
  },

  /** POST /api/data/reset — 恢复初始数据 */
  'POST /api/data/reset'(req, res, { user }) {
    const doc = starterDoc();
    const ts = now();
    db.prepare(`
      INSERT INTO user_data (user_id, doc, updated_at) VALUES (?,?,?)
      ON CONFLICT(user_id) DO UPDATE SET doc = excluded.doc, updated_at = excluded.updated_at`)
      .run(user.id, JSON.stringify(doc), ts);
    sendJson(res, 200, { doc, updatedAt: ts });
  },
};

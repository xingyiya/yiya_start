import { rm } from 'node:fs/promises';
import path from 'node:path';
import { db, UPLOAD_DIR } from './db.js';
import {
  createUser, findUserByName, hashPassword,
  destroyOtherSessions, destroyUserSessions,
} from './auth.js';
import { starterDoc } from './default-doc.js';
import { sendJson, readJson, now } from './util.js';

const USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;
const validPassword = p => typeof p === 'string' && p.length >= 8 && /[a-zA-Z]/.test(p) && /\d/.test(p);
const ROLES = new Set(['admin', 'user']);

function requireAdmin(user, res) {
  if (user.role !== 'admin') {
    sendJson(res, 403, { error: '仅管理员可管理用户' });
    return false;
  }
  return true;
}

function getUser(id) {
  return db.prepare('SELECT id, username, role, disabled, created_at FROM users WHERE id = ?').get(id);
}

const publicUser = row => ({
  id: row.id,
  username: row.username,
  role: row.role,
  disabled: !!row.disabled,
  createdAt: row.created_at,
});

export const adminRoutes = {
  /** GET /api/admin/users — 用户列表 */
  'GET /api/admin/users'(req, res, { user }) {
    if (!requireAdmin(user, res)) return;
    const users = db.prepare(`
      SELECT id, username, role, disabled, created_at FROM users
      ORDER BY created_at, username`).all();
    sendJson(res, 200, { users: users.map(publicUser) });
  },

  /** POST /api/admin/users — 新建用户 */
  async 'POST /api/admin/users'(req, res, { user }) {
    if (!requireAdmin(user, res)) return;
    const { username = '', password = '', role = 'user' } = await readJson(req);
    if (!USERNAME_RE.test(username)) return sendJson(res, 400, { error: '用户名需为 3~20 位字母/数字/下划线' });
    if (!validPassword(password)) return sendJson(res, 400, { error: '密码至少 8 位，且需包含字母和数字' });
    if (!ROLES.has(role)) return sendJson(res, 400, { error: '角色不正确' });
    if (findUserByName(username)) return sendJson(res, 409, { error: '用户名已被占用' });

    const created = createUser(username, password, role);
    db.prepare('INSERT INTO user_data (user_id, doc, updated_at) VALUES (?,?,?)')
      .run(created.id, JSON.stringify(starterDoc()), now());
    sendJson(res, 201, { user: publicUser(getUser(created.id)) });
  },

  /** POST /api/admin/users/update — 修改角色或启用状态 */
  async 'POST /api/admin/users/update'(req, res, { user }) {
    if (!requireAdmin(user, res)) return;
    const { id = '', role, disabled } = await readJson(req);
    const target = getUser(id);
    if (!target) return sendJson(res, 404, { error: '用户不存在' });

    const wantsRole = role !== undefined;
    const wantsDisabled = disabled !== undefined;
    if (!wantsRole && !wantsDisabled) return sendJson(res, 400, { error: '没有需要修改的内容' });
    if (id === user.id) return sendJson(res, 400, { error: '不能修改当前登录账号的角色或状态' });
    if (wantsRole && !ROLES.has(role)) return sendJson(res, 400, { error: '角色不正确' });
    if (wantsDisabled && typeof disabled !== 'boolean') return sendJson(res, 400, { error: '状态不正确' });

    const sets = [];
    const vals = [];
    if (wantsRole) { sets.push('role = ?'); vals.push(role); }
    if (wantsDisabled) { sets.push('disabled = ?'); vals.push(disabled ? 1 : 0); }
    db.prepare(`UPDATE users SET ${sets.join(', ')} WHERE id = ?`).run(...vals, id);
    if (wantsDisabled && disabled) destroyUserSessions(id);
    sendJson(res, 200, { user: publicUser(getUser(id)) });
  },

  /** POST /api/admin/users/password — 管理员重置他人密码 */
  async 'POST /api/admin/users/password'(req, res, { user, token }) {
    if (!requireAdmin(user, res)) return;
    const { id = '', password = '' } = await readJson(req);
    if (!validPassword(password)) return sendJson(res, 400, { error: '密码至少 8 位，且需包含字母和数字' });
    const target = getUser(id);
    if (!target) return sendJson(res, 404, { error: '用户不存在' });

    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(password), id);
    if (id === user.id) destroyOtherSessions(id, token);
    else destroyUserSessions(id);
    sendJson(res, 200, { ok: true });
  },

  /** POST /api/admin/users/delete — 删除用户及其全部数据 */
  async 'POST /api/admin/users/delete'(req, res, { user }) {
    if (!requireAdmin(user, res)) return;
    const { id = '' } = await readJson(req);
    if (id === user.id) return sendJson(res, 400, { error: '不能删除当前登录账号' });
    const target = getUser(id);
    if (!target) return sendJson(res, 404, { error: '用户不存在' });

    db.prepare('DELETE FROM users WHERE id = ?').run(id);
    await rm(path.join(UPLOAD_DIR, id), { recursive: true, force: true }).catch(() => {});
    sendJson(res, 200, { ok: true });
  },
};

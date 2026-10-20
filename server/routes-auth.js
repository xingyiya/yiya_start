import {
  createUser, findUserByName, verifyPassword, createSession, destroySession,
  destroyOtherSessions, hashPassword, loginLockedSeconds, recordLoginFail,
  clearLoginFail, SESSION_COOKIE,
} from './auth.js';
import { db } from './db.js';
import { starterDoc } from './default-doc.js';
import { sendJson, readJson, serializeCookie, now } from './util.js';

const allowRegistration = () => process.env.ALLOW_REGISTRATION !== 'false';
const USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;
const validPassword = p => typeof p === 'string' && p.length >= 8 && /[a-zA-Z]/.test(p) && /\d/.test(p);

function setSessionCookie(res, token, maxAge) {
  res.setHeader('Set-Cookie', serializeCookie(SESSION_COOKIE, token, { maxAge }));
}

export const authRoutes = {
  /** GET /api/auth/config — 登录页需要知道的公开配置 */
  'GET /api/auth/config'(req, res) {
    sendJson(res, 200, { allowRegistration: allowRegistration() });
  },

  /** POST /api/auth/register */
  async 'POST /api/auth/register'(req, res) {
    if (!allowRegistration()) return sendJson(res, 403, { error: '当前未开放注册，请联系管理员' });
    const { username = '', password = '' } = await readJson(req);
    if (!USERNAME_RE.test(username)) return sendJson(res, 400, { error: '用户名需为 3~20 位字母/数字/下划线' });
    if (!validPassword(password)) return sendJson(res, 400, { error: '密码至少 8 位，且需包含字母和数字' });
    if (findUserByName(username)) return sendJson(res, 409, { error: '用户名已被占用' });

    const user = createUser(username, password);
    db.prepare('INSERT INTO user_data (user_id, doc, updated_at) VALUES (?,?,?)')
      .run(user.id, JSON.stringify(starterDoc()), now());
    const { token, maxAge } = createSession(user.id, true);
    setSessionCookie(res, token, maxAge);
    sendJson(res, 201, { user });
  },

  /** POST /api/auth/login */
  async 'POST /api/auth/login'(req, res, { clientKey }) {
    const { username = '', password = '', remember = true } = await readJson(req);
    const key = `${clientKey}|${username}`;
    const locked = loginLockedSeconds(key);
    if (locked > 0) return sendJson(res, 429, { error: `尝试次数过多，请 ${Math.ceil(locked / 60)} 分钟后再试`, retryAfter: locked });

    const user = findUserByName(username);
    if (!user || user.disabled || !verifyPassword(password, user.password_hash)) {
      recordLoginFail(key);
      return sendJson(res, 401, { error: '用户名或密码错误' });
    }
    clearLoginFail(key);
    const { token, maxAge } = createSession(user.id, !!remember);
    setSessionCookie(res, token, maxAge);
    sendJson(res, 200, { user: { id: user.id, username: user.username, role: user.role } });
  },

  /** POST /api/auth/logout */
  'POST /api/auth/logout'(req, res, { token }) {
    destroySession(token);
    res.setHeader('Set-Cookie', serializeCookie(SESSION_COOKIE, '', { maxAge: 0 }));
    sendJson(res, 200, { ok: true });
  },

  /** GET /api/auth/me */
  'GET /api/auth/me'(req, res, { user }) {
    sendJson(res, 200, { user });
  },

  /** POST /api/auth/password — 修改密码（其他设备会话全部失效） */
  async 'POST /api/auth/password'(req, res, { user, token }) {
    const { oldPassword = '', newPassword = '' } = await readJson(req);
    const row = findUserByName(user.username);
    if (!verifyPassword(oldPassword, row.password_hash)) return sendJson(res, 400, { error: '当前密码错误' });
    if (!validPassword(newPassword)) return sendJson(res, 400, { error: '新密码至少 8 位，且需包含字母和数字' });
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), user.id);
    destroyOtherSessions(user.id, token);
    sendJson(res, 200, { ok: true });
  },
};

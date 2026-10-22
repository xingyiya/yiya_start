import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';
import { db } from './db.js';
import { uid, now } from './util.js';

/* ================= 密码（scrypt 加盐哈希） ================= */
const SCRYPT = { N: 16384, r: 8, p: 1 };

export function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64, SCRYPT);
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(password, stored) {
  try {
    const [, N, r, p, saltB64, hashB64] = stored.split('$');
    const hash = scryptSync(password, Buffer.from(saltB64, 'base64'), 64, { N: +N, r: +r, p: +p });
    return timingSafeEqual(hash, Buffer.from(hashB64, 'base64'));
  } catch {
    return false;
  }
}

/* ================= 会话 ================= */
const DAY = 86400e3;
export const SESSION_COOKIE = 'yiya_token';

export function createSession(userId, remember) {
  const token = randomBytes(32).toString('base64url');
  const maxAge = (remember ? 30 : 1) * DAY;
  db.prepare('INSERT INTO sessions (token, user_id, expires_at, created_at) VALUES (?,?,?,?)')
    .run(token, userId, now() + maxAge, now());
  return { token, maxAge };
}

export function getSessionUser(token) {
  if (!token) return null;
  const row = db.prepare(`
    SELECT u.id, u.username, u.role, u.disabled, s.expires_at
    FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`).get(token);
  if (!row || row.disabled || row.expires_at < now()) return null;
  return { id: row.id, username: row.username, role: row.role };
}

export function destroySession(token) {
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

/** 使用户除 currentToken 外的全部会话失效（改密后调用） */
export function destroyOtherSessions(userId, currentToken) {
  db.prepare('DELETE FROM sessions WHERE user_id = ? AND token != ?').run(userId, currentToken);
}

/** 使用户全部会话失效（禁用/删除用户、管理员重置密码时调用） */
export function destroyUserSessions(userId) {
  db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
}

/* ================= 登录限流（5 次失败锁 10 分钟） ================= */
const attempts = new Map(); // key -> { count, lockUntil }
const LOCK_AFTER = 5;
const LOCK_MS = 10 * 60e3;

/** 返回剩余锁定秒数；0 表示未锁定 */
export function loginLockedSeconds(key) {
  const rec = attempts.get(key);
  if (rec?.lockUntil > now()) return Math.ceil((rec.lockUntil - now()) / 1000);
  return 0;
}

export function recordLoginFail(key) {
  const rec = attempts.get(key) || { count: 0, lockUntil: 0 };
  rec.count += 1;
  if (rec.count >= LOCK_AFTER) {
    rec.lockUntil = now() + LOCK_MS;
    rec.count = 0;
  }
  attempts.set(key, rec);
}

export function clearLoginFail(key) {
  attempts.delete(key);
}

/* ================= 用户 ================= */
export function createUser(username, password, role = '') {
  const id = uid('u_');
  const count = db.prepare('SELECT COUNT(*) AS c FROM users').get().c;
  const finalRole = role === 'admin' || role === 'user' ? role : (count === 0 ? 'admin' : 'user');
  db.prepare('INSERT INTO users (id, username, password_hash, role, created_at) VALUES (?,?,?,?,?)')
    .run(id, username, hashPassword(password), finalRole, now());
  return { id, username, role: finalRole };
}

export function findUserByName(username) {
  return db.prepare('SELECT * FROM users WHERE username = ?').get(username);
}

import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';

/** 数据目录：默认 ./data，可用环境变量 DATA_DIR 覆盖 */
export const DATA_DIR = path.resolve(process.env.DATA_DIR || 'data');
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
export const FAVICON_DIR = path.join(DATA_DIR, 'favicons');
for (const dir of [DATA_DIR, UPLOAD_DIR, FAVICON_DIR]) mkdirSync(dir, { recursive: true });

export const db = new DatabaseSync(path.join(DATA_DIR, 'yiya.db'));

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'user',   -- admin | user
  disabled      INTEGER NOT NULL DEFAULT 0,
  created_at    INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token      TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

-- 每个账号一份数据文档（JSON）
CREATE TABLE IF NOT EXISTS user_data (
  user_id    TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  doc        TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

-- 共享站点文档（全局唯一，仅管理员可写）
CREATE TABLE IF NOT EXISTS shared_data (
  id         INTEGER PRIMARY KEY CHECK (id = 1),
  doc        TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

-- favicon 磁盘缓存
CREATE TABLE IF NOT EXISTS favicons (
  host       TEXT PRIMARY KEY,
  file       TEXT,                 -- 缓存文件名；NULL 表示上次抓取失败
  fetched_at INTEGER NOT NULL
);

-- 全局应用配置（如 RustFS 对象存储）
CREATE TABLE IF NOT EXISTS app_settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`);

/** 定期清理过期会话 */
export function gcSessions() {
  db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
}

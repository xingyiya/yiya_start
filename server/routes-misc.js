import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { db, UPLOAD_DIR, FAVICON_DIR } from './db.js';
import { sendJson, readJson, uid, now } from './util.js';

const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', ico: 'image/x-icon' };
const FAVICON_TTL = 7 * 86400e3;      // 缓存 7 天
const FAVICON_FAIL_TTL = 86400e3;     // 失败结果缓存 1 天
const UPLOAD_LIMIT = 8 * 1024 * 1024; // 上传限制 8MB（base64 前）

function extOf(filename = '') {
  const m = filename.toLowerCase().match(/\.([a-z0-9]+)$/);
  return m ? m[1] : '';
}

/* ================= favicon 代理 ================= */

/** 从缓存或源站获取 favicon；返回 { file } 或 null */
async function resolveFavicon(target) {
  let url;
  try { url = new URL(target); } catch { return null; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  const host = url.host; // 含端口，内网地址各自独立缓存

  const cached = db.prepare('SELECT file, fetched_at FROM favicons WHERE host = ?').get(host);
  if (cached) {
    const ttl = cached.file ? FAVICON_TTL : FAVICON_FAIL_TTL;
    if (now() - cached.fetched_at < ttl) {
      return cached.file && existsSync(path.join(FAVICON_DIR, cached.file)) ? { file: cached.file } : null;
    }
  }

  // 抓取 <scheme>://<host>/favicon.ico（内网地址同样可行：服务器与目标在同一网络即可）
  let file = null;
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 5000);
    const resp = await fetch(`${url.protocol}//${host}/favicon.ico`, { signal: ctrl.signal, redirect: 'follow' });
    clearTimeout(timer);
    if (resp.ok) {
      const type = (resp.headers.get('content-type') || '').split(';')[0];
      const buf = Buffer.from(await resp.arrayBuffer());
      if (buf.length > 0 && buf.length <= 1024 * 1024 && (type.startsWith('image/') || type === 'application/octet-stream')) {
        const ext = type.includes('png') ? 'png' : type.includes('svg') ? 'svg' : type.includes('jpeg') ? 'jpg' : type.includes('gif') ? 'gif' : 'ico';
        file = createHash('sha256').update(host).digest('hex').slice(0, 24) + '.' + ext;
        await writeFile(path.join(FAVICON_DIR, file), buf);
      }
    }
  } catch { /* 网络不可达等，按失败缓存 */ }

  db.prepare(`
    INSERT INTO favicons (host, file, fetched_at) VALUES (?,?,?)
    ON CONFLICT(host) DO UPDATE SET file = excluded.file, fetched_at = excluded.fetched_at`)
    .run(host, file, now());
  return file ? { file } : null;
}

export const miscRoutes = {
  /** GET /api/favicon?url=<目标网址> — 返回图标图片，失败 404（前端回退字母图标） */
  async 'GET /api/favicon'(req, res, { query }) {
    const target = query.get('url') || '';
    const hit = await resolveFavicon(target);
    if (!hit) return sendJson(res, 404, { error: 'no favicon' });
    const ext = extOf(hit.file);
    const buf = await readFile(path.join(FAVICON_DIR, hit.file));
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': buf.length,
      'Cache-Control': 'public, max-age=604800',
    });
    res.end(buf);
  },

  /** POST /api/upload — { kind, filename, dataBase64(dataURL) } → { path } */
  async 'POST /api/upload'(req, res, { user }) {
    const { kind, filename = '', dataBase64 = '' } = await readJson(req, 12 * 1024 * 1024);
    if (kind !== 'background' && kind !== 'icon') return sendJson(res, 400, { error: '不支持的上传类型' });
    const m = dataBase64.match(/^data:image\/(png|jpe?g|webp|gif);base64,(.+)$/s);
    if (!m) return sendJson(res, 400, { error: '仅支持 png/jpg/webp/gif 图片' });
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > UPLOAD_LIMIT) return sendJson(res, 413, { error: '图片超过 8MB，请压缩后再试' });

    const dir = path.join(UPLOAD_DIR, user.id);
    const file = uid('up_') + '.' + (m[1] === 'jpeg' ? 'jpg' : m[1]);
    const { mkdir } = await import('node:fs/promises');
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, file), buf);
    sendJson(res, 201, { path: `/uploads/${user.id}/${file}` });
  },

  /** GET /uploads/<userId>/<file> — 仅本人可访问（路径防穿越） */
  async 'GET /uploads/*'(req, res, { user, pathname }) {
    const rel = pathname.slice('/uploads/'.length);
    const parts = rel.split('/');
    if (parts.length !== 2 || parts[0] !== user.id) return sendJson(res, 403, { error: '无权访问' });
    const [uidPart, file] = parts;
    if (!/^[\w.-]+$/.test(uidPart) || !/^[\w.-]+$/.test(file)) return sendJson(res, 400, { error: '非法路径' });
    const full = path.join(UPLOAD_DIR, uidPart, file);
    if (!existsSync(full)) return sendJson(res, 404, { error: '文件不存在' });
    const ext = extOf(file);
    const buf = await readFile(full);
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': buf.length,
      'Cache-Control': 'private, max-age=31536000, immutable',
    });
    res.end(buf);
  },
};

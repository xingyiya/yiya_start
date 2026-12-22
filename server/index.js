import http from 'node:http';
import { existsSync, statSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { authRoutes } from './routes-auth.js';
import { dataRoutes } from './routes-data.js';
import { adminRoutes } from './routes-admin.js';
import { sharedRoutes } from './routes-shared.js';
import { storageRoutes } from './routes-storage.js';
import { imageRoutes } from './routes-images.js';
import { miscRoutes } from './routes-misc.js';
import { kumaRoutes } from './routes-kuma.js';
import { getSessionUser, SESSION_COOKIE } from './auth.js';
import { gcSessions } from './db.js';
import { sendJson, parseCookies } from './util.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const WEB_DIR = path.join(__dirname, '..', 'web');
const PORT = Number(process.env.PORT || 3000);
const HOST = process.env.HOST || '0.0.0.0';

const routes = { ...authRoutes, ...dataRoutes, ...adminRoutes, ...sharedRoutes, ...storageRoutes, ...imageRoutes, ...miscRoutes, ...kumaRoutes };
const PUBLIC_ROUTES = new Set([
  'POST /api/auth/login', 'POST /api/auth/register', 'GET /api/auth/config',
  'GET /api/shared', 'GET /api/favicon',
]);

const MIME = {
  html: 'text/html; charset=utf-8', css: 'text/css; charset=utf-8', js: 'text/javascript; charset=utf-8',
  json: 'application/json; charset=utf-8', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg',
  jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', ico: 'image/x-icon',
  woff2: 'font/woff2', map: 'application/json',
};

function setSecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
}

/** 静态文件（web/ 目录），默认 index.html */
async function serveStatic(req, res, pathname) {
  let rel = decodeURIComponent(pathname === '/' ? '/index.html' : pathname);
  const full = path.normalize(path.join(WEB_DIR, rel));
  if (!full.startsWith(WEB_DIR) || !existsSync(full) || !statSync(full).isFile()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('404 Not Found');
  }
  const ext = path.extname(full).slice(1).toLowerCase();
  const buf = await readFile(full);
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': buf.length,
    'Cache-Control': ext === 'html' ? 'no-cache' : 'no-cache', // 开发期不缓存，上线可调整
  });
  res.end(buf);
}

const server = http.createServer(async (req, res) => {
  setSecurityHeaders(res);
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = url.pathname;
  const routeKey = `${req.method} ${pathname}`;
  // 通配路由（如 GET /uploads/* 匹配 /uploads/<userId>/<file>）
  const handler = routes[routeKey] || routes[`${req.method} /${pathname.split('/')[1]}/*`];

  try {
    if (handler) {
      const cookies = parseCookies(req);
      const token = cookies[SESSION_COOKIE];
      const user = getSessionUser(token);
      // 共享站点的图标资源对所有访客公开
      const isPublicUpload = req.method === 'GET' && pathname.startsWith('/uploads/shared/');
      if (!PUBLIC_ROUTES.has(routeKey) && !isPublicUpload && !user) {
        return sendJson(res, 401, { error: '未登录或会话已过期' });
      }
      const ctx = { user, token, query: url.searchParams, pathname, clientKey: req.socket.remoteAddress || 'unknown' };
      return await handler(req, res, ctx);
    }
    if (pathname.startsWith('/api/')) return sendJson(res, 404, { error: '接口不存在' });
    if (req.method === 'GET') return await serveStatic(req, res, pathname);
    sendJson(res, 405, { error: 'Method Not Allowed' });
  } catch (err) {
    const status = err.status || 500;
    if (status >= 500) console.error(`[${routeKey}]`, err);
    if (!res.headersSent) sendJson(res, status, { error: status >= 500 ? '服务器内部错误' : err.message });
    else res.end();
  }
});

gcSessions();
setInterval(gcSessions, 3600e3).unref();

server.listen(PORT, HOST, () => {
  console.log(`yiya_start 已启动: http://localhost:${PORT}`);
  console.log(`注册开关: ${process.env.ALLOW_REGISTRATION === 'false' ? '关闭' : '开放'}（ALLOW_REGISTRATION 控制）`);
});

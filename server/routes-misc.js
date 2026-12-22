import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { db, UPLOAD_DIR, FAVICON_DIR } from './db.js';
import { sharedHostSet } from './routes-shared.js';
import { storageWritable, storageReadable, putObject, getObject } from './storage.js';
import { sendJson, readJson, uid, now } from './util.js';

const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', svg: 'image/svg+xml', ico: 'image/x-icon' };
const FAVICON_TTL = 7 * 86400e3;      // 成功结果缓存 7 天
const FAVICON_FAIL_TTL = 3600e3;      // 失败结果只缓存 1 小时（瞬时故障可快速自愈）
const UPLOAD_LIMIT = 8 * 1024 * 1024; // 上传限制 8MB（base64 前）
const ICON_MAX = 1024 * 1024;         // 图标最大 1MB
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
// 部分 SPA / 后台系统不写 <link rel="icon">，而是由 JS 注入或放在常见静态路径
const COMMON_ICON_PATHS = ['/favicon.png', '/favicon.svg', '/apple-touch-icon.png', '/public/favicon.png', '/assets/favicon.png', '/static/favicon.png'];
// 缓存键版本：抓取策略升级后强制重新尝试，避免旧的失败缓存影响
const FAVICON_CACHE_VERSION = 'v2:';
const faviconInflight = new Map(); // 同一 host 的抓取只跑一份，key 与缓存键相同

function extOf(filename = '') {
  const m = filename.toLowerCase().match(/\.([a-z0-9]+)$/);
  return m ? m[1] : '';
}

/* ================= favicon 代理 ================= */

/** 按魔数识别图片类型（不信任 Content-Type，很多站点配置错误） */
function sniffImage(buf) {
  if (buf.length >= 4 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length >= 6 && (buf.toString('ascii', 0, 6) === 'GIF87a' || buf.toString('ascii', 0, 6) === 'GIF89a')) return 'gif';
  if (buf.length >= 4 && buf.readUInt32BE(0) === 0x00000100) return 'ico';
  if (buf.length >= 12 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  const head = buf.toString('utf8', 0, 256).trimStart().toLowerCase();
  if (head.startsWith('<svg') || (head.startsWith('<?xml') && head.includes('<svg'))) return 'svg';
  return null;
}

/** 抓取一个 URL 并校验为图片，返回 { buf, ext } 或 null */
async function tryFetchImage(target, timeoutMs = 5000) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const resp = await fetch(target, { signal: ctrl.signal, redirect: 'follow', headers: { 'User-Agent': UA } });
    clearTimeout(timer);
    if (!resp.ok) return null;
    const buf = Buffer.from(await resp.arrayBuffer());
    if (buf.length === 0 || buf.length > ICON_MAX) return null;
    const ext = sniffImage(buf);
    if (!ext) return null;
    return { buf, ext };
  } catch (e) {
    if (process.env.FAVICON_DEBUG) console.log('[favicon] tryFetchImage 异常:', target, e.name, e.message, e.cause?.code || '');
    return null;
  }
}

/** 抓取页面 HTML（最多读取 512KB），用于解析 <link rel="icon"> */
async function tryFetchHtml(target, timeoutMs = 6000) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const resp = await fetch(target, { signal: ctrl.signal, redirect: 'follow', headers: { 'User-Agent': UA, 'Accept': 'text/html,application/xhtml+xml' } });
    if (!resp.ok) { clearTimeout(timer); return null; }
    const type = resp.headers.get('content-type') || '';
    if (type && !type.includes('html') && !type.includes('xml')) { clearTimeout(timer); return null; }
    const reader = resp.body.getReader();
    const chunks = [];
    let size = 0;
    while (size < 512 * 1024) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.length;
    }
    clearTimeout(timer);
    try { await reader.cancel(); } catch { /* 忽略 */ }
    return Buffer.concat(chunks).toString('utf8');
  } catch (e) {
    if (process.env.FAVICON_DEBUG) console.log('[favicon] tryFetchHtml 异常:', e.name, e.message, e.cause?.code || '', e.cause?.message || '');
    return null;
  }
}

/** 从 HTML 中提取候选图标地址（按优先级排序） */
function extractIconCandidates(html, pageUrl) {
  const candidates = [];
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const tag = m[0];
    const rel = (tag.match(/rel\s*=\s*["']([^"']+)["']/i)?.[1] || '').toLowerCase();
    if (!/(^|\s)(shortcut\s+)?icon(\s|$)/.test(rel) && !rel.includes('apple-touch-icon')) continue;
    const href = tag.match(/href\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!href || href.startsWith('data:') || href.startsWith('javascript:')) continue;
    let abs;
    try { abs = new URL(href, pageUrl).href; } catch { continue; }
    // 优先级：标准 icon 的 svg > 标准 icon 其他 > apple-touch-icon
    const score = rel.includes('apple-touch-icon') ? 2 : abs.endsWith('.svg') ? 0 : 1;
    candidates.push({ abs, score });
  }
  return candidates.sort((a, b) => a.score - b.score).map(c => c.abs);
}

/** 抓取文本资源（如 web app manifest），限制大小 */
async function tryFetchText(target, timeoutMs = 4000) {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const resp = await fetch(target, {
      signal: ctrl.signal,
      redirect: 'follow',
      headers: { 'User-Agent': UA, 'Accept': 'application/manifest+json, application/json, */*' },
    });
    clearTimeout(timer);
    if (!resp.ok) return null;
    const buf = Buffer.from(await resp.arrayBuffer());
    if (!buf.length || buf.length > 512 * 1024) return null;
    return buf.toString('utf8');
  } catch {
    return null;
  }
}

/** 从 web app manifest 中提取图标地址 */
async function manifestIconCandidates(html, pageUrl) {
  const manifestTag = [...html.matchAll(/<link\b[^>]*>/gi)]
    .map(m => m[0])
    .find(tag => /rel\s*=\s*["'][^"']*\bmanifest\b/i.test(tag));
  const href = manifestTag?.match(/href\s*=\s*["']([^"']+)["']/i)?.[1];
  if (!href) return [];

  let manifestUrl;
  try { manifestUrl = new URL(href, pageUrl).href; } catch { return []; }
  const text = await tryFetchText(manifestUrl);
  if (!text) return [];

  let json;
  try { json = JSON.parse(text); } catch { return []; }
  return (Array.isArray(json.icons) ? json.icons : [])
    .filter(icon => icon && typeof icon.src === 'string' && !icon.src.startsWith('data:'))
    .map(icon => { try { return new URL(icon.src, manifestUrl).href; } catch { return null; } })
    .filter(Boolean);
}

/** 读取 favicon 缓存状态：fresh（可用）/ stale（过期但文件还在）/ failed（失败且未过期）/ miss / invalid */
function faviconCacheState(target) {
  let url;
  try { url = new URL(target); } catch { return { state: 'invalid' }; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return { state: 'invalid' };
  const cacheKey = FAVICON_CACHE_VERSION + url.host; // host 含端口，内网地址各自独立缓存
  const cached = db.prepare('SELECT file, fetched_at FROM favicons WHERE host = ?').get(cacheKey);
  if (!cached) return { state: 'miss', cacheKey };
  if (!cached.file) return { state: now() - cached.fetched_at < FAVICON_FAIL_TTL ? 'failed' : 'miss', cacheKey };
  if (!existsSync(path.join(FAVICON_DIR, cached.file))) return { state: 'miss', cacheKey };
  return { state: now() - cached.fetched_at < FAVICON_TTL ? 'fresh' : 'stale', cacheKey, file: cached.file };
}

/** 从缓存或源站获取 favicon；返回 { file } 或 null */
async function resolveFavicon(target, { refresh = false } = {}) {
  let url;
  try { url = new URL(target); } catch { return null; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  const cacheKey = FAVICON_CACHE_VERSION + url.host;

  // 并发请求/后台重试命中同一 host 时共享同一次抓取，避免重复外发
  const inflight = faviconInflight.get(cacheKey);
  if (inflight) return inflight;

  const task = resolveFaviconUncached(target, { refresh });
  faviconInflight.set(cacheKey, task);
  try {
    return await task;
  } finally {
    if (faviconInflight.get(cacheKey) === task) faviconInflight.delete(cacheKey);
  }
}

/** 从缓存或源站获取 favicon（不做并发合并）；返回 { file } 或 null */
async function resolveFaviconUncached(target, { refresh = false } = {}) {
  let url;
  try { url = new URL(target); } catch { return null; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  const host = url.host; // 含端口，内网地址各自独立缓存
  const cacheKey = FAVICON_CACHE_VERSION + host;

  if (!refresh) {
    const cached = db.prepare('SELECT file, fetched_at FROM favicons WHERE host = ?').get(cacheKey);
    if (cached) {
      const ttl = cached.file ? FAVICON_TTL : FAVICON_FAIL_TTL;
      if (now() - cached.fetched_at < ttl) {
        return cached.file && existsSync(path.join(FAVICON_DIR, cached.file)) ? { file: cached.file } : null;
      }
    }
  }

  // 第 1 步：尝试站点根目录 /favicon.ico
  let hit = await tryFetchImage(`${url.protocol}//${host}/favicon.ico`);
  if (process.env.FAVICON_DEBUG) console.log(`[favicon] ${host} step1(ico):`, hit ? 'OK' : 'fail');

  // 第 2 步：抓取首页 HTML，解析 <link rel="icon"> / apple-touch-icon，再尝试 manifest 图标
  if (!hit) {
    const pageUrl = `${url.protocol}//${host}/`;
    const html = await tryFetchHtml(pageUrl);
    if (process.env.FAVICON_DEBUG) console.log(`[favicon] ${host} step2(html):`, html ? html.length + ' chars' : 'fail');
    if (html) {
      let candidates = extractIconCandidates(html, pageUrl);
      if (process.env.FAVICON_DEBUG) console.log(`[favicon] ${host} candidates:`, candidates);
      for (const candidate of candidates) {
        hit = await tryFetchImage(candidate);
        if (process.env.FAVICON_DEBUG) console.log(`[favicon] ${host} try ${candidate}:`, hit ? 'OK' : 'fail');
        if (hit) break;
      }

      if (!hit) {
        candidates = await manifestIconCandidates(html, pageUrl);
        if (process.env.FAVICON_DEBUG) console.log(`[favicon] ${host} manifest candidates:`, candidates);
        for (const candidate of candidates) {
          hit = await tryFetchImage(candidate);
          if (process.env.FAVICON_DEBUG) console.log(`[favicon] ${host} try ${candidate}:`, hit ? 'OK' : 'fail');
          if (hit) break;
        }
      }
    }
  }

  // 第 3 步：常见静态路径兜底（部分后台/SPA 的图标由 JS 动态注入）
  if (!hit) {
    for (const iconPath of COMMON_ICON_PATHS) {
      hit = await tryFetchImage(`${url.protocol}//${host}${iconPath}`, 2500);
      if (process.env.FAVICON_DEBUG) console.log(`[favicon] ${host} common ${iconPath}:`, hit ? 'OK' : 'fail');
      if (hit) break;
    }
  }

  // 第 4 步（可选）：第三方镜像兜底。部分站点（如 B 站）用 WAF 拦截服务器直连，
  // 可通过环境变量 FAVICON_MIRROR 配置镜像模板（%s 为域名占位符），
  // 如 FAVICON_MIRROR="https://api.iowen.cn/favicon/%s.png"
  if (!hit && process.env.FAVICON_MIRROR) {
    hit = await tryFetchImage(process.env.FAVICON_MIRROR.replace('%s', host));
    if (process.env.FAVICON_DEBUG) console.log(`[favicon] ${host} step4(mirror):`, hit ? 'OK' : 'fail');
  }

  let file = null;
  if (hit) {
    file = createHash('sha256').update(`${cacheKey}|${hit.ext}`).digest('hex').slice(0, 24) + '.' + hit.ext;
    await writeFile(path.join(FAVICON_DIR, file), hit.buf);
  }
  db.prepare(`
    INSERT INTO favicons (host, file, fetched_at) VALUES (?,?,?)
    ON CONFLICT(host) DO UPDATE SET file = excluded.file, fetched_at = excluded.fetched_at`)
    .run(cacheKey, file, now());
  return file ? { file } : null;
}

/**
 * 后台抓取 favicon 并按候选顺序回退（不阻塞页面请求）。
 * 成功即止；失败结果会写入缓存，由后续访问或前端重试继续尝试下一个候选。
 */
async function resolveFaviconInBackground(targets) {
  for (const target of targets) {
    const state = faviconCacheState(target);
    if (state.state === 'fresh' || state.state === 'failed' || state.state === 'invalid') continue;
    try {
      const hit = await resolveFavicon(target);
      if (hit) return;
    } catch { /* 单个候选异常不影响后续候选 */ }
  }
}

/** 后台调度 favicon 抓取，不向调用方暴露 Promise */
function prefetchFavicon(targets) {
  void resolveFaviconInBackground(targets).catch(() => {});
}

/** 把缓存文件作为图片响应返回（浏览器缓存 7 天） */
async function sendFavicon(res, file) {
  const ext = extOf(file);
  const buf = await readFile(path.join(FAVICON_DIR, file));
  res.writeHead(200, {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': buf.length,
    'Cache-Control': 'public, max-age=604800',
  });
  res.end(buf);
}

export const miscRoutes = {
  /**
   * GET /api/favicon?url=<目标网址>[&url=<备用网址>][&refresh=1]
   * 命中缓存立即返回；未命中时立即 404 并由后台抓取回填缓存（页面加载不被外部抓取拖住）。
   * refresh=1 是登录用户的手动刷新动作，保持同步等待抓取结果。
   */
  async 'GET /api/favicon'(req, res, { query, user }) {
    const targets = query.getAll('url').filter(Boolean).slice(0, 4);
    if (!targets.length) return sendJson(res, 404, { error: 'no favicon' }, { 'Cache-Control': 'no-store' });
    const refresh = query.get('refresh') === '1' && !!user;
    // 未登录访客只允许抓取共享站点中出现过的主机，避免公开的抓取接口被用于探测内网
    let finalTargets = targets;
    if (!user) {
      const sharedHosts = sharedHostSet();
      finalTargets = targets.filter(target => {
        try { return sharedHosts.has(new URL(target).host); } catch { return false; }
      });
      if (!finalTargets.length) return sendJson(res, 404, { error: 'no favicon' }, { 'Cache-Control': 'no-store' });
    }

    // 手动刷新需要同步等结果，前端「使用自动图标」按钮依赖它
    if (refresh) {
      for (const target of finalTargets) {
        const hit = await resolveFavicon(target, { refresh: true });
        if (hit) return sendFavicon(res, hit.file);
      }
      return sendJson(res, 404, { error: 'no favicon' }, { 'Cache-Control': 'no-store' });
    }

    // 有可用缓存立即返回；已过期但有旧图的先回旧图，同时触发后台刷新
    for (const target of finalTargets) {
      const state = faviconCacheState(target);
      if (state.state === 'fresh') return sendFavicon(res, state.file);
      if (state.state === 'stale') {
        prefetchFavicon([target]);
        return sendFavicon(res, state.file);
      }
    }

    // 没有可用缓存：不等待外部抓取，立即返回 404，后台按候选顺序抓取并回填缓存
    prefetchFavicon(finalTargets);
    return sendJson(res, 404, { error: 'no favicon' }, { 'Cache-Control': 'no-store' });
  },

  /**
   * POST /api/upload — { kind, filename, dataBase64(dataURL), shared? } → { path }
   * shared=true 时仅管理员可用，文件存入 shared 目录并对所有访客公开（用于共享站点图标）
   */
  async 'POST /api/upload'(req, res, { user }) {
    const { kind, filename = '', dataBase64 = '', shared = false } = await readJson(req, 12 * 1024 * 1024);
    if (kind !== 'background' && kind !== 'icon' && kind !== 'avatar') return sendJson(res, 400, { error: '不支持的上传类型' });
    if (shared && user.role !== 'admin') return sendJson(res, 403, { error: '仅管理员可上传共享图标' });
    const m = dataBase64.match(/^data:image\/(png|jpe?g|webp|gif);base64,(.+)$/s);
    if (!m) return sendJson(res, 400, { error: '仅支持 png/jpg/webp/gif 图片' });
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > UPLOAD_LIMIT) return sendJson(res, 413, { error: '图片超过 8MB，请压缩后再试' });

    const owner = shared ? 'shared' : user.id;
    const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
    const file = uid('up_') + '.' + ext;
    const relPath = `${owner}/${file}`;
    if (storageWritable()) {
      try {
        await putObject(`uploads/${relPath}`, buf, MIME[ext] || 'application/octet-stream');
      } catch (e) {
        console.error('[storage] 上传失败:', `uploads/${relPath}`, e.message);
        return sendJson(res, 502, { error: e.message });
      }
      return sendJson(res, 201, { path: `/uploads/${relPath}`, storage: 'rustfs' });
    }

    const dir = path.join(UPLOAD_DIR, owner);
    const { mkdir } = await import('node:fs/promises');
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, file), buf);
    sendJson(res, 201, { path: `/uploads/${relPath}`, storage: 'local' });
  },

  /** GET /uploads/<userId>/<file> — 本人可访问；/uploads/shared/* 对所有访客公开（路径防穿越） */
  async 'GET /uploads/*'(req, res, { user, pathname }) {
    const rel = pathname.slice('/uploads/'.length);
    const parts = rel.split('/');
    if (parts.length !== 2) return sendJson(res, 403, { error: '无权访问' });
    const [uidPart, file] = parts;
    const isShared = uidPart === 'shared';
    if (!isShared && (!user || uidPart !== user.id)) return sendJson(res, 403, { error: '无权访问' });
    if (!/^[\w.-]+$/.test(uidPart) || !/^[\w.-]+$/.test(file)) return sendJson(res, 400, { error: '非法路径' });
    const ext = extOf(file);
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': isShared ? 'public, max-age=31536000, immutable' : 'private, max-age=31536000, immutable',
    };

    // 本地旧文件优先；未命中再回源 RustFS
    const full = path.join(UPLOAD_DIR, uidPart, file);
    if (existsSync(full)) {
      const buf = await readFile(full);
      res.writeHead(200, { ...headers, 'Content-Length': buf.length });
      res.end(buf);
      return;
    }
    if (storageReadable()) {
      try {
        const obj = await getObject(`uploads/${uidPart}/${file}`);
        if (obj) {
          res.writeHead(200, {
            ...headers,
            'Content-Type': obj.contentType || headers['Content-Type'],
            'Content-Length': obj.buf.length,
          });
          res.end(obj.buf);
          return;
        }
      } catch (e) {
        console.error('[storage] 读取对象失败:', `uploads/${uidPart}/${file}`, e.message);
      }
    }
    sendJson(res, 404, { error: '文件不存在' });
  },
};

import { randomBytes } from 'node:crypto';

export const uid = (p = '') => p + randomBytes(8).toString('hex');
export const now = () => Date.now();

/** 发送 JSON 响应 */
export function sendJson(res, status, obj, headers = {}) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    ...headers,
  });
  res.end(body);
}

/** 读取请求体（带大小限制） */
export function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', c => {
      size += c.length;
      if (size > limit) {
        reject(Object.assign(new Error('请求体过大'), { status: 413 }));
        req.destroy();
      } else {
        chunks.push(c);
      }
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

/** 读取 JSON 请求体 */
export async function readJson(req, limit = 2 * 1024 * 1024) {
  const buf = await readBody(req, limit);
  try {
    return JSON.parse(buf.toString('utf8') || '{}');
  } catch {
    throw Object.assign(new Error('请求体不是合法 JSON'), { status: 400 });
  }
}

/** 解析 Cookie */
export function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

/** 序列化 Cookie */
export function serializeCookie(name, value, { maxAge, httpOnly = true } = {}) {
  const parts = [`${name}=${encodeURIComponent(value)}`, 'Path=/', 'SameSite=Strict'];
  if (httpOnly) parts.push('HttpOnly');
  if (maxAge != null) parts.push(`Max-Age=${Math.floor(maxAge / 1000)}`);
  return parts.join('; ');
}

/** 校验数据文档结构（宽容模式：只保证关键字段类型正确） */
export function isValidDoc(doc) {
  return doc
    && typeof doc === 'object'
    && typeof doc.version === 'number'
    && doc.settings && typeof doc.settings === 'object'
    && Array.isArray(doc.groups)
    && Array.isArray(doc.bookmarks)
    && Array.isArray(doc.engines);
}

/** 校验共享站点文档结构（只含分组与网址） */
export function isValidSharedDoc(doc) {
  return doc
    && typeof doc === 'object'
    && Array.isArray(doc.groups)
    && Array.isArray(doc.bookmarks);
}

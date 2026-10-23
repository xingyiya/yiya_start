import { createHash, createHmac } from 'node:crypto';
import { db } from './db.js';

/** RustFS / S3 兼容对象存储：配置存 app_settings，私有桶由服务端代理读写 */
const SETTING_KEY = 'object_storage';
const DEFAULTS = {
  enabled: false,
  endpoint: '',
  region: 'us-east-1',
  bucket: '',
  accessKey: '',
  secretKey: '',
  pathStyle: true,
};
const REQUEST_TIMEOUT = 30000;
const UPLOAD_TIMEOUT = 120000; // 公网上传大图需要更长时间

export function getStorageConfig() {
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(SETTING_KEY);
  if (!row) return { ...DEFAULTS };
  try {
    return { ...DEFAULTS, ...JSON.parse(row.value) };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveStorageConfig(cfg) {
  db.prepare(`
    INSERT INTO app_settings (key, value) VALUES (?,?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value`)
    .run(SETTING_KEY, JSON.stringify(cfg));
  return cfg;
}

const complete = cfg => !!(cfg.endpoint && cfg.bucket && cfg.accessKey && cfg.secretKey);

/** 配置完整即可读取（关闭启用后仍能读回已上传的 RustFS 文件） */
export const storageReadable = (cfg = getStorageConfig()) => complete(cfg);

/** 仅启用且配置完整时，新上传写入 RustFS */
export const storageWritable = (cfg = getStorageConfig()) => !!cfg.enabled && complete(cfg);

export function publicStorageConfig(cfg = getStorageConfig()) {
  const { secretKey, ...rest } = cfg;
  return { ...rest, hasSecret: !!secretKey };
}

/* ================= SigV4 ================= */

const sha256Hex = data => createHash('sha256').update(data).digest('hex');
const hmac = (key, data) => createHmac('sha256', key).update(data).digest();

/** AWS URI 编码：encodeURIComponent 之外还需转义 !'()* */
const uriEncode = str => encodeURIComponent(str).replace(/[!'()*]/g,
  c => '%' + c.charCodeAt(0).toString(16).toUpperCase());
const encodeKey = key => key.split('/').map(uriEncode).join('/');

function objectUrl(cfg, key) {
  const url = new URL(cfg.endpoint);
  const basePath = url.pathname.replace(/\/+$/, '');
  if (cfg.pathStyle) {
    url.pathname = `${basePath}/${cfg.bucket}${key ? '/' + encodeKey(key) : ''}`;
  } else {
    url.host = `${cfg.bucket}.${url.host}`;
    url.pathname = `${basePath}/${key ? encodeKey(key) : ''}`;
  }
  return url;
}

function signHeaders(cfg, method, url, payloadHash, extra = {}) {
  const amzDate = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const headers = {
    host: url.host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
    ...extra,
  };
  const names = Object.keys(headers).sort();
  const canonicalHeaders = names.map(n => `${n}:${String(headers[n]).trim()}\n`).join('');
  const signedHeaders = names.join(';');
  const canonicalQuery = [...url.searchParams.entries()]
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([k, v]) => `${uriEncode(k)}=${uriEncode(v)}`)
    .join('&');
  const canonicalRequest = [
    method, url.pathname || '/', canonicalQuery, canonicalHeaders, signedHeaders, payloadHash,
  ].join('\n');

  const scope = `${dateStamp}/${cfg.region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256', amzDate, scope, sha256Hex(canonicalRequest),
  ].join('\n');
  const signingKey = hmac(hmac(hmac(hmac(`AWS4${cfg.secretKey}`, dateStamp), cfg.region), 's3'), 'aws4_request');
  const signature = createHmac('sha256', signingKey).update(stringToSign).digest('hex');
  headers.authorization = `AWS4-HMAC-SHA256 Credential=${cfg.accessKey}/${scope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;
  return headers;
}

async function s3Error(res) {
  const text = await res.text().catch(() => '');
  const msg = text.match(/<Message>([^<]+)<\/Message>/i)?.[1];
  return msg ? `${msg}（HTTP ${res.status}）` : `HTTP ${res.status}`;
}

async function s3Request(cfg, method, key, { body, contentType, timeoutMs = REQUEST_TIMEOUT, query } = {}) {
  const payload = body ?? Buffer.alloc(0);
  const url = objectUrl(cfg, key);
  if (query) for (const [k, v] of Object.entries(query)) url.searchParams.set(k, String(v));
  const extra = contentType ? { 'content-type': contentType } : {};
  const headers = signHeaders(cfg, method, url, sha256Hex(payload), extra);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method,
      headers,
      body: method === 'GET' || method === 'HEAD' ? undefined : payload,
      signal: ctrl.signal,
    });
  } catch (e) {
    if (e.name === 'AbortError') {
      const target = `${url.origin}${url.pathname}`;
      throw Object.assign(new Error(`请求 RustFS 超时（${Math.round(timeoutMs / 1000)} 秒）：${method} ${target}`), { status: 504 });
    }
    throw Object.assign(new Error(`无法连接 RustFS：${e.message}`), { status: 502 });
  } finally {
    clearTimeout(timer);
  }
}

/* ================= 对外操作 ================= */

export async function putObject(key, buf, contentType) {
  const cfg = getStorageConfig();
  if (!storageWritable(cfg)) throw Object.assign(new Error('RustFS 未启用或配置不完整'), { status: 500 });
  const started = Date.now();
  const res = await s3Request(cfg, 'PUT', key, { body: buf, contentType, timeoutMs: UPLOAD_TIMEOUT });
  if (!res.ok) throw Object.assign(new Error(await s3Error(res)), { status: 502 });
  console.log(`[storage] 上传完成 ${key} ${buf.length} bytes ${Date.now() - started}ms`);
}

/** 读取对象；不存在返回 null，连接/权限错误抛出 */
export async function getObject(key) {
  const cfg = getStorageConfig();
  if (!storageReadable(cfg)) return null;
  const res = await s3Request(cfg, 'GET', key);
  if (res.status === 404) return null;
  if (!res.ok) throw Object.assign(new Error(await s3Error(res)), { status: 502 });
  return {
    buf: Buffer.from(await res.arrayBuffer()),
    contentType: res.headers.get('content-type') || 'application/octet-stream',
  };
}

const xmlDecode = s => s
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

/** 列出指定前缀下的对象（单页最多 1000 个） */
export async function listObjects(prefix) {
  const cfg = getStorageConfig();
  if (!storageReadable(cfg)) return [];
  const res = await s3Request(cfg, 'GET', '', {
    query: { 'list-type': '2', prefix, 'max-keys': '1000' },
  });
  if (!res.ok) throw Object.assign(new Error(await s3Error(res)), { status: 502 });
  const xml = await res.text();
  const out = [];
  for (const m of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
    const block = m[1];
    const key = xmlDecode(block.match(/<Key>([\s\S]*?)<\/Key>/)?.[1] || '');
    if (!key) continue;
    out.push({
      key,
      size: Number(block.match(/<Size>(\d+)<\/Size>/)?.[1] || 0),
      updatedAt: Date.parse(block.match(/<LastModified>([^<]+)<\/LastModified>/)?.[1] || '') || 0,
    });
  }
  return out;
}

/** 删除对象；不存在返回 false */
export async function deleteObject(key) {
  const cfg = getStorageConfig();
  if (!storageReadable(cfg)) return false;
  const res = await s3Request(cfg, 'DELETE', key);
  if (res.status === 404) return false;
  if (!res.ok) throw Object.assign(new Error(await s3Error(res)), { status: 502 });
  return true;
}

/** 测试连接：先 HEAD 存储桶，再写入并删除一个探测对象（部分代理只放行 HEAD/GET） */
export async function testStorage(cfg) {
  try {
    const res = await s3Request(cfg, 'HEAD', '');
    if (res.status === 404) return { ok: false, message: '连接成功，但存储桶不存在，请先在 RustFS 中创建该桶' };
    if (res.status === 403) return { ok: false, message: '凭据无权访问该存储桶（HTTP 403）' };
    if (!res.ok) return { ok: false, message: `连接失败（HTTP ${res.status}）` };

    const probeKey = '_yiya_connection_test';
    const put = await s3Request(cfg, 'PUT', probeKey, { body: Buffer.from('ok'), contentType: 'text/plain' });
    if (!put.ok) return { ok: false, message: `连接成功，但写入失败：${await s3Error(put)}` };
    let cleaned = false;
    try {
      const del = await s3Request(cfg, 'DELETE', probeKey);
      cleaned = del.ok || del.status === 404;
    } catch { /* 清理失败不影响可用性 */ }
    return {
      ok: true,
      message: cleaned ? '连接成功，存储桶可读写'
        : '连接成功且可写入（探测对象清理失败，可在 RustFS 中手动删除 _yiya_connection_test）',
    };
  } catch (e) {
    return { ok: false, message: e.message };
  }
}

/** 统一 API 请求封装（Cookie 会话，同源请求自动携带） */
export async function api(path, { method = 'GET', body } = {}) {
  let res;
  try {
    res = await fetch(path, {
      method,
      headers: body ? { 'Content-Type': 'application/json' } : undefined,
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw Object.assign(new Error('网络异常，无法连接服务器'), { status: 0 });
  }
  let data = null;
  try { data = await res.json(); } catch { /* 非 JSON 响应 */ }
  if (!res.ok) {
    throw Object.assign(new Error(data?.error || `请求失败（${res.status}）`), { status: res.status, data });
  }
  return data;
}

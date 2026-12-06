let token = null;
try { token = localStorage.getItem('rr_token'); } catch {}
export const hasToken = () => !!token;
export function setToken(t) { token = t; try { t ? localStorage.setItem('rr_token', t) : localStorage.removeItem('rr_token'); } catch {} }
export async function api(method, path, body) {
  const r = await fetch(path, { method, headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: method === 'GET' ? undefined : JSON.stringify(body || {}) });
  let data = {}; try { data = await r.json(); } catch {}
  if (!r.ok) { const e = new Error(data.error || 'Request failed'); e.status = r.status; throw e; }
  return data;
}

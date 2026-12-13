const KEY = 'jet-access-code';

export const getCode = () => { try { return localStorage.getItem(KEY) || ''; } catch { return ''; } };
export const setCode = c => { try { localStorage.setItem(KEY, c); } catch { /* private mode */ } };

export class ApiError extends Error {
  constructor(msg, status) { super(msg); this.status = status; }
}

async function call(method, url, body) {
  const res = await fetch('/api' + url, {
    method,
    headers: { 'Content-Type': 'application/json', 'x-access-code': getCode() },
    body: body ? JSON.stringify(body) : undefined
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty */ }
  if (!res.ok) throw new ApiError(data?.error || `Request failed (${res.status})`, res.status);
  return data;
}

export const api = {
  authInfo: () => call('GET', '/auth'),
  login: code => call('POST', '/auth', { code }),
  meta: () => call('GET', '/meta'),
  stock: () => call('GET', '/stock'),
  aged: () => call('GET', '/aged'),
  insights: () => call('GET', '/insights'),
  match: q => call('POST', '/match', q),
  saveRequest: q => call('POST', '/requests', q),
  requests: () => call('GET', '/requests'),
  movements: (limit = 30, filter = {}) => call('GET', `/movements?${new URLSearchParams({ limit, ...filter })}`),
  racks: () => call('GET', '/racks'),
  designs: () => call('GET', '/designs'),
  holds: (status = 'active') => call('GET', `/holds?status=${status}`),
  hold: h => call('POST', '/holds', h),
  releaseHold: id => call('POST', `/holds/${id}/release`),
  dispatchHold: (id, loggedBy) => call('POST', `/holds/${id}/dispatch`, { loggedBy }),
  transfer: t => call('POST', '/transfers', t),
  resetDemo: () => call('POST', '/demo/reset'),
  logMovement: m => call('POST', '/movements', m),
  undoMovement: id => call('DELETE', `/movements/${id}`),
  saveSettings: s => call('PUT', '/settings', s),
  csvUrl: () => '/api/stock.csv'
};

export const fmt = n => Number(n || 0).toLocaleString('en-IN');
export const kg = n => Number(n).toFixed(1);
export const day = d => d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '';
export const ago = d => {
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return day(d);
};
export const until = d => {
  const h = (new Date(d).getTime() - Date.now()) / 3600000;
  if (h <= 0) return 'expired';
  if (h < 24) return `${Math.ceil(h)} h left`;
  return `${Math.ceil(h / 24)} days left`;
};
export const getName = () => { try { return localStorage.getItem('jet-logged-by') || ''; } catch { return ''; } };
export const setName = n => { try { localStorage.setItem('jet-logged-by', n); } catch { /* ignore */ } };

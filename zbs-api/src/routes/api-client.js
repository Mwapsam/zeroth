// public/api-client.js
(function (global) {
  const baseMeta = document.querySelector('meta[name="api-base"]');
  const API_BASE = (global.ZBS_API_BASE || (baseMeta && baseMeta.content) || 'http://localhost:4000') + '/api';
  let token = localStorage.getItem('zbs_token') || null;

  async function request(path, opts = {}) {
    const headers = { 'Content-Type': 'application/json', ...(opts.headers || {}) };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(API_BASE + path, { ...opts, headers });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
      const err = new Error(body.error || `HTTP ${res.status}`);
      err.status = res.status; err.body = body; throw err;
    }
    return body.data ?? body;
  }
  const q = (p) => {
    if (!p) return '';
    const e = Object.entries(p).filter(([, v]) => v != null && v !== '');
    return e.length ? '?' + e.map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&') : '';
  };

  global.ZBS = {
    setToken(t) { token = t; t ? localStorage.setItem('zbs_token', t) : localStorage.removeItem('zbs_token'); },
    getToken() { return token; },

    auth: {
      register: (p) => request('/auth/register', { method: 'POST', body: JSON.stringify(p) }),
      login:    (p) => request('/auth/login',    { method: 'POST', body: JSON.stringify(p) }),
      me:       ()  => request('/auth/me'),
      logout:   ()  => request('/auth/logout',   { method: 'POST' })
    },
    services:  { list: (c) => request('/services' + q({ category: c })), get: (id) => request('/services/' + id) },
    partners:  { list: () => request('/partners'), get: (c) => request('/partners/' + c),
                 apply: (p) => request('/partners/apply', { method: 'POST', body: JSON.stringify(p) }),
                 register: (p) => request('/partners/register', { method: 'POST', body: JSON.stringify(p) }) },
    shares:    { offerings: () => request('/shares/offerings'), my: () => request('/shares/my'),
                 apply: (p) => request('/shares/apply', { method: 'POST', body: JSON.stringify(p) }) },
    adverts:   { list: (p) => request('/adverts' + q(p)), my: () => request('/adverts/my'),
                 create: (p) => request('/adverts', { method: 'POST', body: JSON.stringify(p) }),
                 remove: (id) => request('/adverts/' + id, { method: 'DELETE' }) },
    wallet:    { get: () => request('/wallet'), transactions: () => request('/wallet/transactions'),
                 deposit: (p) => request('/wallet/deposit', { method: 'POST', body: JSON.stringify(p) }),
                 withdraw: (p) => request('/wallet/withdraw', { method: 'POST', body: JSON.stringify(p) }) },
    payments:  { initiate: (p) => request('/payments/initiate', { method: 'POST', body: JSON.stringify(p) }),
                 get: (id) => request('/payments/' + id),
                 confirm: (id) => request('/payments/' + id + '/confirm', { method: 'POST' }) },
    stats:     { platform: () => request('/stats/platform') },
    search:    (term) => request('/search' + q({ q: term })),
    hub:       {
      list:   (path) => request(path),
      get:    (path, id) => request(`${path}/${id}`),
      create: (path, p) => request(path, { method: 'POST', body: JSON.stringify(p) }),
      update: (path, id, p) => request(`${path}/${id}`, { method: 'PUT', body: JSON.stringify(p) }),
      remove: (path, id) => request(`${path}/${id}`, { method: 'DELETE' })
    }
  };
})(window);
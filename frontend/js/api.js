/* ============================================================
   ZEROTH API CLIENT — js/api.js
   Single entry point for every backend call.
   MUST be loaded before every other script.
   ============================================================ */
(function () {
  'use strict';

  /* ---- API base resolution ---- */
  const API_BASE = (function () {
    const meta = document.querySelector('meta[name="api-base"]');
    if (meta && meta.content) return meta.content.replace(/\/+$/, '');
    if (window.ZBS_API_BASE) return String(window.ZBS_API_BASE).replace(/\/+$/, '');
    // Local dev server (e.g. Live Server on :5500) talks to the API directly on :5000.
    if ((location.hostname === 'localhost' || location.hostname === '127.0.0.1') && location.port) {
      return 'http://localhost:5000/api';
    }
    // Production / docker-compose: nginx proxies /api/ on the same origin.
    return location.origin + '/api';
  })();

  const TOKEN_KEY = 'zbs_jwt';
  const USER_KEY  = 'zbs_user';

  const getToken = () => { try { return localStorage.getItem(TOKEN_KEY); } catch { return null; } };
  const setToken = (t) => { try { t ? localStorage.setItem(TOKEN_KEY, t) : localStorage.removeItem(TOKEN_KEY); } catch {} };
  const getUser  = () => { try { return JSON.parse(localStorage.getItem(USER_KEY) || 'null'); } catch { return null; } };
  const setUser  = (u) => { try { u ? localStorage.setItem(USER_KEY, JSON.stringify(u)) : localStorage.removeItem(USER_KEY); } catch {} };
  const clearAuth = () => { setToken(null); setUser(null); };

  class ApiError extends Error {
    constructor(message, status, payload) {
      super(message);
      this.name = 'ApiError';
      this.status = status;
      this.payload = payload;
    }
  }

  async function request(path, { method = 'GET', body, headers = {}, auth = true, raw = false } = {}) {
    const url = path.startsWith('http') ? path : API_BASE + (path.startsWith('/') ? path : '/' + path);
    const h = { Accept: 'application/json', ...headers };

    const token = getToken();
    if (auth && token) h.Authorization = 'Bearer ' + token;

    let payload;
    if (body instanceof FormData) {
      payload = body;
    } else if (body !== undefined) {
      h['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }

    let res;
    try {
      res = await fetch(url, { method, headers: h, body: payload, credentials: 'include' });
    } catch (netErr) {
      throw new ApiError('Network error — is the backend running?', 0, { cause: netErr });
    }

    if (res.status === 401 && auth) clearAuth();
    if (raw) return res;

    const ct = res.headers.get('content-type') || '';
    const data = ct.includes('application/json') ? await res.json().catch(() => ({})) : await res.text();

    if (!res.ok) {
      const message = (data && (data.message || data.error)) || `HTTP ${res.status}`;
      throw new ApiError(message, res.status, data);
    }
    return data;
  }

  const Auth = {
    async register(payload) {
      // v3 API identifies accounts by a single `identifier` (email or phone).
      const body = Object.assign({}, payload, {
        identifier: payload.identifier || payload.email || payload.phone
      });
      const r = await request('/auth/register', { method: 'POST', body, auth: false });
      const token = r.token || r.accessToken || r.jwt;
      const user  = r.user  || r.data;
      if (token) { setToken(token); setUser(user); }
      return r;
    },
    async login(email, password) {
      const r = await request('/auth/login', { method: 'POST', body: { identifier: email, password }, auth: false });
      const token = r.token || r.accessToken || r.jwt;
      const user  = r.user  || r.data;
      if (token) { setToken(token); setUser(user); }
      return r;
    },
    me: () => request('/auth/me'),
    logout: clearAuth,
    isLoggedIn: () => !!getToken(),
    user: getUser,
  };

  function resource(base) {
    return {
      list:   (q) => request(base + (q ? '?' + new URLSearchParams(q) : '')),
      get:    (id) => request(base + '/' + encodeURIComponent(id)),
      create: (body) => request(base, { method: 'POST', body }),
      update: (id, body) => request(base + '/' + encodeURIComponent(id), { method: 'PATCH', body }),
      remove: (id) => request(base + '/' + encodeURIComponent(id), { method: 'DELETE' }),
    };
  }

  const API = {
    base: API_BASE,
    request, ApiError,
    Auth, clearAuth, getToken, getUser,
    health: () => request('/health', { auth: false }),

    services:      resource('/services'),
    applications:  resource('/applications'),
    payments:      resource('/payments'),
    hardware:      resource('/hardware'),
    contact:       resource('/contact'),
    market:        resource('/market'),
    agriculture:   resource('/agriculture'),
    rentals:       resource('/rentals'),
    etf:           resource('/etf'),
    bets:          resource('/bets'),
    consultation:  resource('/consultation'),
    entertainment: resource('/entertainment'),
    education:     resource('/education'),
    construction:  resource('/construction'),
    partners:      resource('/partners'),
    adverts:       resource('/adverts'),
    social:        resource('/social'),
    notifications: resource('/notifications'),

    async upload(path, file, extra = {}) {
      const fd = new FormData();
      fd.append('file', file);
      Object.entries(extra).forEach(([k, v]) => fd.append(k, v));
      return request(path, { method: 'POST', body: fd });
    },
  };

  window.API = API;

  API.health()
    .then(h => console.log(`✅ Backend ${API_BASE} → ${h.database}`))
    .catch(err => console.warn(`⚠️ Backend unreachable at ${API_BASE}:`, err.message));
})();
// Login/register helpers used by the auth modal in app.js. They go through
// API.Auth so requests use API_BASE and the access token is stored for later calls.
window.ZBS_API = window.ZBS_API || {};

async function zbsAuthCall(fn) {
  try {
    return await fn();
  } catch (err) {
    return { success: false, message: (err && err.message) || 'Request failed' };
  }
}

window.ZBS_API.login = (payload) => zbsAuthCall(() =>
  window.API.Auth.login(payload.identifier || payload.email || payload.phone, payload.password));

window.ZBS_API.register = (payload) => zbsAuthCall(() => window.API.Auth.register(payload));

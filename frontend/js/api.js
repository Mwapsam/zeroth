/* ============================================================
   ZEROTH API CLIENT — js/api.js
   Single entry point for every backend call.
   MUST be loaded before every other script.

   - Access tokens are short-lived (15 min). On a 401 the client
     refreshes once (single-flight) with the stored refresh token
     and retries the request; if that fails the session is cleared
     and a `zbs:logout` event is dispatched.
   - The backend is the source of truth. localStorage is only used
     for the session and as a read cache (API.cache).
   ============================================================ */
(function () {
  'use strict';

  /* ---- API base resolution ---- */
  const API_BASE = (function () {
    const meta = document.querySelector('meta[name="api-base"]');
    if (meta && meta.content) return meta.content.replace(/\/+$/, '');
    if (window.ZBS_API_BASE) return String(window.ZBS_API_BASE).replace(/\/+$/, '');
    // Local dev server (e.g. Live Server on :5500) talks to the API directly on :5000.
    if ((location.hostname === 'localhost' || location.hostname === '127.0.0.1') && location.port && location.port !== '5000') {
      return 'http://localhost:5000/api';
    }
    // Production / docker-compose: nginx proxies /api/ on the same origin.
    return location.origin + '/api';
  })();
  // Origin that serves /uploads (the API host).
  const FILE_BASE = API_BASE.replace(/\/api$/, '');

  const TOKEN_KEY = 'zbs_jwt';
  const REFRESH_KEY = 'zbs_refresh';
  const USER_KEY  = 'zbs_user';

  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch {} }
  };
  const getToken = () => store.get(TOKEN_KEY);
  const setToken = (t) => store.set(TOKEN_KEY, t);
  const getRefresh = () => store.get(REFRESH_KEY);
  const setRefresh = (t) => store.set(REFRESH_KEY, t);
  const getUser  = () => { try { return JSON.parse(store.get(USER_KEY) || 'null'); } catch { return null; } };
  const setUser  = (u) => store.set(USER_KEY, u ? JSON.stringify(u) : null);

  function clearAuth(reason) {
    const had = !!getToken();
    setToken(null); setRefresh(null); setUser(null);
    if (had) window.dispatchEvent(new CustomEvent('zbs:logout', { detail: { reason: reason || 'signed-out' } }));
  }

  function saveSession(r) {
    const token = r && (r.accessToken || r.token || r.jwt);
    if (!token) return false;
    setToken(token);
    if (r.refreshToken) setRefresh(r.refreshToken);
    if (r.user || r.data) setUser(r.user || r.data);
    window.dispatchEvent(new CustomEvent('zbs:login', { detail: { user: getUser() } }));
    return true;
  }

  class ApiError extends Error {
    constructor(message, status, payload) {
      super(message);
      this.name = 'ApiError';
      this.status = status;
      this.payload = payload;
    }
  }

  /* ---- Refresh (single-flight) ---- */
  let refreshing = null;
  function refreshSession() {
    const rt = getRefresh();
    if (!rt) return Promise.resolve(false);
    if (!refreshing) {
      refreshing = fetch(API_BASE + '/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ refreshToken: rt })
      })
        .then(async (res) => {
          if (!res.ok) return false;
          const data = await res.json().catch(() => ({}));
          if (!data.accessToken) return false;
          setToken(data.accessToken);
          if (data.refreshToken) setRefresh(data.refreshToken);
          return true;
        })
        .catch(() => false)
        .finally(() => { setTimeout(() => { refreshing = null; }, 0); });
    }
    return refreshing;
  }

  function buildUrl(path) {
    return path.startsWith('http') ? path : API_BASE + (path.startsWith('/') ? path : '/' + path);
  }

  async function parse(res) {
    const ct = res.headers.get('content-type') || '';
    return ct.includes('application/json') ? res.json().catch(() => ({})) : res.text();
  }

  async function request(path, { method = 'GET', body, headers = {}, auth = true, raw = false, query, _retried = false } = {}) {
    let url = buildUrl(path);
    if (query) {
      const q = new URLSearchParams();
      Object.entries(query).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') q.append(k, v); });
      const s = q.toString();
      if (s) url += (url.includes('?') ? '&' : '?') + s;
    }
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
      res = await fetch(url, { method, headers: h, body: payload });
    } catch (netErr) {
      throw new ApiError('Network error — is the backend running?', 0, { cause: netErr });
    }

    if (res.status === 401 && auth && token && !_retried) {
      if (await refreshSession()) {
        return request(path, { method, body, headers, auth, raw, query, _retried: true });
      }
      clearAuth('expired');
    }
    if (raw) return res;

    const data = await parse(res);
    if (!res.ok) {
      const message = (data && (data.message || data.error)) || `HTTP ${res.status}`;
      throw new ApiError(message, res.status, data);
    }
    return data;
  }

  /**
   * Multipart upload with progress (XHR, since fetch has no upload progress).
   * fields: { name: value | File | File[] }. onProgress(0..100).
   */
  function upload(path, fields, { method = 'POST', onProgress, _retried = false } = {}) {
    const fd = new FormData();
    Object.entries(fields || {}).forEach(([k, v]) => {
      if (v === undefined || v === null) return;
      if (Array.isArray(v)) v.forEach((x) => fd.append(k, x));
      else fd.append(k, v);
    });
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(method, buildUrl(path));
      xhr.setRequestHeader('Accept', 'application/json');
      const token = getToken();
      if (token) xhr.setRequestHeader('Authorization', 'Bearer ' + token);
      if (onProgress && xhr.upload) {
        xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); };
      }
      xhr.onerror = () => reject(new ApiError('Network error — is the backend running?', 0));
      xhr.onload = async () => {
        let data = {};
        try { data = JSON.parse(xhr.responseText || '{}'); } catch { data = {}; }
        if (xhr.status === 401 && token && !_retried) {
          if (await refreshSession()) return resolve(upload(path, fields, { method, onProgress, _retried: true }));
          clearAuth('expired');
        }
        if (xhr.status >= 200 && xhr.status < 300) resolve(data);
        else reject(new ApiError(data.message || `HTTP ${xhr.status}`, xhr.status, data));
      };
      xhr.send(fd);
    });
  }

  const Auth = {
    async register(payload) {
      // v3 API identifies accounts by a single `identifier` (email or phone).
      const body = Object.assign({}, payload, {
        identifier: payload.identifier || payload.email || payload.phone
      });
      const r = await request('/auth/register', { method: 'POST', body, auth: false });
      saveSession(r);
      return r;
    },
    async login(identifier, password) {
      const r = await request('/auth/login', { method: 'POST', body: { identifier, password }, auth: false });
      saveSession(r);
      return r;
    },
    async me() {
      const r = await request('/auth/me');
      if (r && r.user) setUser(Object.assign({}, r.user, { wallet: r.wallet }));
      return r;
    },
    /** Revokes the refresh token server-side, then clears the local session. */
    async logout({ all = false } = {}) {
      const rt = getRefresh();
      try {
        if (getToken()) await request('/auth/logout', { method: 'POST', body: { refreshToken: rt, all } });
      } catch (_) { /* clear locally regardless */ }
      clearAuth('signed-out');
    },
    forgotPassword: (identifier) => request('/auth/forgot-password', { method: 'POST', body: { identifier }, auth: false }),
    resetPassword: (token, newPassword) => request('/auth/reset-password', { method: 'POST', body: { token, newPassword }, auth: false }),
    changePassword: (currentPassword, newPassword) => request('/auth/change-password', { method: 'POST', body: { currentPassword, newPassword } }),
    isLoggedIn: () => !!getToken(),
    user: getUser,
  };

  function resource(base) {
    return {
      list:   (q) => request(base, { query: q }),
      get:    (id) => request(base + '/' + encodeURIComponent(id)),
      create: (body) => request(base, { method: 'POST', body }),
      update: (id, body) => request(base + '/' + encodeURIComponent(id), { method: 'PATCH', body }),
      remove: (id) => request(base + '/' + encodeURIComponent(id), { method: 'DELETE' }),
    };
  }
  const post = (p, body) => request(p, { method: 'POST', body });
  const id = (x) => encodeURIComponent(x);

  /** Read cache: last good API response, for offline display only. */
  const cache = {
    get(key) { try { return JSON.parse(store.get('zbs_cache_' + key) || 'null'); } catch { return null; } },
    set(key, value) { store.set('zbs_cache_' + key, JSON.stringify(value)); },
    /** Runs fn(); caches its result; on network failure returns the cached copy (marked stale). */
    async through(key, fn) {
      try {
        const v = await fn();
        cache.set(key, v);
        return v;
      } catch (err) {
        const c = cache.get(key);
        if (c && err && err.status === 0) return Object.assign({}, c, { _stale: true });
        throw err;
      }
    }
  };

  /** Absolute URL for a stored file path such as /uploads/images/x.png. */
  const fileUrl = (p) => (!p ? '' : /^https?:\/\//.test(p) || p.startsWith('data:') ? p : p.startsWith('/uploads/') ? FILE_BASE + p : p);

  const API = {
    base: API_BASE,
    fileBase: FILE_BASE,
    fileUrl,
    request, upload, ApiError, cache,
    Auth, clearAuth, getToken, getUser,
    isLoggedIn: () => !!getToken(),
    health: () => request('/health', { auth: false }),

    /** Shows a message using the app's toast if present. */
    toast(msg) {
      if (typeof window.showToast === 'function') return window.showToast(msg);
      console.info('[ZBS]', msg);
    },
    /** True if signed in; otherwise prompts sign-in and returns false. */
    requireLogin(msg) {
      if (getToken()) return true;
      API.toast(msg || '🔒 Please sign in to continue');
      if (typeof window.openLoginModal === 'function') window.openLoginModal();
      return false;
    },
    /** Human-readable message for a failed call. */
    errorMessage(err, fallback) {
      if (!err) return fallback || 'Something went wrong';
      if (err.status === 0) return 'Cannot reach the server. Check your connection and try again.';
      const details = err.payload && Array.isArray(err.payload.errors) && err.payload.errors[0];
      return (details && (details.msg + (details.path ? ` (${details.path})` : ''))) || err.message || fallback || 'Something went wrong';
    },

    services:      resource('/services'),
    applications:  Object.assign(resource('/applications'), { mine: () => request('/applications/mine') }),
    hardware:      resource('/hardware'),
    contact:       resource('/contact'),
    construction: Object.assign(resource('/construction'), {
      book: (body) => post('/construction/bookings', body),
    }),
    adverts: {
      list: (q) => request('/adverts', { query: q, auth: false }),
      mine: () => request('/adverts/my'),
      /** Multipart: fields + optional `image` file. Paid tiers are charged to the wallet. */
      create: (fields) => upload('/adverts', fields),
      remove: (advertId) => request('/adverts/' + id(advertId), { method: 'DELETE' }),
      view: (advertId) => request('/adverts/' + id(advertId) + '/view', { method: 'POST', auth: false }),
    },
    finance: {
      applyLoan: (body) => post('/finance/loans/apply', body),
      myLoans: () => request('/finance/loans/my'),
    },
    notifications: resource('/notifications'),

    wallet: {
      get: () => request('/wallet'),
      transactions: (q) => request('/wallet/transactions', { query: q }),
      deposit: (amount, provider, phone) => post('/wallet/deposit', { amount, provider, phone }),
      withdraw: (amount, destination) => post('/wallet/withdraw', { amount, destination }),
    },

    payments: Object.assign(resource('/payments'), {
      pay: (body) => post('/payments', body),
    }),

    etf: Object.assign(resource('/etf'), {
      companies: (q) => request('/etf/companies', { query: q }),
      live: () => request('/etf/live', { auth: false }),
      portfolio: () => request('/etf/portfolio'),
      buy: (symbol, shares) => post('/etf/buy', { symbol, shares }),
      sell: (symbol, shares) => post('/etf/sell', { symbol, shares }),
    }),

    bets: {
      events: (q) => request('/bets/events', { query: q, auth: false }),
      games: () => request('/bets/games', { auth: false }),
      company: (eventId, pick, stake) => post('/bets/company', { eventId, pick, stake }),
      pvp: (eventId, pick, stake) => post('/bets/pvp', { eventId, pick, stake }),
      cancel: (betId) => post('/bets/pvp/' + id(betId) + '/cancel'),
      challenge: (gameType, stake, opponent) => post('/bets/games/challenge', { gameType, stake, opponent }),
      mine: (q) => request('/bets/mine', { query: q }),
      history: () => request('/bets/history'),
    },

    ai: {
      /** context: { level, subject, hub } */
      chat: (message, context, history) => post('/ai/chat', { message, context, history }),
    },

    agriculture: Object.assign(resource('/agriculture'), {
      mine: () => request('/agriculture/mine'),
      createListing: (fields, image) => upload('/agriculture', Object.assign({}, fields, { image })),
      submitPermit: (body) => post('/agriculture/permits', body),
      permits: () => request('/agriculture/permits'),
      notifySeller: (permitId, idx) => post(`/agriculture/permits/${id(permitId)}/animals/${idx}/notify`),
      notifyOfficer: (permitId, idx) => post(`/agriculture/permits/${id(permitId)}/officers/${idx}/notify`),
    }),

    entertainment: {
      items: (q) => request('/entertainment/items', { query: q, auth: false }),
      mine: () => request('/entertainment/items/mine'),
      upload: (fields, media, thumbnail, onProgress) =>
        upload('/entertainment/items', Object.assign({}, fields, { media, thumbnail }), { onProgress }),
      remove: (itemId) => request('/entertainment/items/' + id(itemId), { method: 'DELETE' }),
      tv: () => request('/entertainment/tv', { auth: false }),
    },

    partners: {
      list: (q) => request('/partners', { query: q, auth: false }),
      become: (body) => post('/partners/become', body),
      apply: (body) => post('/partners/apply', body),
    },

    market: Object.assign(resource('/market'), {
      order: (items, paymentMethod, extra) => post('/market/orders', Object.assign({ items, paymentMethod }, extra)),
      orders: () => request('/market/orders/mine'),
      /** Multipart: business fields + passport/nrc/license/voter/selfie files. */
      vendorRegister: (fields) => upload('/market/vendor/register', fields),
      shops: (q) => request('/market/shops', { query: q, auth: false }),
      myShops: () => request('/market/shops/mine'),
      createShop: (body) => post('/market', Object.assign({ type: 'shop' }, body)),
      updateShop: (shopId, body) => request('/market/shops/' + id(shopId), { method: 'PATCH', body }),
      removeShop: (shopId) => request('/market/shops/' + id(shopId), { method: 'DELETE' }),
      products: (q) => request('/market', { query: Object.assign({ type: 'product', limit: 100 }, q), auth: false }),
      createProduct: (body) => post('/market', Object.assign({ type: 'product' }, body)),
      updateProduct: (productId, body) => request('/market/products/' + id(productId), { method: 'PATCH', body }),
      removeProduct: (productId) => request('/market/products/' + id(productId), { method: 'DELETE' }),
    }),

    consultation: Object.assign(resource('/consultation'), {
      consultants: (q) => request('/consultation/consultants', { query: q, auth: false }),
      book: (body) => post('/consultation/book', body),
    }),

    rentals: Object.assign(resource('/rentals'), {
      cities: () => request('/rentals/cities', { auth: false }),
      mine: () => request('/rentals/mine'),
      createListing: (fields, images) => upload('/rentals', Object.assign({}, fields, { images })),
      apply: (rentalId, body) => post('/rentals/' + id(rentalId) + '/apply', body),
      favorite: (rentalId) => post('/rentals/' + id(rentalId) + '/favorite'),
      favorites: () => request('/rentals/favorites/mine'),
      myApplications: () => request('/rentals/applications/mine'),
      received: () => request('/rentals/applications/received'),
    }),

    prohire: Object.assign(resource('/prohire'), {
      /** Multipart: applicant fields + certificate/id/police/insurance/photo files. */
      apply: (fields) => upload('/prohire/apply', fields),
    }),

    shares: {
      apply: (body) => post('/shares/apply', body),
      myApplications: () => request('/shares/my-applications'),
      myHoldings: () => request('/shares/my-holdings'),
    },

    education: Object.assign(resource('/education'), {
      institutions: (q) => request('/education/institutions', { query: q, auth: false }),
      library: (q) => request('/education/library', { query: q, auth: false }),
      myLibrary: () => request('/education/library/mine'),
      uploadBook: (fields, pdf, cover, onProgress) =>
        upload('/education/library', Object.assign({}, fields, { pdf, cover }), { onProgress }),
      purchase: (bookId) => post('/education/library/' + id(bookId) + '/purchase'),
      /** Downloads via fetch (sends the auth header) and saves the file. */
      async download(bookId, fileName) {
        const res = await request('/education/library/' + id(bookId) + '/download', { raw: true });
        if (!res.ok) {
          const data = await parse(res);
          throw new ApiError((data && data.message) || `HTTP ${res.status}`, res.status, data);
        }
        const blob = await res.blob();
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = fileName || 'document.pdf';
        document.body.appendChild(a);
        a.click();
        setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      },
    }),

    users: {
      me: () => request('/users/me'),
      update: (body) => request('/users/me', { method: 'PATCH', body }),
      avatar: (file) => upload('/users/me/avatar', { avatar: file }),
      search: (q) => request('/users/search', { query: { q } }),
      get: (userId) => request('/users/' + id(userId)),
    },

    messages: {
      conversations: () => request('/messages/conversations'),
      unreadCount: () => request('/messages/unread-count'),
      thread: (otherId, q) => request('/messages/' + id(otherId), { query: q }),
      send: (otherId, text, attachments) => post('/messages/' + id(otherId), { text, attachments }),
      upload: (file) => upload('/messages/upload', { file }),
      markAllRead: () => post('/messages/mark-all-read'),
    },

    social: Object.assign(resource('/social'), {
      accounts: () => request('/social/accounts'),
      connect: (platform, handle, displayName) => post('/social/accounts', { platform, handle, displayName }),
      broadcast: (platforms, content) => post('/social/broadcast', { platforms, content }),
    }),

    /** Legacy generic single-file upload (field "file"). */
    uploadFile(path, file, extra = {}) {
      return upload(path, Object.assign({}, extra, { file }));
    },
  };

  window.API = API;

  API.health()
    .then(h => console.log(`✅ Backend ${API_BASE} → ${h.database || h.status || 'ok'}`))
    .catch(err => console.warn(`⚠️ Backend unreachable at ${API_BASE}:`, err.message));
})();

// Login/register helpers used by the auth modal in app.js. They go through
// API.Auth so requests use API_BASE and the session (incl. refresh token) is stored.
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

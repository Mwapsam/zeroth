// js/api-client.js
const API = (document.querySelector('meta[name="api-base"]')?.content || '') + '/api';

const api = {
  token: localStorage.getItem('zbs_token') || null,
  setToken(t) { this.token = t; t ? localStorage.setItem('zbs_token', t) : localStorage.removeItem('zbs_token'); },

  async req(method, path, body) {
    const res = await fetch(API + path, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(this.token ? { Authorization: `Bearer ${this.token}` } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json.ok === false) throw new Error(json.error || `HTTP ${res.status}`);
    return json;
  },
  get:  p => api.req('GET', p),
  post: (p, b) => api.req('POST', p, b),
  put:  (p, b) => api.req('PUT', p, b),
  patch:(p, b) => api.req('PATCH', p, b),
  del:  p => api.req('DELETE', p),
};
window.api = api;
const crypto = require('crypto');

const round2 = n => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

const ref = (prefix = 'REF') =>
  `${prefix}-${Date.now().toString(36).toUpperCase()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

const isEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(v || '').trim());

const bad = (msg, status = 400) => {
  const e = new Error(msg);
  e.status = status;
  return e;
};

const parseJSON = (v, fallback) => {
  if (v == null) return fallback;
  try { return JSON.parse(v); } catch { return fallback; }
};

const DIAL = {
  ZM: '260', ZA: '27', KE: '254', NG: '234', TZ: '255', UG: '256',
  GH: '233', BW: '267', NA: '264', ZW: '263', MW: '265', MZ: '258',
  US: '1', GB: '44', EU: '',
};

function normalizePhone(raw, country = 'ZM') {
  let s = String(raw || '').replace(/[^\d+]/g, '');
  if (!s) return null;
  if (s.startsWith('+')) return s;
  if (s.startsWith('00')) return '+' + s.slice(2);
  const dial = DIAL[country];
  if (!dial) return '+' + s;
  if (s.startsWith('0')) return `+${dial}${s.slice(1)}`;
  if (s.startsWith(dial)) return `+${s}`;
  return `+${dial}${s}`;
}

const CURRENCY_BY_COUNTRY = {
  ZM: 'ZMW', ZA: 'ZAR', KE: 'KES', NG: 'NGN', TZ: 'TZS', UG: 'UGX',
  GH: 'GHS', BW: 'BWP', NA: 'NAD', ZW: 'USD', MW: 'MWK', MZ: 'MZN',
  US: 'USD', GB: 'GBP', EU: 'EUR',
};

const clampInt = (v, min, max) => Math.min(max, Math.max(min, parseInt(v, 10) || 0));

module.exports = {
  round2, ref, isEmail, bad, parseJSON, normalizePhone,
  CURRENCY_BY_COUNTRY, clampInt,
};
const jwt = require('jsonwebtoken');
const db = require('./db');
const cfg = require('./config');

function readToken(req) {
  const h = req.headers.authorization || '';
  if (h.startsWith('Bearer ')) return h.slice(7).trim();
  if (req.query.token) return String(req.query.token);
  return null;
}

function attachUser(req) {
  const t = readToken(req);
  if (!t) return null;
  try {
    const payload = jwt.verify(t, cfg.jwtSecret);
    return db.prepare('SELECT * FROM users WHERE id = ?').get(payload.uid) || null;
  } catch {
    return null;
  }
}

const optionalAuth = (req, _res, next) => { req.user = attachUser(req); next(); };

const requireAuth = (req, res, next) => {
  req.user = attachUser(req);
  if (!req.user) return res.status(401).json({ ok: false, error: 'Authentication required' });
  next();
};

const requireAdmin = (req, res, next) => {
  requireAuth(req, res, () => {
    if (req.user.role !== 'admin')
      return res.status(403).json({ ok: false, error: 'Administrator access only' });
    next();
  });
};

const notFound = (req, res) =>
  res.status(404).json({ ok: false, error: 'Endpoint not found', path: req.path });

const errorHandler = (err, _req, res, _next) => {
  const status = err.status || 500;
  if (status >= 500) console.error('[API ERROR]', err);
  res.status(status).json({ ok: false, error: err.message || 'Server error' });
};

module.exports = { optionalAuth, requireAuth, requireAdmin, notFound, errorHandler };
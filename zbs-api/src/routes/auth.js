const router = require('express').Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const db = require('../db');
const cfg = require('../config');
const { requireAuth } = require('../middleware');
const { bad, isEmail, normalizePhone, CURRENCY_BY_COUNTRY } = require('../utils');

const sign = u => jwt.sign({ uid: u.id, role: u.role }, cfg.jwtSecret, { expiresIn: cfg.jwtExpiresIn });

const publicUser = u => ({
  id: u.id, fullName: u.full_name, email: u.email, phone: u.phone,
  country: u.country, currency: u.currency, role: u.role,
  avatarUrl: u.avatar_url, createdAt: u.created_at,
});

const createUser = db.transaction(data => {
  const info = db.prepare(`
    INSERT INTO users (full_name, email, phone, password_hash, country, currency)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(data.fullName, data.email, data.phone, data.hash, data.country, data.currency);
  const id = info.lastInsertRowid;
  db.prepare('INSERT INTO wallets (user_id, balance, currency) VALUES (?, 0, ?)')
    .run(id, data.currency);
  return id;
});

// POST /api/auth/register
router.post('/register', (req, res, next) => {
  try {
    const { fullName, email, phone, password, country = 'ZM' } = req.body || {};
    if (!fullName || String(fullName).trim().length < 2) throw bad('Full name is required');
    if (!password || String(password).length < 6) throw bad('Password must be at least 6 characters');

    const cleanEmail = email && isEmail(email) ? String(email).trim().toLowerCase() : null;
    const cleanPhone = phone ? normalizePhone(phone, country) : null;
    if (!cleanEmail && !cleanPhone) throw bad('Provide a valid email or phone number');

    if (cleanEmail && db.prepare('SELECT id FROM users WHERE email = ?').get(cleanEmail))
      throw bad('An account with that email already exists', 409);
    if (cleanPhone && db.prepare('SELECT id FROM users WHERE phone = ?').get(cleanPhone))
      throw bad('An account with that phone already exists', 409);

    const currency = CURRENCY_BY_COUNTRY[country] || 'ZMW';
    const hash = bcrypt.hashSync(String(password), cfg.bcryptRounds);
    const id = createUser({ fullName: String(fullName).trim(), email: cleanEmail, phone: cleanPhone, hash, country, currency });
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);

    res.status(201).json({ ok: true, data: { token: sign(user), user: publicUser(user) } });
  } catch (e) { next(e); }
});

// POST /api/auth/login   { identifier, password }
router.post('/login', (req, res, next) => {
  try {
    const { identifier, password } = req.body || {};
    if (!identifier || !password) throw bad('Identifier and password are required');

    const id = String(identifier).trim();
    let user = isEmail(id)
      ? db.prepare('SELECT * FROM users WHERE email = ?').get(id.toLowerCase())
      : null;

    if (!user) {
      const p = normalizePhone(id);
      user = p ? db.prepare('SELECT * FROM users WHERE phone = ?').get(p) : null;
      if (!user) {
        // fallback: match on last 9 digits (handles formatting differences)
        const tail = id.replace(/\D/g, '').slice(-9);
        if (tail.length === 9)
          user = db.prepare("SELECT * FROM users WHERE phone LIKE ?").get(`%${tail}`);
      }
    }

    if (!user || !bcrypt.compareSync(String(password), user.password_hash))
      throw bad('Invalid credentials', 401);

    res.json({ ok: true, data: { token: sign(user), user: publicUser(user) } });
  } catch (e) { next(e); }
});

// GET /api/auth/me
router.get('/me', requireAuth, (req, res) => {
  res.json({ ok: true, data: publicUser(req.user) });
});

// PATCH /api/auth/me
router.patch('/me', requireAuth, (req, res, next) => {
  try {
    const { fullName, avatarUrl } = req.body || {};
    db.prepare(`UPDATE users SET full_name = COALESCE(?, full_name),
                                  avatar_url = COALESCE(?, avatar_url),
                                  updated_at = datetime('now')
                WHERE id = ?`)
      .run(fullName || null, avatarUrl || null, req.user.id);
    res.json({ ok: true, data: publicUser(db.prepare('SELECT * FROM users WHERE id = ?').get(req.user.id)) });
  } catch (e) { next(e); }
});

// POST /api/auth/logout  (stateless JWT — client just discards token)
router.post('/logout', (_req, res) => res.json({ ok: true, data: { message: 'Logged out' } }));

module.exports = router;
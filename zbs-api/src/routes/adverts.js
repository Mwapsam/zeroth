const router = require('express').Router();
const db = require('../db');
const { requireAuth, optionalAuth, requireAdmin } = require('../middleware');
const { bad, parseJSON, round2 } = require('../utils');

const TIER_PRICING = {
  free: { days: 7, price: 0 },
  silver: { days: 30, price: 150 },
  gold: { days: 90, price: 450 },
};

router.get('/pricing', (_req, res) => res.json({ ok: true, data: TIER_PRICING }));

// GET /api/adverts?category=&q=
router.get('/', (_req, res) => {
  const { category, q } = _req.query;
  const clauses = ["status = 'active'"];
  const args = [];
  if (category) { clauses.push('category = ?'); args.push(category); }
  if (q) { clauses.push('(title LIKE ? OR description LIKE ?)'); args.push(`%${q}%`, `%${q}%`); }
  const rows = db.prepare(`SELECT * FROM adverts WHERE ${clauses.join(' AND ')} ORDER BY id DESC LIMIT 100`).all(...args);
  res.json({ ok: true, data: rows, meta: { count: rows.length } });
});

router.get('/mine', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM adverts WHERE user_id = ? ORDER BY id DESC').all(req.user.id);
  const stats = {
    active: rows.filter(r => r.status === 'active').length,
    pending: rows.filter(r => r.status === 'pending').length,
    expired: rows.filter(r => r.status === 'expired').length,
    views: rows.reduce((s, r) => s + r.views, 0),
  };
  res.json({ ok: true, data: rows, meta: stats });
});

router.get('/:id', optionalAuth, (req, res, next) => {
  try {
    const a = db.prepare('SELECT * FROM adverts WHERE id = ?').get(req.params.id);
    if (!a) throw bad('Advert not found', 404);
    res.json({ ok: true, data: a });
  } catch (e) { next(e); }
});

router.post('/:id/view', (req, res, next) => {
  try {
    const a = db.prepare('SELECT id FROM adverts WHERE id = ?').get(req.params.id);
    if (!a) throw bad('Advert not found', 404);
    db.prepare('UPDATE adverts SET views = views + 1 WHERE id = ?').run(a.id);
    res.json({ ok: true });
  } catch (e) { next(e); }
});

// POST /api/adverts  (Publish Ad)
router.post('/', requireAuth, (req, res, next) => {
  try {
    const {
      title, category, description, price = 0, contact, location,
      imageUrl, tier = 'free',
    } = req.body || {};

    if (!title || !category || !description || !contact)
      throw bad('title, category, description and contact are required');
    if (!TIER_PRICING[tier]) throw bad('Invalid ad tier');

    const days = TIER_PRICING[tier].days;
    const startsAt = new Date();
    const expiresAt = new Date(startsAt.getTime() + days * 86400_000);

    const info = db.prepare(`
      INSERT INTO adverts
        (user_id, title, category, description, price, contact, location, image_url, tier, status, starts_at, expires_at)
      VALUES (?,?,?,?,?,?,?,?,?,'pending',?,?)
    `).run(req.user.id, title, category, description, round2(price), contact, location || null,
           imageUrl || null, tier, startsAt.toISOString(), expiresAt.toISOString());

    const amount = TIER_PRICING[tier].price;
    res.status(201).json({
      ok: true,
      data: {
        id: info.lastInsertRowid,
        status: 'pending',
        tier,
        amountDue: amount,
        expiresAt: expiresAt.toISOString(),
      },
    });
  } catch (e) { next(e); }
});

// ADMIN moderation
router.patch('/:id/status', requireAdmin, (req, res, next) => {
  try {
    const { status } = req.body || {};
    if (!['pending', 'active', 'expired', 'rejected'].includes(status)) throw bad('Invalid status');
    db.prepare('UPDATE adverts SET status = ? WHERE id = ?').run(status, req.params.id);
    res.json({ ok: true, data: { id: Number(req.params.id), status } });
  } catch (e) { next(e); }
});

module.exports = router;
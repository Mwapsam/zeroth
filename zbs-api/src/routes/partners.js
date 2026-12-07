const router = require('express').Router();
const db = require('../db');
const { requireAuth, requireAdmin, optionalAuth } = require('../middleware');
const { bad, parseJSON, isEmail } = require('../utils');

const SLOT_RE = /^AD([1-9]|[12]\d|30)$/;      // AD1 … AD30
const hydrate = p => p && ({
  slot: p.slot, name: p.name, category: p.category, logoUrl: p.logo_url,
  description: p.description, services: parseJSON(p.services, []),
  meta: parseJSON(p.meta, {}), active: !!p.active, featured: !!p.featured,
  views: p.views, sortOrder: p.sort_order,
});

// GET /api/partners?category=&active=1
router.get('/', (req, res) => {
  const { category, active } = req.query;
  const clauses = [];
  const args = [];
  if (category) { clauses.push('category = ?'); args.push(category); }
  if (active !== undefined) { clauses.push('active = ?'); args.push(active === '1' || active === 'true' ? 1 : 0); }
  const where = clauses.length ? 'WHERE ' + clauses.join(' AND ') : '';
  const rows = db.prepare(`SELECT * FROM partners ${where} ORDER BY sort_order ASC, slot ASC`).all(...args);
  res.json({ ok: true, data: rows.map(hydrate), meta: { count: rows.length } });
});

// GET /api/partners/:slot  (increments view counter)
router.get('/:slot', (req, res, next) => {
  try {
    const { slot } = req.params;
    if (!SLOT_RE.test(slot)) throw bad('Invalid partner slot', 400);
    const p = db.prepare('SELECT * FROM partners WHERE slot = ? AND active = 1').get(slot);
    if (!p) throw bad('Partner not found', 404);
    db.prepare('UPDATE partners SET views = views + 1 WHERE slot = ?').run(slot);
    res.json({ ok: true, data: hydrate(p) });
  } catch (e) { next(e); }
});

// POST /api/partners/:slot/apply   — "Apply Now" from the partner modal
router.post('/:slot/apply', optionalAuth, (req, res, next) => {
  try {
    const { slot } = req.params;
    if (!SLOT_RE.test(slot)) throw bad('Invalid partner slot');
    if (!db.prepare('SELECT slot FROM partners WHERE slot = ?').get(slot)) throw bad('Partner not found', 404);

    const { name, email, phone, service, notes } = req.body || {};
    if (!name || !email || !phone || !service) throw bad('Name, email, phone and service are required');
    if (!isEmail(email)) throw bad('Invalid email');

    const info = db.prepare(`
      INSERT INTO partner_applications (slot, user_id, name, email, phone, service, notes)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(slot, req.user?.id || null, name, email, phone, service, notes || null);

    res.status(201).json({ ok: true, data: { id: info.lastInsertRowid, slot, status: 'pending' } });
  } catch (e) { next(e); }
});

// POST /api/partners/register  — "Become a Partner" form
router.post('/register', (req, res, next) => {
  try {
    const b = req.body || {};
    const required = ['company', 'category', 'city', 'contactName', 'email', 'phone', 'services'];
    for (const k of required) if (!b[k]) throw bad(`Field "${k}" is required`);
    if (!isEmail(b.email)) throw bad('Invalid email');

    const info = db.prepare(`
      INSERT INTO partner_registrations
        (company, category, years, website, city, employees, contact_name, contact_role, email, phone, services, motivation)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(b.company, b.category, b.years || null, b.website || null, b.city, b.employees || null,
           b.contactName, b.contactRole || null, b.email, b.phone, b.services, b.motivation || null);

    res.status(201).json({ ok: true, data: { id: info.lastInsertRowid, status: 'pending' } });
  } catch (e) { next(e); }
});

// GET /api/partners/applications/mine
router.get('/applications/mine', requireAuth, (req, res) => {
  const rows = db.prepare('SELECT * FROM partner_applications WHERE user_id = ? ORDER BY id DESC').all(req.user.id);
  res.json({ ok: true, data: rows });
});

// ---------- ADMIN ----------
router.put('/:slot', requireAdmin, (req, res, next) => {
  try {
    const { slot } = req.params;
    if (!SLOT_RE.test(slot)) throw bad('Invalid slot');
    const b = req.body || {};
    db.prepare(`
      UPDATE partners SET
        name = COALESCE(?, name),
        category = COALESCE(?, category),
        logo_url = COALESCE(?, logo_url),
        description = COALESCE(?, description),
        services = COALESCE(?, services),
        meta = COALESCE(?, meta),
        active = COALESCE(?, active),
        featured = COALESCE(?, featured),
        sort_order = COALESCE(?, sort_order),
        updated_at = datetime('now')
      WHERE slot = ?
    `).run(b.name ?? null, b.category ?? null, b.logoUrl ?? null, b.description ?? null,
           b.services ? JSON.stringify(b.services) : null,
           b.meta ? JSON.stringify(b.meta) : null,
           b.active === undefined ? null : (b.active ? 1 : 0),
           b.featured === undefined ? null : (b.featured ? 1 : 0),
           b.sortOrder ?? null, slot);
    res.json({ ok: true, data: hydrate(db.prepare('SELECT * FROM partners WHERE slot = ?').get(slot)) });
  } catch (e) { next(e); }
});

router.get('/applications/all', requireAdmin, (_req, res) => {
  res.json({ ok: true, data: db.prepare('SELECT * FROM partner_applications ORDER BY id DESC').all() });
});

router.get('/registrations/all', requireAdmin, (_req, res) => {
  res.json({ ok: true, data: db.prepare('SELECT * FROM partner_registrations ORDER BY id DESC').all() });
});

module.exports = router;
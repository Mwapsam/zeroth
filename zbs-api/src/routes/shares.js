const router = require('express').Router();
const db = require('../db');
const { requireAuth, optionalAuth, requireAdmin } = require('../middleware');
const { debitWallet } = require('../services/wallet');
const { bad, round2 } = require('../utils');

// GET /api/shares/companies
router.get('/companies', (_req, res) => {
  const rows = db.prepare('SELECT * FROM companies WHERE active = 1 ORDER BY name').all();
  res.json({ ok: true, data: rows });
});

// POST /api/shares/calculate  { companyId, quantity }
router.post('/calculate', (req, res, next) => {
  try {
    const { companyId, quantity } = req.body || {};
    const c = db.prepare('SELECT * FROM companies WHERE id = ? AND active = 1').get(companyId);
    if (!c) throw bad('Company not found', 404);
    const qty = parseInt(quantity, 10);
    if (!(qty >= c.min_shares)) throw bad(`Minimum purchase is ${c.min_shares} shares`);
    res.json({ ok: true, data: { company: c.name, quantity: qty, unitPrice: c.price, total: round2(qty * c.price) } });
  } catch (e) { next(e); }
});

// POST /api/shares/apply  (ZBS-Stocks form)
router.post('/apply', optionalAuth, (req, res, next) => {
  try {
    const b = req.body || {};
    const c = db.prepare('SELECT * FROM companies WHERE id = ? AND active = 1').get(b.companyId);
    if (!c) throw bad('Select a valid company');

    const qty = parseInt(b.quantity, 10);
    if (!(qty >= c.min_shares)) throw bad(`Minimum purchase is ${c.min_shares} shares`);
    if (!b.fullName || !b.nrc || !b.phone || !b.email || !b.country)
      throw bad('Full name, NRC, phone, email and country are required');
    if (!b.paymentMethod) throw bad('Payment method is required');
    if (!b.agreeTerms || !b.declare) throw bad('You must accept the terms and declaration');

    const amount = round2(qty * c.price);

    const info = db.prepare(`
      INSERT INTO share_applications
        (user_id, full_name, gender, dob, nrc, country, phone, email, address,
         company_id, quantity, amount, payment_method)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
    `).run(
      req.user?.id || null, b.fullName, b.gender || null, b.dob || null, b.nrc, b.country,
      b.phone, b.email, b.address || null, c.id, qty, amount, b.paymentMethod
    );

    const appId = info.lastInsertRowid;

    // If paying from wallet, debit immediately
    if (req.user && String(b.paymentMethod).toLowerCase() === 'wallet') {
      try {
        debitWallet(req.user.id, amount, { type: 'payment', description: `Share purchase — ${c.name}` });
        db.prepare("UPDATE share_applications SET status='paid' WHERE id = ?").run(appId);
      } catch (err) {
        db.prepare("UPDATE share_applications SET status='failed' WHERE id = ?").run(appId);
        throw err;
      }
    }

    res.status(201).json({ ok: true, data: { id: appId, amount, status: 'pending', reference: `SH-${appId}` } });
  } catch (e) { next(e); }
});

// GET /api/shares/applications/mine
router.get('/applications/mine', requireAuth, (req, res) => {
  const rows = db.prepare(`
    SELECT sa.*, c.name AS company_name, c.symbol
    FROM share_applications sa JOIN companies c ON c.id = sa.company_id
    WHERE sa.user_id = ? ORDER BY sa.id DESC
  `).all(req.user.id);
  res.json({ ok: true, data: rows });
});

// GET /api/shares/holdings  ("My Shares" in the sidebar)
router.get('/holdings', requireAuth, (req, res) => {
  const rows = db.prepare(`
    SELECT h.*, c.name AS company_name, c.symbol, c.price AS current_price,
           ROUND(h.shares * c.price, 2) AS market_value
    FROM holdings h JOIN companies c ON c.id = h.company_id
    WHERE h.user_id = ? ORDER BY market_value DESC
  `).all(req.user.id);
  const totalValue = round2(rows.reduce((s, r) => s + r.market_value, 0));
  res.json({ ok: true, data: rows, meta: { totalValue } });
});

// ADMIN: approve an application -> create/update holdings
router.post('/applications/:id/approve', requireAdmin, (req, res, next) => {
  try {
    const app = db.prepare('SELECT * FROM share_applications WHERE id = ?').get(req.params.id);
    if (!app) throw bad('Application not found', 404);

    const tx = db.transaction(() => {
      db.prepare("UPDATE share_applications SET status='approved' WHERE id = ?").run(app.id);
      if (app.user_id) {
        const existing = db.prepare('SELECT * FROM holdings WHERE user_id = ? AND company_id = ?')
          .get(app.user_id, app.company_id);
        if (existing) {
          const totalShares = existing.shares + app.quantity;
          const newAvg = round2(((existing.shares * existing.avg_price) + app.amount) / totalShares);
          db.prepare(`UPDATE holdings SET shares = ?, avg_price = ?, updated_at = datetime('now')
                      WHERE id = ?`).run(totalShares, newAvg, existing.id);
        } else {
          db.prepare('INSERT INTO holdings (user_id, company_id, shares, avg_price) VALUES (?,?,?,?)')
            .run(app.user_id, app.company_id, app.quantity, round2(app.amount / app.quantity));
        }
      }
    });
    tx();
    res.json({ ok: true, data: { id: app.id, status: 'approved' } });
  } catch (e) { next(e); }
});

module.exports = router;
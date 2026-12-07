const router = require('express').Router();
const db = require('../db');
const { requireAdmin } = require('../middleware');
const { clampInt } = require('../utils');

router.get('/stats', requireAdmin, (_req, res) => {
  const one = sql => db.prepare(sql).get().n;
  res.json({
    ok: true,
    data: {
      users: one('SELECT COUNT(*) n FROM users'),
      partners: one('SELECT COUNT(*) n FROM partners WHERE active=1'),
      hubItems: one('SELECT COUNT(*) n FROM hub_items'),
      rentals: one('SELECT COUNT(*) n FROM rentals WHERE status="active"'),
      advertsActive: one('SELECT COUNT(*) n FROM adverts WHERE status="active"'),
      advertsPending: one('SELECT COUNT(*) n FROM adverts WHERE status="pending"'),
      orders: one('SELECT COUNT(*) n FROM orders'),
      walletTotal: db.prepare('SELECT ROUND(COALESCE(SUM(balance),0),2) AS v FROM wallets').get().v,
      loansPending: one('SELECT COUNT(*) n FROM loans WHERE status="pending"'),
      shareApplications: one('SELECT COUNT(*) n FROM share_applications'),
    },
  });
});

router.get('/users', requireAdmin, (req, res) => {
  const limit = clampInt(req.query.limit, 1, 200) || 50;
  const rows = db.prepare(`
    SELECT u.id, u.full_name, u.email, u.phone, u.country, u.currency, u.role, u.created_at,
           ROUND(COALESCE(w.balance,0),2) AS balance
    FROM users u LEFT JOIN wallets w ON w.user_id = u.id
    ORDER BY u.id DESC LIMIT ?
  `).all(limit);
  res.json({ ok: true, data: rows });
});

router.patch('/users/:id/role', requireAdmin, (req, res) => {
  const role = req.body?.role;
  if (!['user', 'partner', 'admin'].includes(role))
    return res.status(400).json({ ok: false, error: 'Invalid role' });
  db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, req.params.id);
  res.json({ ok: true, data: { id: Number(req.params.id), role } });
});

// Moderation queues
const QUEUES = {
  adverts: "SELECT * FROM adverts WHERE status='pending' ORDER BY id DESC",
  hubItems: "SELECT * FROM hub_items WHERE status='pending' ORDER BY id DESC",
  shareApplications: "SELECT * FROM share_applications WHERE status='pending' ORDER BY id DESC",
  partnerApplications: "SELECT * FROM partner_applications WHERE status='pending' ORDER BY id DESC",
};

router.get('/moderation/:type', requireAdmin, (req, res) => {
  const sql = QUEUES[req.params.type];
  if (!sql) return res.status(404).json({ ok: false, error: 'Unknown moderation queue' });
  res.json({ ok: true, data: db.prepare(sql).all() });
});

module.exports = router;
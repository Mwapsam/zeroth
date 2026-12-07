const router = require('express').Router();
const db = require('../db');
const { requireAuth, optionalAuth } = require('../middleware');
const payments = require('../services/payments');
const { creditWallet } = require('../services/wallet');
const { bad, ref, round2 } = require('../utils');

// POST /api/payments/initiate  { amount, method, purpose, meta }
router.post('/initiate', optionalAuth, async (req, res, next) => {
  try {
    const { amount, method = 'airtel', purpose = 'general', meta = {} } = req.body || {};
    const amt = round2(amount);
    if (!(amt >= 1)) throw bad('Amount must be at least 1.00');

    const reference = ref('PAY');
    const result = await payments.initiate({ amount: amt, method, reference, meta });

    db.prepare(`INSERT INTO payments (user_id, amount, currency, method, purpose, reference, provider_ref, status, meta)
                VALUES (?, ?, 'ZMW', ?, ?, ?, ?, ?, ?)`)
      .run(req.user?.id || null, amt, method, purpose, reference, result.providerRef, result.status, JSON.stringify(meta));

    res.status(201).json({ ok: true, data: { reference, status: result.status, providerRef: result.providerRef } });
  } catch (e) { next(e); }
});

// GET /api/payments/:reference
router.get('/:reference', optionalAuth, (req, res, next) => {
  try {
    const p = db.prepare('SELECT * FROM payments WHERE reference = ?').get(req.params.reference);
    if (!p) throw bad('Payment not found', 404);
    res.json({ ok: true, data: p });
  } catch (e) { next(e); }
});

// POST /api/payments/:reference/confirm  (client polling / mock confirm)
router.post('/:reference/confirm', requireAuth, (req, res, next) => {
  try {
    const p = db.prepare('SELECT * FROM payments WHERE reference = ?').get(req.params.reference);
    if (!p) throw bad('Payment not found', 404);
    if (p.user_id && p.user_id !== req.user.id) throw bad('Forbidden', 403);
    if (p.status === 'success') return res.json({ ok: true, data: p });

    db.prepare(`UPDATE payments SET status = 'success', updated_at = datetime('now') WHERE id = ?`).run(p.id);

    if (p.purpose === 'wallet_deposit' && p.user_id) {
      creditWallet(p.user_id, p.amount, { type: 'deposit', reference: p.reference, description: 'Payment confirmed' });
    }
    res.json({ ok: true, data: { ...p, status: 'success' } });
  } catch (e) { next(e); }
});

// POST /api/payments/webhook/:provider  (no auth — verify signature in production)
router.post('/webhook/:provider', (req, res, next) => {
  try {
    const { reference, status } = req.body || {};
    const p = db.prepare('SELECT * FROM payments WHERE reference = ?').get(reference);
    if (!p) throw bad('Unknown reference', 404);

    db.prepare(`UPDATE payments SET status = ?, updated_at = datetime('now') WHERE id = ?`)
      .run(status || 'success', p.id);

    if (status === 'success' && p.purpose === 'wallet_deposit' && p.user_id && p.status !== 'success') {
      creditWallet(p.user_id, p.amount, { type: 'deposit', reference: p.reference, description: 'Webhook credit' });
    }
    res.json({ ok: true });
  } catch (e) { next(e); }
});

module.exports = router;
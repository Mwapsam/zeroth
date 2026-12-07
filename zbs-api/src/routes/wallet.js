const router = require('express').Router();
const db = require('../db');
const { requireAuth } = require('../middleware');
const { getWallet, creditWallet, debitWallet } = require('../services/wallet');
const payments = require('../services/payments');
const { bad, ref, round2, clampInt } = require('../utils');

// GET /api/wallet
router.get('/', requireAuth, (req, res) => {
  res.json({ ok: true, data: getWallet(req.user.id) });
});

// GET /api/wallet/transactions
router.get('/transactions', requireAuth, (req, res) => {
  const limit = clampInt(req.query.limit, 1, 100) || 20;
  const offset = Math.max(0, parseInt(req.query.offset, 10) || 0);
  const rows = db.prepare(`
    SELECT * FROM transactions WHERE user_id = ?
    ORDER BY id DESC LIMIT ? OFFSET ?
  `).all(req.user.id, limit, offset);
  res.json({ ok: true, data: rows, meta: { limit, offset } });
});

// POST /api/wallet/deposit  { amount, method, phone }
router.post('/deposit', requireAuth, async (req, res, next) => {
  try {
    const { amount, method = 'airtel', phone } = req.body || {};
    const amt = round2(amount);
    if (!(amt >= 1)) throw bad('Minimum deposit is 1.00');

    const reference = ref('DEP');
    const wallet = getWallet(req.user.id);

    const payment = await payments.initiate({ amount: amt, currency: wallet.currency, method, phone, reference });

    db.prepare(`INSERT INTO payments (user_id, amount, currency, method, purpose, reference, provider_ref, status, meta)
                VALUES (?, ?, ?, ?, 'wallet_deposit', ?, ?, ?, ?)`)
      .run(req.user.id, amt, wallet.currency, method, reference, payment.providerRef, payment.status, JSON.stringify({ phone }));

    if (payment.status === 'success') {
      const result = creditWallet(req.user.id, amt, { type: 'deposit', reference, description: `Deposit via ${method}` });
      return res.json({ ok: true, data: { reference, status: 'success', ...result } });
    }
    res.json({ ok: true, data: { reference, status: payment.status } });
  } catch (e) { next(e); }
});

// POST /api/wallet/withdraw  { amount, method, destination }
router.post('/withdraw', requireAuth, (req, res, next) => {
  try {
    const { amount, method = 'airtel', destination } = req.body || {};
    const amt = round2(amount);
    if (!(amt >= 1)) throw bad('Minimum withdrawal is 1.00');
    if (!destination) throw bad('Destination (phone/account) is required');

    const result = debitWallet(req.user.id, amt, {
      type: 'withdraw',
      description: `Withdrawal via ${method}`,
      meta: { method, destination },
    });
    res.json({ ok: true, data: { ...result, status: 'processing', method, destination } });
  } catch (e) { next(e); }
});

module.exports = router;
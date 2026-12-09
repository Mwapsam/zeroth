const escapeRegex = require('../utils/escapeRegex');
const express = require('express');
const { body, param } = require('express-validator');
const router = express.Router();
const { nanoid } = require('nanoid');

const Transaction = require('../models/Transaction');
const { requireAuth, requireRole } = require('../middleware/auth');
const walletBridge = require('../utils/walletBridge');
const { getProvider } = require('../services/paymentProvider');
const notify = require('../utils/notify');
const { asyncHandler } = require('../middleware/errorHandler');
const { handleValidation } = require('../middleware/validate');
const { TX_TYPES, TX_STATUS } = require('../config/constants');

router.get('/', requireAuth, asyncHandler(async (req, res) => {
  const wallet = await walletBridge.getWallet(req.user);
  res.json({ success: true, wallet });
}));

router.get('/transactions', requireAuth, asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page || '1', 10));
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || '20', 10)));
  const filter = { user: req.user._id };
  if (req.query.type) filter.type = String(req.query.type);
  if (req.query.status) filter.status = String(req.query.status);
  // e.g. kind=chess matches chess-entry, chess-refund and chess-prize.
  if (req.query.kind) filter['metadata.kind'] = { $regex: '^' + escapeRegex(String(req.query.kind).slice(0, 40)) };

  const [items, total] = await Promise.all([
    Transaction.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    Transaction.countDocuments(filter)
  ]);
  res.json({ success: true, total, page, limit, items });
}));

/**
 * Deposit: records a PENDING deposit and returns payment instructions.
 * The balance is credited only when an admin (or, later, a provider webhook)
 * confirms the payment via POST /admin/transactions/:id/approve.
 */
router.post(
  '/deposit',
  requireAuth,
  [body('amount').isFloat({ gt: 0, max: 1000000 }), body('provider').optional().isString().isLength({ max: 40 })],
  handleValidation,
  asyncHandler(async (req, res) => {
    const provider = getProvider();
    const reference = `DEP-${nanoid(10)}`;
    const amount = walletBridge.round2(req.body.amount);
    const wallet = await walletBridge.getWallet(req.user);
    const result = await provider.initiateCollection({
      amount,
      currency: wallet.currency,
      reference,
      user: req.user,
      method: req.body.provider
    });
    const { tx } = await walletBridge.createPendingDeposit(req.user, amount, {
      reference,
      provider: req.body.provider || provider.name,
      providerRef: result.providerRef,
      description: `Wallet deposit via ${req.body.provider || provider.name}`
    });
    res.status(202).json({
      success: true,
      message: 'Deposit pending confirmation',
      instructions: result.instructions,
      wallet,
      transaction: tx
    });
  })
);

/**
 * Withdraw: funds are debited immediately (held) and the withdrawal stays
 * PENDING until an admin marks the payout as sent (approve) or rejects it,
 * which returns the funds.
 */
router.post(
  '/withdraw',
  requireAuth,
  [body('amount').isFloat({ gt: 0, max: 1000000 }), body('destination').optional().isString().isLength({ max: 120 })],
  handleValidation,
  asyncHandler(async (req, res) => {
    const reference = `WDR-${nanoid(10)}`;
    const { wallet, tx } = await walletBridge.debitTx(req.user, req.body.amount, {
      type: TX_TYPES.WITHDRAWAL,
      status: TX_STATUS.PENDING,
      reference,
      provider: 'manual',
      description: 'Wallet withdrawal',
      metadata: { destination: req.body.destination }
    });
    await getProvider().initiatePayout({
      amount: tx.amount,
      currency: wallet.currency,
      reference,
      user: req.user,
      destination: req.body.destination
    });
    res.status(202).json({ success: true, message: 'Withdrawal pending payout', wallet, transaction: tx });
  })
);

/* ---------- Admin: settle pending deposits / withdrawals ---------- */
router.get('/admin/transactions', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page || '1', 10));
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || '50', 10)));
  const filter = { status: String(req.query.status || TX_STATUS.PENDING) };
  if (req.query.type) filter.type = String(req.query.type);
  const [items, total] = await Promise.all([
    Transaction.find(filter).populate('user', 'fullName phone email').sort({ createdAt: 1 })
      .skip((page - 1) * limit).limit(limit),
    Transaction.countDocuments(filter)
  ]);
  res.json({ success: true, total, page, limit, items });
}));

router.post(
  '/admin/transactions/:id/:action(approve|reject)',
  requireAuth,
  requireRole('admin'),
  [param('id').isMongoId(), body('note').optional().isString().isLength({ max: 200 })],
  handleValidation,
  asyncHandler(async (req, res) => {
    const approve = req.params.action === 'approve';
    const { tx, wallet } = await walletBridge.settlePending(req.params.id, approve, { note: req.body.note });
    await notify(tx.user, {
      title: approve ? 'Wallet transaction confirmed' : 'Wallet transaction rejected',
      message: `${tx.type} of ${tx.currency} ${tx.amount} (${tx.reference}) was ${tx.status}.`,
      category: 'payment'
    });
    res.json({ success: true, transaction: tx, wallet });
  })
);

/* ---------- Provider webhook (stub until a real provider is added) ---------- */
router.post('/webhook/:provider', asyncHandler(async (req, res) => {
  const event = await getProvider(req.params.provider).verifyWebhook(req);
  const tx = await Transaction.findOne({ reference: event.reference, status: TX_STATUS.PENDING });
  if (!tx) return res.json({ success: true, ignored: true });
  await walletBridge.settlePending(tx._id, event.status === 'completed', { note: event.providerRef });
  res.json({ success: true });
}));

module.exports = router;

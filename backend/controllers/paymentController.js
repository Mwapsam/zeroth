/* ============================================================
   PAYMENT CONTROLLER
   ============================================================ */
const Payment = require('../models/Payment');
const { asyncHandler, paginate, generateRef } = require('../utils/helpers');
const walletBridge = require('../utils/walletBridge');
const { TX_TYPES } = require('../config/constants');
const { getProvider } = require('../services/paymentProvider');
const notify = require('../utils/notify');

/* ============================================================
   CREATE
   ============================================================ */
exports.create = asyncHandler(async (req, res) => {
    if (!req.user) {
        return res.status(401).json({ success: false, message: 'Not authenticated' });
    }

    const { method, purpose, relatedId, metadata } = req.body || {};
    const amt = walletBridge.round2(req.body && req.body.amount);

    if (!amt || amt <= 0) {
        return res.status(400).json({ success: false, message: 'Invalid amount' });
    }
    if (method === 'wallet' && purpose === 'wallet-topup') {
        return res.status(400).json({ success: false, message: 'Cannot top up the wallet from the wallet' });
    }

    const wallet = await walletBridge.getWallet(req.user);
    const payment = await Payment.create({
        user: req.user._id,
        amount: amt,
        currency: wallet.currency,
        method,
        purpose,
        relatedId,
        metadata,
        reference: generateRef('PAY'),
        status: 'pending'
    });

    if (method === 'wallet') {
        // Paid from the wallet: debit now, atomically.
        try {
            const { tx } = await walletBridge.debitTx(req.user, amt, {
                type: TX_TYPES.PURCHASE,
                description: purpose || 'Payment',
                metadata: { paymentRef: payment.reference, relatedId }
            });
            payment.status = 'completed';
            payment.paidAt = new Date();
            payment.walletTx = tx._id;
            await payment.save();
        } catch (err) {
            payment.status = 'failed';
            await payment.save();
            return res.status(err.status || 400).json({ success: false, message: err.message });
        }
        return res.status(201).json({ success: true, message: 'Payment completed', payment: toObj(payment) });
    }

    // External method (mobile money, bank, card): stays PENDING until confirmed.
    const result = await getProvider().initiateCollection({
        amount: amt,
        currency: wallet.currency,
        reference: payment.reference,
        user: req.user,
        method
    });
    if (result.providerRef) {
        payment.metadata = { ...(payment.metadata || {}), providerRef: result.providerRef };
        await payment.save();
    }
    res.status(202).json({
        success: true,
        message: 'Payment pending confirmation',
        instructions: result.instructions,
        payment: toObj(payment)
    });
});

function toObj(p) {
    const obj = p.toObject();
    obj.id = String(obj._id);
    return obj;
}

/* ============================================================
   CONFIRM / REJECT a pending external payment (admin)
   ============================================================ */
exports.confirm = asyncHandler(async (req, res) => {
    const p = await Payment.findOneAndUpdate(
        { _id: req.params.id, status: 'pending', method: { $ne: 'wallet' } },
        { $set: { status: 'completed', paidAt: new Date() } },
        { new: true }
    );
    if (!p) return res.status(409).json({ success: false, message: 'Payment is not pending' });

    if (p.purpose === 'wallet-topup') {
        try {
            const { tx } = await walletBridge.creditTx(p.user, p.amount, {
                type: TX_TYPES.DEPOSIT,
                provider: p.method,
                description: `Wallet top-up via ${p.method}`,
                metadata: { paymentRef: p.reference }
            });
            p.walletTx = tx._id;
            await p.save();
        } catch (err) {
            await Payment.updateOne({ _id: p._id }, { $set: { status: 'pending' }, $unset: { paidAt: 1 } });
            throw err;
        }
    }
    await notify(p.user, { title: 'Payment confirmed', message: `Payment ${p.reference} confirmed.`, category: 'payment' });
    res.json({ success: true, message: 'Payment confirmed', payment: toObj(p) });
});

exports.reject = asyncHandler(async (req, res) => {
    const p = await Payment.findOneAndUpdate(
        { _id: req.params.id, status: 'pending' },
        { $set: { status: 'failed' } },
        { new: true }
    );
    if (!p) return res.status(409).json({ success: false, message: 'Payment is not pending' });
    await notify(p.user, { title: 'Payment rejected', message: `Payment ${p.reference} was rejected.`, category: 'payment' });
    res.json({ success: true, message: 'Payment rejected', payment: toObj(p) });
});

/* ============================================================
   LIST ALL (admin): defaults to pending external payments
   ============================================================ */
exports.listAll = asyncHandler(async (req, res) => {
    const { page, limit, skip } = paginate(req.query);
    const filter = { status: String(req.query.status || 'pending') };
    if (filter.status === 'pending') filter.method = { $ne: 'wallet' };
    if (req.query.purpose) filter.purpose = String(req.query.purpose);
    const [payments, total] = await Promise.all([
        Payment.find(filter).populate('user', 'fullName phone email').skip(skip).limit(limit).sort({ createdAt: 1 }),
        Payment.countDocuments(filter)
    ]);
    res.json({ success: true, total, page, limit, items: payments.map(toObj) });
});

/* ============================================================
   LIST MINE
   ============================================================ */
exports.listMine = asyncHandler(async (req, res) => {
    if (!req.user) {
        return res.status(401).json({ success: false, message: 'Not authenticated' });
    }

    const { page, limit, skip } = paginate(req.query);
    const filter = { user: req.user._id };
    if (req.query.status) filter.status = String(req.query.status);
    if (req.query.purpose) filter.purpose = String(req.query.purpose);

    const [payments, total] = await Promise.all([
        Payment.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }),
        Payment.countDocuments(filter)
    ]);

    res.json({
        success: true,
        total,
        page,
        payments: payments.map((p) => {
            const obj = p.toObject();
            obj.id = String(obj._id);
            return obj;
        })
    });
});

/* ============================================================
   GET ONE
   ============================================================ */
exports.getOne = asyncHandler(async (req, res) => {
    if (!req.user) {
        return res.status(401).json({ success: false, message: 'Not authenticated' });
    }

    const p = await Payment.findOne({
        _id: req.params.id,
        user: req.user._id
    });

    if (!p) {
        return res.status(404).json({ success: false, message: 'Payment not found' });
    }
    res.json({ success: true, payment: p });
});

/* ============================================================
   WALLET
   ============================================================ */
exports.wallet = asyncHandler(async (req, res) => {
    if (!req.user) {
        return res.status(401).json({ success: false, message: 'Not authenticated' });
    }

    const wallet = await walletBridge.getWallet(req.user);
    res.json({ success: true, wallet: walletBridge.toLegacy(wallet) });
});

/* ============================================================
   REFUND (admin)
   ============================================================ */
exports.refund = asyncHandler(async (req, res) => {
    // Atomic flip so concurrent refunds cannot both succeed.
    const p = await Payment.findOneAndUpdate(
        { _id: req.params.id, status: 'completed' },
        { $set: { status: 'refunded', refundedAt: new Date() } },
        { new: true }
    );
    if (!p) {
        return res.status(409).json({ success: false, message: 'Only completed payments can be refunded' });
    }

    // Only money that actually left the wallet goes back to the wallet.
    // External payments are refunded through the original channel (manual payout).
    if (p.method === 'wallet' && p.walletTx) {
        try {
            await walletBridge.credit(p.user, p.amount, {
                type: TX_TYPES.REFUND,
                allowFrozen: true,
                description: `Refund of ${p.reference}`,
                metadata: { paymentRef: p.reference }
            });
        } catch (err) {
            await Payment.updateOne({ _id: p._id }, { $set: { status: 'completed' }, $unset: { refundedAt: 1 } });
            throw err;
        }
    } else {
        await getProvider().initiatePayout({
            amount: p.amount, currency: p.currency, reference: `${p.reference}-RF`, user: p.user
        });
    }

    await notify(p.user, { title: 'Payment refunded', message: `Payment ${p.reference} was refunded.`, category: 'payment' });
    res.json({ success: true, message: 'Refunded', payment: p });
});

/*
 * Single money path for the whole API.
 *
 * Balances live in models/Wallet.js and the audit trail in
 * models/Transaction.js. Every balance change MUST go through debit()/credit()
 * here so that:
 *   - the balance change is atomic (conditional $inc, no read-modify-write),
 *   - a wallet can never go negative or be moved while frozen,
 *   - every change has a Transaction row; if writing that row fails the
 *     balance change is reversed so money never moves without a record.
 */
const Wallet = require('../models/Wallet');
const Transaction = require('../models/Transaction');
const { TX_TYPES, TX_STATUS, CURRENCIES } = require('../config/constants');
const { generateRef } = require('./helpers');
const logger = require('./logger');

const round2 = (n) => Math.round(Number(n) * 100) / 100;

function httpError(status, message) {
  return Object.assign(new Error(message), { status });
}

/** Returns the user's wallet, creating it on first use. */
async function getWallet(user) {
  const userId = user._id || user;
  const currency =
    user.currency || (CURRENCIES[user.country] && CURRENCIES[user.country].code) || 'ZMW';
  return Wallet.findOneAndUpdate(
    { user: userId },
    { $setOnInsert: { user: userId, currency } },
    { new: true, upsert: true, setDefaultsOnInsert: true }
  );
}

async function writeTx(wallet, type, amount, opts) {
  return Transaction.create({
    user: wallet.user,
    wallet: wallet._id,
    type,
    status: opts.status || TX_STATUS.COMPLETED,
    amount,
    currency: wallet.currency,
    reference: opts.reference || generateRef('TX'),
    provider: opts.provider,
    providerRef: opts.providerRef,
    description: opts.description && String(opts.description).slice(0, 300),
    metadata: opts.metadata,
    balanceAfter: wallet.balance
  });
}

async function applyDelta(user, delta, type, opts) {
  const existing = await getWallet(user);
  const filter = { _id: existing._id };
  if (!opts.allowFrozen) filter.isFrozen = false;
  if (delta < 0) filter.balance = { $gte: -delta };

  const wallet = await Wallet.findOneAndUpdate(filter, { $inc: { balance: delta } }, { new: true });
  if (!wallet) {
    if (existing.isFrozen && !opts.allowFrozen) throw httpError(403, 'Wallet is frozen');
    throw httpError(400, 'Insufficient wallet balance');
  }
  try {
    const tx = await writeTx(wallet, type, Math.abs(delta), opts);
    return { wallet, tx };
  } catch (err) {
    // Compensate: never leave money moved without an audit record.
    await Wallet.updateOne({ _id: wallet._id }, { $inc: { balance: -delta } }).catch((e) =>
      logger.error('walletBridge compensation failed', e)
    );
    throw err;
  }
}

/**
 * Atomically debits the wallet. Throws status 400 'Insufficient wallet balance'
 * or 403 'Wallet is frozen'. Returns { wallet, tx }.
 */
async function debitTx(user, amount, { type = TX_TYPES.PURCHASE, ...opts } = {}) {
  const amt = round2(amount);
  if (!(amt > 0)) throw httpError(400, 'Invalid amount');
  return applyDelta(user, -amt, type, opts);
}

/** Atomically credits the wallet. Returns { wallet, tx }. */
async function creditTx(user, amount, { type = TX_TYPES.DEPOSIT, ...opts } = {}) {
  const amt = round2(amount);
  if (!(amt > 0)) throw httpError(400, 'Invalid amount');
  return applyDelta(user, amt, type, opts);
}

/**
 * Records a deposit that has NOT been paid yet (no balance change).
 * The balance is only credited by confirmPendingDeposit().
 */
async function createPendingDeposit(user, amount, opts = {}) {
  const amt = round2(amount);
  if (!(amt > 0)) throw httpError(400, 'Invalid amount');
  const wallet = await getWallet(user);
  if (wallet.isFrozen) throw httpError(403, 'Wallet is frozen');
  const tx = await writeTx(wallet, TX_TYPES.DEPOSIT, amt, { ...opts, status: TX_STATUS.PENDING });
  return { wallet, tx };
}

/**
 * Settles a pending transaction exactly once.
 *  - deposit  + approve -> credit wallet, tx completed
 *  - deposit  + reject  -> tx failed (no balance change)
 *  - withdrawal + approve -> tx completed (funds were already held/debited)
 *  - withdrawal + reject  -> refund held funds, tx reversed
 * The status flip is a conditional update so concurrent calls cannot double-settle.
 */
async function settlePending(txId, approve, { note } = {}) {
  const nextStatus = approve
    ? TX_STATUS.COMPLETED
    : null; // computed per type below
  const current = await Transaction.findById(txId);
  if (!current) throw httpError(404, 'Transaction not found');
  if (current.status !== TX_STATUS.PENDING) throw httpError(409, `Transaction already ${current.status}`);
  if (![TX_TYPES.DEPOSIT, TX_TYPES.WITHDRAWAL].includes(current.type)) {
    throw httpError(400, 'Only deposits and withdrawals can be settled');
  }

  const status =
    nextStatus || (current.type === TX_TYPES.DEPOSIT ? TX_STATUS.FAILED : TX_STATUS.REVERSED);
  const tx = await Transaction.findOneAndUpdate(
    { _id: txId, status: TX_STATUS.PENDING },
    { $set: { status, 'metadata.settledAt': new Date(), 'metadata.note': note } },
    { new: true }
  );
  if (!tx) throw httpError(409, 'Transaction already settled');

  const delta =
    (tx.type === TX_TYPES.DEPOSIT && approve && tx.amount) ||
    (tx.type === TX_TYPES.WITHDRAWAL && !approve && tx.amount) ||
    0;
  if (!delta) return { tx, wallet: await Wallet.findById(tx.wallet) };

  const wallet = await Wallet.findByIdAndUpdate(tx.wallet, { $inc: { balance: delta } }, { new: true });
  if (!wallet) {
    await Transaction.updateOne({ _id: tx._id }, { $set: { status: TX_STATUS.PENDING } });
    throw httpError(404, 'Wallet not found');
  }
  tx.balanceAfter = wallet.balance;
  await tx.save();
  return { tx, wallet };
}

// Back-compat wrappers returning only the wallet.
const debit = async (...a) => (await debitTx(...a)).wallet;
const credit = async (...a) => (await creditTx(...a)).wallet;

/** Shape compatible with the legacy `user.wallet` response field. */
function toLegacy(wallet) {
  return { balance: wallet.balance, currency: wallet.currency };
}

module.exports = {
  getWallet,
  debit,
  credit,
  debitTx,
  creditTx,
  createPendingDeposit,
  settlePending,
  toLegacy,
  round2
};

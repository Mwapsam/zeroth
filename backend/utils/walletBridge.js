/*
 * Wallet bridge for the legacy controllers (payments, etf, bets).
 *
 * The v3 data model keeps balances in models/Wallet.js and an audit trail in
 * models/Transaction.js. Legacy code used to mutate `user.wallet.balance`
 * directly; it now goes through these helpers so every balance change is
 * reflected in the same wallet the /api/wallet endpoints read.
 */
const Wallet = require('../models/Wallet');
const Transaction = require('../models/Transaction');
const { TX_TYPES, TX_STATUS, CURRENCIES } = require('../config/constants');
const { generateRef } = require('./helpers');

const round2 = (n) => Math.round(n * 100) / 100;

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

async function record(wallet, type, amount, description, metadata) {
  return Transaction.create({
    user: wallet.user,
    wallet: wallet._id,
    type,
    status: TX_STATUS.COMPLETED,
    amount,
    currency: wallet.currency,
    reference: generateRef('TX'),
    description: description && String(description).slice(0, 300),
    metadata,
    balanceAfter: wallet.balance
  });
}

/**
 * Atomically debits the wallet. Throws an Error with status 400 and
 * message 'Insufficient wallet balance' if funds are short or the wallet
 * is frozen, so callers can surface it as-is.
 */
async function debit(user, amount, { type = TX_TYPES.PURCHASE, description, metadata } = {}) {
  const amt = round2(Number(amount));
  if (!(amt > 0)) throw Object.assign(new Error('Invalid amount'), { status: 400 });
  const existing = await getWallet(user);
  const wallet = await Wallet.findOneAndUpdate(
    { _id: existing._id, isFrozen: false, balance: { $gte: amt } },
    { $inc: { balance: -amt } },
    { new: true }
  );
  if (!wallet) {
    throw Object.assign(new Error('Insufficient wallet balance'), { status: 400 });
  }
  await record(wallet, type, amt, description, metadata);
  return wallet;
}

async function credit(user, amount, { type = TX_TYPES.DEPOSIT, description, metadata } = {}) {
  const amt = round2(Number(amount));
  if (!(amt > 0)) throw Object.assign(new Error('Invalid amount'), { status: 400 });
  const existing = await getWallet(user);
  const wallet = await Wallet.findByIdAndUpdate(
    existing._id,
    { $inc: { balance: amt } },
    { new: true }
  );
  await record(wallet, type, amt, description, metadata);
  return wallet;
}

/** Shape compatible with the legacy `user.wallet` response field. */
function toLegacy(wallet) {
  return { balance: wallet.balance, currency: wallet.currency };
}

module.exports = { getWallet, debit, credit, toLegacy };

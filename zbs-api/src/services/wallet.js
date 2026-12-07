const db = require('../db');
const { round2, ref, bad } = require('../utils');

function getWallet(userId) {
  const w = db.prepare('SELECT * FROM wallets WHERE user_id = ?').get(userId);
  if (!w) throw bad('Wallet not found', 404);
  return { userId: w.user_id, balance: round2(w.balance), currency: w.currency };
}

const creditWallet = db.transaction((userId, amount, opts = {}) => {
  amount = round2(amount);
  if (!(amount > 0)) throw bad('Amount must be greater than zero');
  const w = db.prepare('SELECT * FROM wallets WHERE user_id = ?').get(userId);
  if (!w) throw bad('Wallet not found', 404);

  db.prepare(`UPDATE wallets SET balance = balance + ?, updated_at = datetime('now') WHERE user_id = ?`)
    .run(amount, userId);

  const reference = opts.reference || ref('TX');
  db.prepare(`INSERT INTO transactions (user_id, type, amount, currency, status, reference, description, meta)
              VALUES (?, ?, ?, ?, 'success', ?, ?, ?)`)
    .run(userId, opts.type || 'deposit', amount, w.currency, reference,
         opts.description || 'Wallet credit', JSON.stringify(opts.meta || {}));

  return { reference, balance: round2(w.balance + amount), currency: w.currency };
});

const debitWallet = db.transaction((userId, amount, opts = {}) => {
  amount = round2(amount);
  if (!(amount > 0)) throw bad('Amount must be greater than zero');
  const w = db.prepare('SELECT * FROM wallets WHERE user_id = ?').get(userId);
  if (!w) throw bad('Wallet not found', 404);
  if (round2(w.balance) < amount) throw bad('Insufficient wallet balance', 402);

  db.prepare(`UPDATE wallets SET balance = balance - ?, updated_at = datetime('now') WHERE user_id = ?`)
    .run(amount, userId);

  const reference = opts.reference || ref('TX');
  db.prepare(`INSERT INTO transactions (user_id, type, amount, currency, status, reference, description, meta)
              VALUES (?, ?, ?, ?, 'success', ?, ?, ?)`)
    .run(userId, opts.type || 'payment', amount, w.currency, reference,
         opts.description || 'Wallet debit', JSON.stringify(opts.meta || {}));

  return { reference, balance: round2(w.balance - amount), currency: w.currency };
});

module.exports = { getWallet, creditWallet, debitWallet};
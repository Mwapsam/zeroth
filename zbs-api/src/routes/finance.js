const router = require('express').Router();
const db = require('../db');
const { requireAuth } = require('../middleware');
const { debitWallet, creditWallet } = require('../services/wallet');
const { bad, round2 } = require('../utils');

/* ------------------------------ LOANS ------------------------------ */

const LOAN_PRODUCTS = [
  { id: 'personal', name: 'Personal Loan', min: 500, max: 50000, rate: 18, terms: [3, 6, 12, 24] },
  { id: 'business', name: 'Business Loan', min: 2000, max: 250000, rate: 15, terms: [6, 12, 24, 36] },
  { id: 'agri', name: 'Agricultural Loan', min: 1000, max: 100000, rate: 12, terms: [6, 12, 18] },
  { id: 'emergency', name: 'Emergency Loan', min: 200, max: 10000, rate: 24, terms: [1, 3, 6] },
];

function annuity(P, annualPct, n) {
  const r = annualPct / 100 / 12;
  if (r === 0) return P / n;
  return P * r / (1 - Math.pow(1 + r, -n));
}

router.get('/loans/products', (_req, res) => res.json({ ok: true, data: LOAN_PRODUCTS }));

// POST /api/finance/loans/quote  { amount, termMonths, product }
router.post('/loans/quote', (req, res, next) => {
  try {
    const { amount, termMonths, product = 'personal' } = req.body || {};
    const p = LOAN_PRODUCTS.find(x => x.id === product);
    if (!p) throw bad('Unknown loan product');
    const amt = round2(amount);
    const n = parseInt(termMonths, 10);
    if (!(amt >= p.min && amt <= p.max)) throw bad(`Amount must be between ${p.min} and ${p.max}`);
    if (!p.terms.includes(n)) throw bad(`Term must be one of: ${p.terms.join(', ')} months`);

    const monthly = round2(annuity(amt, p.rate, n));
    res.json({ ok: true, data: { amount: amt, termMonths: n, rate: p.rate, monthlyPayment: monthly, totalRepayable: round2(monthly * n) } });
  } catch (e) { next(e); }
});

// POST /api/finance/loans/apply
router.post('/loans/apply', requireAuth, (req, res, next) => {
  try {
    const { amount, termMonths, product = 'personal', purpose } = req.body || {};
    const p = LOAN_PRODUCTS.find(x => x.id === product);
    if (!p) throw bad('Unknown loan product');
    const amt = round2(amount);
    const n = parseInt(termMonths, 10);
    if (!(amt >= p.min && amt <= p.max)) throw bad(`Amount must be between ${p.min} and ${p.max}`);
    if (!p.terms.includes(n)) throw bad(`Term must be one of: ${p.terms.join(', ')} months`);

    const monthly = round2(annuity(amt, p.rate, n));
    const info = db.prepare(`
      INSERT INTO loans (user_id, amount, term_months, interest_rate, monthly_payment, total_repayable, purpose)
      VALUES (?,?,?,?,?,?,?)
    `).run(req.user.id, amt, n, p.rate, monthly, round2(monthly * n), purpose || null);

    res.status(201).json({ ok: true, data: { id: info.lastInsertRowid, status: 'pending', monthlyPayment: monthly } });
  } catch (e) { next(e); }
});

router.get('/loans/mine', requireAuth, (req, res) => {
  res.json({ ok: true, data: db.prepare('SELECT * FROM loans WHERE user_id = ? ORDER BY id DESC').all(req.user.id) });
});

/* ------------------------------- ETF ------------------------------- */

router.get('/etf/assets', (_req, res) => {
  res.json({ ok: true, data: db.prepare('SELECT * FROM etf_assets ORDER BY symbol').all() });
});

// POST /api/finance/etf/orders  { symbol, side: 'buy'|'sell', quantity }
router.post('/etf/orders', requireAuth, (req, res, next) => {
  try {
    const { symbol, side, quantity } = req.body || {};
    if (!['buy', 'sell'].includes(side)) throw bad('side must be "buy" or "sell"');
    const asset = db.prepare('SELECT * FROM etf_assets WHERE symbol = ?').get(String(symbol || '').toUpperCase());
    if (!asset) throw bad('ETF asset not found', 404);
    const qty = Number(quantity);
    if (!(qty > 0)) throw bad('Quantity must be positive');

    const total = round2(qty * asset.price);

    if (side === 'buy') {
      debitWallet(req.user.id, total, { type: 'payment', description: `ETF buy ${symbol}` });
    } else {
      creditWallet(req.user.id, total, { type: 'payout', description: `ETF sell ${symbol}` });
    }

    const info = db.prepare(`
      INSERT INTO etf_orders (user_id, asset_id, side, quantity, price, total)
      VALUES (?,?,?,?,?,?)
    `).run(req.user.id, asset.id, side, qty, asset.price, total);

    res.status(201).json({ ok: true, data: { id: info.lastInsertRowid, side, symbol, quantity: qty, price: asset.price, total } });
  } catch (e) { next(e); }
});

router.get('/etf/orders', requireAuth, (req, res) => {
  res.json({ ok: true, data: db.prepare(`
    SELECT o.*, a.symbol, a.name FROM etf_orders o JOIN etf_assets a ON a.id = o.asset_id
    WHERE o.user_id = ? ORDER BY o.id DESC
  `).all(req.user.id) });
});

/* ------------------------------- BETS ------------------------------ */

router.get('/bets/markets', (_req, res) => {
  res.json({ ok: true, data: db.prepare("SELECT * FROM bet_markets WHERE status = 'open' ORDER BY id DESC").all() });
});

// POST /api/finance/bets/slips  { marketId, selection: 'home'|'draw'|'away', stake }
router.post('/bets/slips', requireAuth, (req, res, next) => {
  try {
    const { marketId, selection, stake } = req.body || {};
    const market = db.prepare('SELECT * FROM bet_markets WHERE id = ? AND status = ?').get(marketId, 'open');
    if (!market) throw bad('Market not available', 404);
    const oddsMap = { home: market.odds_home, draw: market.odds_draw, away: market.odds_away };
    const odds = oddsMap[selection];
    if (!odds) throw bad('selection must be home, draw or away');

    const amount = round2(stake);
    if (!(amount >= 1)) throw bad('Minimum stake is 1.00');

    debitWallet(req.user.id, amount, { type: 'payment', description: `Bet slip — ${market.title}` });

    const info = db.prepare(`
      INSERT INTO bet_slips (user_id, market_id, selection, stake, odds, potential_return)
      VALUES (?,?,?,?,?,?)
    `).run(req.user.id, market.id, selection, amount, odds, round2(amount * odds));

    res.status(201).json({ ok: true, data: { id: info.lastInsertRowid, odds, potentialReturn: round2(amount * odds) } });
  } catch (e) { next(e); }
});

router.get('/bets/slips', requireAuth, (req, res) => {
  res.json({ ok: true, data: db.prepare(`
    SELECT s.*, m.title FROM bet_slips s JOIN bet_markets m ON m.id = s.market_id
    WHERE s.user_id = ? ORDER BY s.id DESC
  `).all(req.user.id) });
});

module.exports = router;
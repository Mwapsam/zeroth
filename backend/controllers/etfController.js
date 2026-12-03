/* ============================================================
   ETF CONTROLLER
   ============================================================ */
const { ETFCompany, ETFExchange } = require('../models/ETF');
const User = require('../models/User');
const Payment = require('../models/Payment');
const { asyncHandler, paginate, generateRef } = require('../utils/helpers');
const walletBridge = require('../utils/walletBridge');
const escapeRegex = require('../utils/escapeRegex');
const { TX_TYPES } = require('../config/constants');

const COMMISSION_RATE = 0.015;

/* ============================================================
   LIST EXCHANGES
   ============================================================ */
exports.listExchanges = asyncHandler(async (_req, res) => {
    const exchanges = await ETFExchange.find({ isActive: true });
    res.json({ success: true, exchanges });
});

/* ============================================================
   LIST COMPANIES
   ============================================================ */
exports.listCompanies = asyncHandler(async (req, res) => {
    const { exchange, q, sector } = req.query;
    const { page, limit, skip } = paginate(req.query);

    const filter = { isActive: true };
    if (exchange) filter.exchange = String(exchange);
    if (sector) filter.sector = String(sector);
    if (q) {
        filter.$or = [
            { name: { $regex: escapeRegex(q), $options: 'i' } },
            { symbol: { $regex: escapeRegex(q), $options: 'i' } }
        ];
    }

    const [companies, total] = await Promise.all([
        ETFCompany.find(filter).skip(skip).limit(limit).sort({ symbol: 1 }),
        ETFCompany.countDocuments(filter)
    ]);

    res.json({ success: true, total, page, companies });
});

/* ============================================================
   GET COMPANY
   ============================================================ */
exports.getCompany = asyncHandler(async (req, res) => {
    const symbol = String(req.params.symbol || '').toUpperCase();
    const company = await ETFCompany.findOne({ symbol });
    if (!company) {
        return res.status(404).json({ success: false, message: 'Company not found' });
    }
    res.json({ success: true, company, commission: COMMISSION_RATE });
});

/* ============================================================
   LIVE PRICES
   ============================================================ */
exports.livePrices = asyncHandler(async (_req, res) => {
    const companies = await ETFCompany.find({ isActive: true }).select(
        'symbol name exchange price currency change changePercent previousClose'
    );

    const updated = companies.map((c) => {
        const drift = (Math.random() - 0.5) * 0.02;
        const price = +(c.price * (1 + drift)).toFixed(4);
        const prev = c.previousClose || c.price;
        const change = +(price - prev).toFixed(4);
        const changePercent = +((change / prev) * 100).toFixed(3);
        return {
            symbol: c.symbol, name: c.name, exchange: c.exchange,
            price, currency: c.currency, change, changePercent,
            updatedAt: new Date().toISOString()
        };
    });

    res.json({ success: true, updatedAt: new Date().toISOString(), companies: updated });
});

/* ============================================================
   BUY
   Money is rounded to 2 dp (same as the wallet). The wallet is debited
   atomically first; the holding is then updated with an optimistic
   concurrency check, and the debit is refunded if that fails.
   ============================================================ */
const r2 = (n) => Math.round(Number(n) * 100) / 100;

async function addHolding(userId, company, qty) {
    for (let attempt = 0; attempt < 5; attempt++) {
        const user = await User.findById(userId).select('etfHoldings');
        const existing = user.etfHoldings.find((h) => h.symbol === company.symbol);
        if (existing) {
            const newShares = existing.shares + qty;
            const avgPrice = +((existing.avgPrice * existing.shares + company.price * qty) / newShares).toFixed(4);
            const r = await User.updateOne(
                { _id: userId, etfHoldings: { $elemMatch: { symbol: company.symbol, shares: existing.shares } } },
                { $set: { 'etfHoldings.$.shares': newShares, 'etfHoldings.$.avgPrice': avgPrice } }
            );
            if (r.modifiedCount) return;
        } else {
            const r = await User.updateOne(
                { _id: userId, 'etfHoldings.symbol': { $ne: company.symbol } },
                {
                    $push: {
                        etfHoldings: {
                            symbol: company.symbol,
                            company: company.name,
                            shares: qty,
                            avgPrice: company.price,
                            exchange: company.exchange,
                            currency: company.currency
                        }
                    }
                }
            );
            if (r.modifiedCount) return;
        }
    }
    throw Object.assign(new Error('Could not update holdings, please retry'), { status: 409 });
}

exports.buy = asyncHandler(async (req, res) => {
    const { symbol } = req.body || {};
    const qty = parseInt((req.body || {}).shares ?? (req.body || {}).quantity, 10);

    if (!qty || qty < 1 || qty > 1e6) {
        return res.status(400).json({ success: false, message: 'Invalid shares' });
    }

    const company = await ETFCompany.findOne({ symbol: String(symbol || '').toUpperCase() });
    if (!company) {
        return res.status(404).json({ success: false, message: 'Company not found' });
    }

    const subtotal = r2(company.price * qty);
    const commission = r2(subtotal * COMMISSION_RATE);
    const total = r2(subtotal + commission);

    let wallet;
    try {
        wallet = await walletBridge.debit(req.user, total, {
            type: TX_TYPES.SHARE_PURCHASE,
            description: `ETF buy ${qty} x ${company.symbol}`,
            metadata: { symbol: company.symbol, shares: qty, price: company.price, commission }
        });
    } catch (err) {
        return res.status(err.status || 400).json({ success: false, message: err.message });
    }

    try {
        await addHolding(req.user._id, company, qty);
    } catch (err) {
        await walletBridge.credit(req.user, total, {
            type: TX_TYPES.REFUND, allowFrozen: true, description: `Refund failed ETF buy ${company.symbol}`
        });
        throw err;
    }

    const payment = await Payment.create({
        user: req.user._id,
        amount: total,
        method: 'wallet',
        purpose: 'etf-purchase',
        reference: generateRef('ETF'),
        status: 'completed',
        paidAt: new Date(),
        metadata: { symbol: company.symbol, shares: qty, price: company.price, commission }
    });

    const user = await User.findById(req.user._id).select('etfHoldings');
    res.json({
        success: true,
        message: 'Purchase complete',
        payment,
        holdings: user.etfHoldings,
        wallet: walletBridge.toLegacy(wallet)
    });
});

/* ============================================================
   SELL — shares are removed atomically before the wallet is credited.
   ============================================================ */
exports.sell = asyncHandler(async (req, res) => {
    const { symbol } = req.body || {};
    const qty = parseInt((req.body || {}).shares ?? (req.body || {}).quantity, 10);
    const sym = String(symbol || '').toUpperCase();

    if (!qty || qty < 1) {
        return res.status(400).json({ success: false, message: 'Invalid shares' });
    }

    const user = await User.findById(req.user._id).select('etfHoldings');
    const holding = user.etfHoldings.find((h) => h.symbol === sym);
    if (!holding) {
        return res.status(400).json({ success: false, message: 'Not enough shares' });
    }

    const taken = await User.updateOne(
        { _id: req.user._id, etfHoldings: { $elemMatch: { symbol: sym, shares: { $gte: qty } } } },
        { $inc: { 'etfHoldings.$.shares': -qty } }
    );
    if (!taken.modifiedCount) {
        return res.status(400).json({ success: false, message: 'Not enough shares' });
    }

    const company = await ETFCompany.findOne({ symbol: sym });
    const price = company?.price || holding.avgPrice;
    const gross = r2(price * qty);
    const commission = r2(gross * COMMISSION_RATE);
    const net = r2(gross - commission);

    let wallet;
    try {
        wallet = await walletBridge.credit(req.user, net, {
            type: TX_TYPES.SHARE_SALE,
            allowFrozen: true,
            description: `ETF sell ${qty} x ${sym}`,
            metadata: { symbol: sym, shares: qty, price, commission }
        });
    } catch (err) {
        await User.updateOne(
            { _id: req.user._id, 'etfHoldings.symbol': sym },
            { $inc: { 'etfHoldings.$.shares': qty } }
        );
        throw err;
    }
    await User.updateOne({ _id: req.user._id }, { $pull: { etfHoldings: { shares: { $lte: 0 } } } });

    const payment = await Payment.create({
        user: req.user._id,
        amount: net,
        method: 'wallet',
        purpose: 'etf-sale',
        reference: generateRef('ETF'),
        status: 'completed',
        paidAt: new Date(),
        metadata: { symbol: sym, shares: qty, price, commission }
    });

    res.json({ success: true, message: 'Sale complete', payment, wallet: walletBridge.toLegacy(wallet) });
});

/* ============================================================
   PORTFOLIO
   ============================================================ */
exports.portfolio = asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id);
    const holdings = [];

    let totalValue = 0;
    let totalCost = 0;

    for (const h of user.etfHoldings) {
        const company = await ETFCompany.findOne({ symbol: h.symbol });
        const currentPrice = company?.price ?? h.avgPrice;
        const value = currentPrice * h.shares;
        const cost = h.avgPrice * h.shares;
        totalValue += value;
        totalCost += cost;
        holdings.push({
            symbol: h.symbol,
            company: h.company,
            exchange: h.exchange,
            shares: h.shares,
            avgPrice: h.avgPrice,
            currentPrice,
            value: +value.toFixed(4),
            cost: +cost.toFixed(4),
            profit: +(value - cost).toFixed(4),
            profitPercent: cost ? +(((value - cost) / cost) * 100).toFixed(2) : 0,
            currency: h.currency
        });
    }

    res.json({
        success: true,
        portfolio: {
            holdings,
            totalValue: +totalValue.toFixed(4),
            totalCost: +totalCost.toFixed(4),
            totalProfit: +(totalValue - totalCost).toFixed(4),
            totalProfitPercent: totalCost
                ? +(((totalValue - totalCost) / totalCost) * 100).toFixed(2)
                : 0,
            count: holdings.length
        },
        wallet: walletBridge.toLegacy(await walletBridge.getWallet(user))
    });
});
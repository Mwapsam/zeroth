/* ============================================================
   BET CONTROLLER
   ============================================================ */
const escapeRegex = require('../utils/escapeRegex');
const { BetEvent, Bet } = require('../models/Bet');
const User = require('../models/User');
const Payment = require('../models/Payment');
const { asyncHandler, paginate, generateRef } = require('../utils/helpers');
const walletBridge = require('../utils/walletBridge');
const { TX_TYPES } = require('../config/constants');

/** Debits a stake; on failure sends a 400 and returns null. */
async function takeStake(user, amount, description, res) {
    try {
        return await walletBridge.debit(user, amount, { type: TX_TYPES.PURCHASE, description });
    } catch (err) {
        res.status(400).json({ success: false, message: err.message });
        return null;
    }
}

/* ============================================================
   LIST EVENTS
   ============================================================ */
exports.listEvents = asyncHandler(async (req, res) => {
    const { sport, mode, q, status } = req.query;
    const filter = {};
    if (sport) filter.sport = sport;
    if (status) filter.status = status;
    if (mode === 'pvp') filter.pvpEnabled = true;
    if (q) filter.eventName = { $regex: escapeRegex(q), $options: 'i' };

    const events = await BetEvent.find(filter)
        .sort({ startTime: 1 })
        .limit(200);

    res.json({ success: true, count: events.length, events });
});

/* ============================================================
   PLACE COMPANY BET
   ============================================================ */
exports.placeCompanyBet = asyncHandler(async (req, res) => {
    const { eventId, pick, stake } = req.body || {};
    const amount = parseFloat(stake);

    if (!amount || amount < 10) {
        return res.status(400).json({ success: false, message: 'Minimum stake is 10' });
    }

    const event = await BetEvent.findById(eventId);
    if (!event) {
        return res.status(404).json({ success: false, message: 'Event not found' });
    }
    if (event.status !== 'upcoming') {
        return res.status(400).json({
            success: false,
            message: 'Event no longer accepting bets'
        });
    }

    const outcome = event.outcomes.find((o) => o.key === pick);
    if (!outcome) {
        return res.status(400).json({ success: false, message: 'Invalid pick' });
    }

    const user = await User.findById(req.user._id);
    const wallet = await takeStake(user, amount, `Bet on ${event.eventName}`, res);
    if (!wallet) return;

    const potentialPayout = +(amount * outcome.odds).toFixed(2);

    const bet = await Bet.create({
        user: user._id,
        event: event._id,
        mode: 'company',
        pick: outcome.key,
        odds: outcome.odds,
        stake: amount,
        potentialPayout,
        status: 'pending',
        reference: generateRef('BET')
    });

    await Payment.create({
        user: user._id,
        amount,
        method: 'wallet',
        purpose: 'bet',
        reference: generateRef('PAY-BET'),
        status: 'completed',
        paidAt: new Date(),
        relatedId: bet._id,
        metadata: { event: event.eventName, pick, odds: outcome.odds }
    });

    const betObj = bet.toObject();
    betObj.id = String(betObj._id);
    res.status(201).json({ success: true, bet: betObj, wallet: walletBridge.toLegacy(wallet) });
});

/* ============================================================
   PLACE PVP BET
   ============================================================ */
exports.placePvpBet = asyncHandler(async (req, res) => {
    const { eventId, pick, stake } = req.body || {};
    const amount = parseFloat(stake);

    if (!amount || amount < 10) {
        return res.status(400).json({ success: false, message: 'Minimum stake is 10' });
    }

    const event = await BetEvent.findById(eventId);
    if (!event || !event.pvpEnabled) {
        return res.status(400).json({
            success: false,
            message: 'PvP not available for this event'
        });
    }

    const user = await User.findById(req.user._id);

    const match = await Bet.findOne({
        event: event._id,
        mode: 'pvp',
        status: 'pending',
        stake: amount,
        pick: { $ne: pick },
        user: { $ne: user._id }
    });

    const wallet = await takeStake(user, amount, `PvP bet on ${event.eventName}`, res);
    if (!wallet) return;

    if (match) {
        match.status = 'matched';
        match.opponent = user._id;
        match.opponentPick = pick;
        await match.save();
        const obj = match.toObject();
        obj.id = String(obj._id);
        return res.status(201).json({
            success: true,
            message: 'Matched with opponent!',
            bet: obj,
            role: 'opponent',
            wallet: walletBridge.toLegacy(wallet)
        });
    }

    const bet = await Bet.create({
        user: user._id,
        event: event._id,
        mode: 'pvp',
        pick,
        stake: amount,
        status: 'pending',
        reference: generateRef('PVP')
    });

    const obj = bet.toObject();
    obj.id = String(obj._id);
    res.status(201).json({
        success: true,
        message: 'Waiting for opponent...',
        bet: obj,
        role: 'initiator',
        wallet: walletBridge.toLegacy(wallet)
    });
});

/* ============================================================
   CANCEL MATCH
   ============================================================ */
exports.cancelMatch = asyncHandler(async (req, res) => {
    const bet = await Bet.findOne({
        _id: req.params.id,
        user: req.user._id,
        status: 'pending'
    });

    if (!bet) {
        return res.status(404).json({ success: false, message: 'Match not found' });
    }

    bet.status = 'cancelled';
    await bet.save();

    await walletBridge.credit(req.user, bet.stake, {
        type: TX_TYPES.REFUND,
        description: `Refund of cancelled bet ${bet.reference}`
    });

    res.json({ success: true, message: 'Match cancelled and stake refunded' });
});

/* ============================================================
   MY BETS
   ============================================================ */
exports.myBets = asyncHandler(async (req, res) => {
    const { page, limit, skip } = paginate(req.query);
    const filter = { user: req.user._id };
    if (req.query.status) filter.status = req.query.status;

    const [bets, total] = await Promise.all([
        Bet.find(filter)
            .skip(skip)
            .limit(limit)
            .sort({ createdAt: -1 })
            .populate('event', 'eventName icon sport startTime'),
        Bet.countDocuments(filter)
    ]);

    res.json({
        success: true,
        total,
        page,
        bets: bets.map((b) => {
            const obj = b.toObject();
            obj.id = String(obj._id);
            return obj;
        })
    });
});

/* ============================================================
   BET HISTORY
   ============================================================ */
exports.betHistory = asyncHandler(async (req, res) => {
    const bets = await Bet.find({
        user: req.user._id,
        status: { $in: ['won', 'lost'] }
    })
        .sort({ settledAt: -1 })
        .limit(100)
        .populate('event', 'eventName icon sport');

    const totalWon = bets.filter((b) => b.status === 'won')
        .reduce((s, b) => s + (b.payout || 0), 0);
    const totalStaked = bets.reduce((s, b) => s + b.stake, 0);

    res.json({
        success: true,
        bets,
        stats: {
            totalBets: bets.length,
            totalWon,
            totalStaked,
            net: totalWon - totalStaked
        }
    });
});

/* ============================================================
   GAMES
   ============================================================ */
exports.listGames = asyncHandler(async (_req, res) => {
    res.json({
        success: true,
        games: [
            { key: 'chess',      name: 'Chess',         icon: '♟️', desc: 'Classic strategy game' },
            { key: 'checkers',   name: 'Checkers',      icon: '⚫', desc: 'Fast tactical game' },
            { key: 'tictactoe',  name: 'Tic-Tac-Toe',   icon: '⭕', desc: '3 in a row' },
            { key: 'cards',      name: 'Cards',         icon: '🃏', desc: 'Play a hand of cards' },
            { key: 'quiz',       name: 'Quiz Battle',   icon: '🧠', desc: 'Test your knowledge' },
            { key: 'scramble',   name: 'Word Scramble', icon: '🔤', desc: 'Unscramble the words' }
        ]
    });
});

/* ============================================================
   CREATE GAME CHALLENGE
   ============================================================ */
exports.createGameChallenge = asyncHandler(async (req, res) => {
    const { gameType, stake, opponent = 'random' } = req.body || {};
    const amount = parseFloat(stake);

    if (!amount || amount < 10) {
        return res.status(400).json({ success: false, message: 'Minimum stake is 10' });
    }

    const user = await User.findById(req.user._id);
    const wallet = await takeStake(user, amount, `Game challenge: ${gameType}`, res);
    if (!wallet) return;

    const clientBase = (process.env.CLIENT_URL || '').split(',')[0].trim();
    const inviteLink = opponent === 'friend'
        ? `${clientBase}/?game=${gameType}&invite=${generateRef('GAME')}`
        : null;

    const bet = await Bet.create({
        user: user._id,
        mode: 'game',
        event: null,
        gameType,
        pick: 'challenge',
        stake: amount,
        status: 'pending',
        inviteLink,
        reference: generateRef('GAME')
    });

    const obj = bet.toObject();
    obj.id = String(obj._id);
    res.status(201).json({
        success: true,
        bet: obj,
        inviteLink,
        wallet: walletBridge.toLegacy(wallet)
    });
});
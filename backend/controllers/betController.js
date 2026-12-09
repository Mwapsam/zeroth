/* ============================================================
   BET CONTROLLER

   Money rules:
   - Stakes are debited through walletBridge before a bet exists; if the bet
     cannot be recorded the stake is refunded.
   - Every status change is a conditional update (from an expected status),
     and money moves only after that update succeeds, so retries and races
     never pay twice.
   - Company bets pay stake * odds. PvP bets pay the winner both stakes;
     an unmatched or drawn PvP bet is refunded.
   ============================================================ */
const escapeRegex = require('../utils/escapeRegex');
const { BetEvent, Bet } = require('../models/Bet');
const { asyncHandler, paginate, generateRef } = require('../utils/helpers');
const walletBridge = require('../utils/walletBridge');
const notify = require('../utils/notify');
const logger = require('../utils/logger');
const { TX_TYPES } = require('../config/constants');

const MIN_STAKE = 10;
const MAX_STAKE = Number(process.env.BET_MAX_STAKE) || 100000;
const isId = (v) => /^[a-f0-9]{24}$/i.test(String(v));
const r2 = walletBridge.round2;

function shape(b) {
    const o = b.toObject ? b.toObject() : b;
    o.id = String(o._id);
    return o;
}

function parseStake(stake, res) {
    const amount = r2(parseFloat(stake));
    if (!(amount >= MIN_STAKE)) {
        res.status(400).json({ success: false, message: `Minimum stake is ${MIN_STAKE}` });
        return null;
    }
    if (amount > MAX_STAKE) {
        res.status(400).json({ success: false, message: `Maximum stake is ${MAX_STAKE}` });
        return null;
    }
    return amount;
}

/** Debits a stake; on failure sends the error and returns null. */
async function takeStake(user, amount, description, res) {
    try {
        return await walletBridge.debitTx(user, amount, { type: TX_TYPES.PURCHASE, description, metadata: { kind: 'bet-stake' } });
    } catch (err) {
        res.status(err.status || 400).json({ success: false, message: err.message });
        return null;
    }
}

async function refund(userId, amount, description) {
    return walletBridge.creditTx(userId, amount, { type: TX_TYPES.REFUND, description, allowFrozen: true });
}

/** Creates the bet; if that fails, gives the stake back and rethrows. */
async function createOrRefund(userId, amount, doc) {
    try {
        return await Bet.create(doc);
    } catch (err) {
        await refund(userId, amount, 'Refund: bet could not be recorded').catch((e) => logger.error('bet refund failed', e));
        throw err;
    }
}

/* ============================================================
   CATALOG
   ============================================================ */
exports.listEvents = asyncHandler(async (req, res) => {
    const { sport, mode, q, status } = req.query;
    const filter = {};
    if (sport) filter.sport = String(sport);
    if (status) filter.status = String(status);
    if (mode === 'pvp') filter.pvpEnabled = true;
    if (q) filter.eventName = { $regex: escapeRegex(q), $options: 'i' };
    const events = await BetEvent.find(filter).sort({ startTime: 1 }).limit(200);
    res.json({ success: true, count: events.length, events });
});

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

async function openEvent(eventId, res) {
    const event = isId(eventId) ? await BetEvent.findById(eventId) : null;
    if (!event) { res.status(404).json({ success: false, message: 'Event not found' }); return null; }
    if (event.status !== 'upcoming' || (event.startTime && event.startTime <= new Date())) {
        res.status(400).json({ success: false, message: 'Event no longer accepting bets' });
        return null;
    }
    return event;
}

/* ============================================================
   PLACE COMPANY BET
   ============================================================ */
exports.placeCompanyBet = asyncHandler(async (req, res) => {
    const { eventId, pick } = req.body || {};
    const amount = parseStake(req.body?.stake, res);
    if (amount === null) return;
    const event = await openEvent(eventId, res);
    if (!event) return;
    const outcome = event.outcomes.find((o) => o.key === pick);
    if (!outcome) return res.status(400).json({ success: false, message: 'Invalid pick' });

    const debit = await takeStake(req.user, amount, `Bet on ${event.eventName}`, res);
    if (!debit) return;

    const bet = await createOrRefund(req.user._id, amount, {
        user: req.user._id,
        event: event._id,
        mode: 'company',
        pick: outcome.key,
        odds: outcome.odds,
        stake: amount,
        currency: debit.wallet.currency,
        potentialPayout: r2(amount * outcome.odds),
        status: 'pending',
        reference: generateRef('BET')
    });
    res.status(201).json({ success: true, bet: shape(bet), wallet: walletBridge.toLegacy(debit.wallet) });
});

/* ============================================================
   PLACE PVP BET
   An open PvP bet (status pending) is claimed atomically by the first
   opponent with the same stake and a different pick.
   ============================================================ */
exports.placePvpBet = asyncHandler(async (req, res) => {
    const { eventId, pick } = req.body || {};
    const amount = parseStake(req.body?.stake, res);
    if (amount === null) return;
    const event = await openEvent(eventId, res);
    if (!event) return;
    if (!event.pvpEnabled) return res.status(400).json({ success: false, message: 'PvP not available for this event' });
    if (!event.outcomes.some((o) => o.key === pick)) return res.status(400).json({ success: false, message: 'Invalid pick' });

    const debit = await takeStake(req.user, amount, `PvP bet on ${event.eventName}`, res);
    if (!debit) return;

    let match;
    try {
        match = await Bet.findOneAndUpdate(
            { event: event._id, mode: 'pvp', status: 'pending', stake: amount, pick: { $ne: pick }, user: { $ne: req.user._id } },
            { $set: { status: 'matched', opponent: req.user._id, opponentPick: pick, potentialPayout: r2(amount * 2) } },
            { new: true, sort: { createdAt: 1 } }
        );
    } catch (err) {
        await refund(req.user._id, amount, 'Refund: PvP match failed').catch((e) => logger.error('bet refund failed', e));
        throw err;
    }

    if (match) {
        notify(match.user, { title: 'PvP bet matched', message: `Your ${amount} bet on ${event.eventName} was matched`, category: 'bet' });
        return res.status(201).json({
            success: true, message: 'Matched with opponent!', bet: shape(match), role: 'opponent',
            wallet: walletBridge.toLegacy(debit.wallet)
        });
    }

    const bet = await createOrRefund(req.user._id, amount, {
        user: req.user._id,
        event: event._id,
        mode: 'pvp',
        pick,
        stake: amount,
        currency: debit.wallet.currency,
        status: 'pending',
        reference: generateRef('PVP')
    });
    res.status(201).json({
        success: true, message: 'Waiting for opponent...', bet: shape(bet), role: 'initiator',
        wallet: walletBridge.toLegacy(debit.wallet)
    });
});

/* ============================================================
   CANCEL an unmatched PvP bet or game challenge (refunds once)
   ============================================================ */
exports.cancelMatch = asyncHandler(async (req, res) => {
    if (!isId(req.params.id)) return res.status(404).json({ success: false, message: 'Match not found' });
    const bet = await Bet.findOneAndUpdate(
        { _id: req.params.id, user: req.user._id, status: 'pending', mode: { $in: ['pvp', 'game'] } },
        { $set: { status: 'cancelled', settledAt: new Date() } },
        { new: true }
    );
    if (!bet) return res.status(404).json({ success: false, message: 'No open match to cancel' });
    const { wallet } = await refund(req.user._id, bet.stake, `Refund of cancelled bet ${bet.reference}`);
    res.json({ success: true, message: 'Match cancelled and stake refunded', bet: shape(bet), wallet: walletBridge.toLegacy(wallet) });
});

/* ============================================================
   MY BETS / HISTORY (includes PvP bets where the user is the opponent)
   ============================================================ */
exports.myBets = asyncHandler(async (req, res) => {
    const { page, limit, skip } = paginate(req.query);
    const filter = { $or: [{ user: req.user._id }, { opponent: req.user._id }] };
    if (req.query.status) filter.status = String(req.query.status);
    const [bets, total] = await Promise.all([
        Bet.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }).populate('event', 'eventName icon sport startTime status result'),
        Bet.countDocuments(filter)
    ]);
    res.json({
        success: true, total, page,
        bets: bets.map((b) => ({ ...shape(b), role: String(b.user) === String(req.user._id) ? 'initiator' : 'opponent' }))
    });
});

exports.betHistory = asyncHandler(async (req, res) => {
    const me = String(req.user._id);
    const bets = await Bet.find({
        $or: [{ user: req.user._id }, { opponent: req.user._id }],
        status: { $in: ['won', 'lost', 'refunded'] }
    }).sort({ settledAt: -1 }).limit(100).populate('event', 'eventName icon sport result');

    let totalWon = 0;
    let totalStaked = 0;
    let settled = 0;
    for (const b of bets) {
        if (b.status === 'refunded') continue;
        settled += 1;
        totalStaked += b.stake;
        const winner = b.mode === 'pvp' ? String(b.winner || '') : (b.status === 'won' ? String(b.user) : '');
        if (winner === me) totalWon += b.payout || 0;
    }
    res.json({
        success: true,
        bets,
        stats: { totalBets: settled, totalWon: r2(totalWon), totalStaked: r2(totalStaked), net: r2(totalWon - totalStaked) }
    });
});

/* ============================================================
   GAME CHALLENGE
   There is no game server to report results, so a challenge can only be
   cancelled (refunded) by its creator or settled by an admin.
   ============================================================ */
exports.createGameChallenge = asyncHandler(async (req, res) => {
    const { gameType, opponent = 'random' } = req.body || {};
    const amount = parseStake(req.body?.stake, res);
    if (amount === null) return;
    const allowed = ['chess', 'checkers', 'tictactoe', 'cards', 'quiz', 'scramble'];
    if (!allowed.includes(gameType)) return res.status(400).json({ success: false, message: 'Unknown game' });

    const debit = await takeStake(req.user, amount, `Game challenge: ${gameType}`, res);
    if (!debit) return;

    const clientBase = (process.env.CLIENT_URL || process.env.PUBLIC_BASE_URL || '').split(',')[0].trim();
    const ref = generateRef('GAME');
    const inviteLink = opponent === 'friend' ? `${clientBase}/?game=${gameType}&invite=${ref}` : null;

    const bet = await createOrRefund(req.user._id, amount, {
        user: req.user._id, mode: 'game', gameType, pick: 'challenge', stake: amount,
        currency: debit.wallet.currency, status: 'pending', inviteLink, reference: ref
    });
    res.status(201).json({ success: true, bet: shape(bet), inviteLink, wallet: walletBridge.toLegacy(debit.wallet) });
});

/* ============================================================
   ADMIN: events + settlement
   ============================================================ */
/** Admin: game challenges still waiting for a result. */
exports.listOpenGames = asyncHandler(async (_req, res) => {
    const items = await Bet.find({ mode: 'game', status: { $in: ['pending', 'matched', 'live'] } })
        .populate('user', 'fullName phone').populate('opponent', 'fullName phone')
        .sort({ createdAt: 1 }).limit(200);
    res.json({ success: true, items });
});

exports.createEvent = asyncHandler(async (req, res) => {
    const b = req.body || {};
    const outcomes = (Array.isArray(b.outcomes) ? b.outcomes : [])
        .filter((o) => o && o.key && Number(o.odds) >= 1)
        .map((o) => ({ key: String(o.key).slice(0, 40), label: String(o.label || o.key).slice(0, 80), odds: Number(o.odds) }));
    if (!b.sport || !b.eventName || !b.startTime || outcomes.length < 2) {
        return res.status(422).json({ success: false, message: 'sport, eventName, startTime and at least two outcomes (key, odds >= 1) are required' });
    }
    const event = await BetEvent.create({
        sport: String(b.sport).slice(0, 40),
        league: b.league && String(b.league).slice(0, 80),
        eventName: String(b.eventName).slice(0, 160),
        icon: b.icon && String(b.icon).slice(0, 8),
        homeTeam: b.homeTeam && String(b.homeTeam).slice(0, 80),
        awayTeam: b.awayTeam && String(b.awayTeam).slice(0, 80),
        startTime: new Date(b.startTime),
        outcomes,
        pvpEnabled: Boolean(b.pvpEnabled)
    });
    res.status(201).json({ success: true, event });
});

exports.updateEventStatus = asyncHandler(async (req, res) => {
    const next = req.body?.status;
    const from = { live: ['upcoming'], upcoming: ['live'] }[next];
    if (!from || !isId(req.params.id)) return res.status(400).json({ success: false, message: 'Use settle/cancel to finish an event' });
    const event = await BetEvent.findOneAndUpdate({ _id: req.params.id, status: { $in: from } }, { $set: { status: next } }, { new: true });
    if (!event) return res.status(409).json({ success: false, message: 'Event is not in a state that allows this change' });
    res.json({ success: true, event });
});

/** Settles one bet against a result. Safe to call repeatedly. */
async function settleBet(bet, event, result) {
    const now = new Date();
    if (bet.mode === 'company') {
        const won = bet.pick === result;
        const payout = won ? r2(bet.stake * bet.odds) : 0;
        const flipped = await Bet.findOneAndUpdate(
            { _id: bet._id, status: 'pending' },
            { $set: { status: won ? 'won' : 'lost', payout, settledAt: now, winner: won ? bet.user : undefined } },
            { new: true }
        );
        if (!flipped) return 'skipped';
        if (won) await walletBridge.creditTx(bet.user, payout, { type: TX_TYPES.REFUND, description: `Bet winnings ${bet.reference}`, allowFrozen: true, metadata: { kind: 'bet-payout', bet: bet._id } });
        notify(bet.user, { title: won ? 'You won!' : 'Bet lost', message: `${event.eventName}: ${won ? `won ${payout}` : 'better luck next time'}`, category: 'bet' });
        return won ? 'won' : 'lost';
    }

    if (bet.mode === 'pvp' && bet.status === 'pending') {
        // Never matched: refund the initiator.
        const flipped = await Bet.findOneAndUpdate({ _id: bet._id, status: 'pending' }, { $set: { status: 'refunded', settledAt: now } });
        if (!flipped) return 'skipped';
        await refund(bet.user, bet.stake, `Refund: PvP bet ${bet.reference} was not matched`);
        notify(bet.user, { title: 'Bet refunded', message: `Your PvP bet on ${event.eventName} was not matched`, category: 'bet' });
        return 'refunded';
    }

    if (bet.mode === 'pvp' && bet.status === 'matched') {
        let winner = null;
        if (result === bet.pick) winner = bet.user;
        else if (result === bet.opponentPick) winner = bet.opponent;
        const pot = r2(bet.stake * 2);
        const flipped = await Bet.findOneAndUpdate(
            { _id: bet._id, status: 'matched' },
            { $set: winner
                ? { status: String(winner) === String(bet.user) ? 'won' : 'lost', payout: pot, winner, settledAt: now }
                : { status: 'refunded', payout: 0, settledAt: now } }
        );
        if (!flipped) return 'skipped';
        if (winner) {
            await walletBridge.creditTx(winner, pot, { type: TX_TYPES.REFUND, description: `PvP winnings ${bet.reference}`, allowFrozen: true, metadata: { kind: 'bet-payout', bet: bet._id } });
            const loser = String(winner) === String(bet.user) ? bet.opponent : bet.user;
            notify(winner, { title: 'You won!', message: `${event.eventName}: won ${pot}`, category: 'bet' });
            notify(loser, { title: 'Bet lost', message: `${event.eventName}: better luck next time`, category: 'bet' });
            return 'won';
        }
        await refund(bet.user, bet.stake, `Refund: PvP bet ${bet.reference} had no winner`);
        await refund(bet.opponent, bet.stake, `Refund: PvP bet ${bet.reference} had no winner`);
        return 'refunded';
    }
    return 'skipped';
}

/**
 * Finishes an event with a result and settles all its open bets. The event
 * flip is conditional; re-running with the same result resumes an
 * interrupted settlement without paying anyone twice.
 */
exports.settleEvent = asyncHandler(async (req, res) => {
    const result = req.body?.result;
    if (!isId(req.params.id)) return res.status(404).json({ success: false, message: 'Event not found' });
    const current = await BetEvent.findById(req.params.id);
    if (!current) return res.status(404).json({ success: false, message: 'Event not found' });
    if (!current.outcomes.some((o) => o.key === result)) {
        return res.status(400).json({ success: false, message: 'result must be one of the event outcome keys' });
    }

    let event = await BetEvent.findOneAndUpdate(
        { _id: current._id, status: { $in: ['upcoming', 'live'] } },
        { $set: { status: 'finished', result } },
        { new: true }
    );
    if (!event) {
        const now = await BetEvent.findById(current._id); // re-read: another request may have just finished it
        if (now.status === 'finished' && now.result === result) event = now; // resume / concurrent retry
        else return res.status(409).json({ success: false, message: `Event already ${now.status}${now.result ? ` with result ${now.result}` : ''}` });
    }

    const open = await Bet.find({ event: event._id, status: { $in: ['pending', 'matched'] } });
    const summary = { won: 0, lost: 0, refunded: 0, skipped: 0, failed: 0 };
    for (const bet of open) {
        try {
            summary[await settleBet(bet, event, result)] += 1;
        } catch (err) {
            summary.failed += 1;
            logger.error(`bet settlement failed for ${bet._id}`, err);
        }
    }
    res.json({ success: true, event, settled: open.length, summary });
});

/** Cancels an event and refunds every open bet on it. */
exports.cancelEvent = asyncHandler(async (req, res) => {
    if (!isId(req.params.id)) return res.status(404).json({ success: false, message: 'Event not found' });
    const current = await BetEvent.findById(req.params.id);
    if (!current) return res.status(404).json({ success: false, message: 'Event not found' });
    let event = await BetEvent.findOneAndUpdate(
        { _id: current._id, status: { $in: ['upcoming', 'live'] } }, { $set: { status: 'cancelled' } }, { new: true }
    );
    if (!event) {
        const now = await BetEvent.findById(current._id);
        if (now.status === 'cancelled') event = now; // resume / concurrent retry
        else return res.status(409).json({ success: false, message: `Event already ${now.status}` });
    }
    const open = await Bet.find({ event: event._id, status: { $in: ['pending', 'matched'] } });
    let refunded = 0;
    for (const bet of open) {
        const flipped = await Bet.findOneAndUpdate(
            { _id: bet._id, status: bet.status }, { $set: { status: 'refunded', settledAt: new Date() } }
        );
        if (!flipped) continue;
        try {
            await refund(bet.user, bet.stake, `Refund: event ${event.eventName} cancelled`);
            if (bet.status === 'matched' && bet.opponent) await refund(bet.opponent, bet.stake, `Refund: event ${event.eventName} cancelled`);
            refunded += 1;
        } catch (err) {
            logger.error(`bet refund failed for ${bet._id}`, err);
        }
    }
    res.json({ success: true, event, refunded });
});

/** Admin settles a game challenge against the house: won pays stake * 2, refund returns the stake, lost pays nothing. */
exports.settleGame = asyncHandler(async (req, res) => {
    const { outcome } = req.body || {}; // 'won' | 'lost' | 'refund'
    if (!isId(req.params.id) || !['won', 'lost', 'refund'].includes(outcome)) {
        return res.status(400).json({ success: false, message: 'outcome must be won, lost or refund' });
    }
    const status = outcome === 'refund' ? 'refunded' : outcome;
    const bet = await Bet.findOneAndUpdate(
        { _id: req.params.id, mode: 'game', status: { $in: ['pending', 'matched', 'live'] } },
        { $set: { status, settledAt: new Date() } },
        { new: true }
    );
    if (!bet) return res.status(409).json({ success: false, message: 'Challenge is not open' });
    let paid = 0;
    if (outcome === 'won' || outcome === 'refund') {
        paid = outcome === 'won' ? r2(bet.stake * 2) : bet.stake;
        await walletBridge.creditTx(bet.user, paid, { type: TX_TYPES.REFUND, description: `Game ${outcome === 'won' ? 'winnings' : 'refund'} ${bet.reference}`, allowFrozen: true });
        await Bet.updateOne({ _id: bet._id }, { $set: { payout: paid } });
    }
    notify(bet.user, { title: `Game challenge ${status}`, message: `${bet.gameType} challenge ${bet.reference}: ${status}`, category: 'bet' });
    res.json({ success: true, bet: shape({ ...bet.toObject(), payout: paid }) });
});

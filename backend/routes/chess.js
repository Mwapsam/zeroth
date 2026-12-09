/* ============================================================
   CHESS TOURNAMENTS  /api/chess
   ------------------------------------------------------------
   - Anyone signed in can organise a tournament.
   - Joining debits the entry fee from the wallet; withdrawing before the
     start or a cancellation refunds it.
   - Games are played off-platform, so only an admin records the final
     placings. Prizes = fees paid - platform fee, split by the structure.
   - Every money step is guarded by a conditional update, so retries and
     concurrent requests can't double-charge or double-pay.
   ============================================================ */
const express = require('express');
const crypto = require('crypto');
const router = express.Router();

const ChessTournament = require('../models/ChessTournament');
const { PRIZE_STRUCTURES } = ChessTournament;
const walletBridge = require('../utils/walletBridge');
const notify = require('../utils/notify');
const logger = require('../utils/logger');
const { requireAuth, optionalAuth, requireRole } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');
const { TX_TYPES } = require('../config/constants');

const PLATFORM_FEE_PCT = Math.min(50, Math.max(0, Number(process.env.CHESS_PLATFORM_FEE_PCT ?? 10)));
const MAX_ENTRY_FEE = 10000;
const MIN_PLAYERS_TO_START = 2;
const round2 = (n) => Math.round(Number(n) * 100) / 100;
const floor2 = (n) => Math.floor(Number(n) * 100 + 1e-9) / 100;
const isId = (v) => /^[a-f0-9]{24}$/i.test(String(v));
const userName = (u) => (u && (u.fullName || u.name)) || 'Player';

function err(status, message) {
  return Object.assign(new Error(message), { status });
}

/** Finds by Mongo id or join code (T-XXXXXX). */
function findFilter(key) {
  const k = String(key || '').trim();
  return isId(k) ? { _id: k } : { code: k.toUpperCase() };
}

async function newCode() {
  for (let i = 0; i < 5; i++) {
    const code = 'T-' + crypto.randomBytes(4).toString('hex').slice(0, 6).toUpperCase();
    if (!(await ChessTournament.exists({ code }))) return code;
  }
  throw err(500, 'Could not allocate a join code');
}

/**
 * Prize split for the players who actually entered. If fewer players than
 * prize places, the places that exist share the pool in the same proportions.
 */
function prizeTable(t, playerCount = t.players.length) {
  const splits = PRIZE_STRUCTURES[t.prizeStructure] || PRIZE_STRUCTURES['top3-50-30-20'];
  const places = Math.max(0, Math.min(splits.length, playerCount));
  const used = splits.slice(0, places);
  const total = used.reduce((s, p) => s + p, 0) || 1;
  const pot = round2(t.players.reduce((s, p) => s + (p.paid || 0), 0));
  const pool = round2(pot * (1 - t.platformFeePct / 100));
  return {
    pot,
    pool,
    platformFee: round2(pot - pool),
    prizes: used.map((pct, i) => ({ place: i + 1, pct: round2((pct / total) * 100), amount: floor2((pool * pct) / total) }))
  };
}

/** Public view: no other players' user ids or payout internals beyond names. */
function view(t, me) {
  const o = t.toObject ? t.toObject() : t;
  const meId = me && String(me._id);
  const table = prizeTable(o);
  return {
    id: String(o._id),
    code: o.code,
    name: o.name,
    format: o.format,
    maxPlayers: o.maxPlayers,
    entryFee: o.entryFee,
    currency: o.currency,
    prizeStructure: o.prizeStructure,
    platformFeePct: o.platformFeePct,
    startTime: o.startTime,
    status: o.status,
    playerCount: o.players.length,
    players: o.players.map((p) => ({ name: p.name, joinedAt: p.joinedAt, ...(meId && String(p.user) === meId ? { me: true } : {}) })),
    pot: table.pot,
    prizePool: table.pool,
    prizes: table.prizes,
    // Projected pool if the tournament fills up.
    maxPrizePool: round2(o.entryFee * o.maxPlayers * (1 - o.platformFeePct / 100)),
    results: (o.payouts || []).map((p) => ({ place: p.place, name: p.name, amount: p.amount, ...(meId && String(p.user) === meId ? { me: true } : {}) })),
    joined: !!(meId && o.players.some((p) => String(p.user) === meId)),
    isOrganizer: !!(meId && String(o.organizer) === meId),
    finishedAt: o.finishedAt,
    createdAt: o.createdAt
  };
}

/* ---------------- Read ---------------- */
router.get('/tournaments', optionalAuth, asyncHandler(async (req, res) => {
  const filter = {};
  const status = String(req.query.status || 'registering');
  if (status !== 'all') filter.status = status;
  if (['bullet', 'blitz', 'classical'].includes(req.query.format)) filter.format = req.query.format;
  const items = await ChessTournament.find(filter).sort(status === 'finished' ? { finishedAt: -1 } : { startTime: 1 }).limit(100);
  res.json({ success: true, items: items.map((t) => view(t, req.user)) });
}));

router.get('/tournaments/mine', requireAuth, asyncHandler(async (req, res) => {
  const items = await ChessTournament.find({ $or: [{ 'players.user': req.user._id }, { organizer: req.user._id }] })
    .sort({ startTime: -1 }).limit(100);
  const winnings = round2(items.reduce((s, t) => s + t.payouts
    .filter((p) => p.paid && String(p.user) === String(req.user._id))
    .reduce((a, p) => a + p.amount, 0), 0));
  res.json({ success: true, items: items.map((t) => view(t, req.user)), winnings });
}));

router.get('/tournaments/:key', requireAuth, asyncHandler(async (req, res) => {
  const t = await ChessTournament.findOne(findFilter(req.params.key));
  if (!t) return res.status(404).json({ success: false, message: 'Tournament not found' });
  res.json({ success: true, tournament: view(t, req.user) });
}));

/* ---------------- Create ---------------- */
router.post('/tournaments', requireAuth, asyncHandler(async (req, res) => {
  const b = req.body || {};
  const name = String(b.name || '').trim();
  const startTime = new Date(b.startTime);
  const entryFee = round2(b.entryFee || 0);
  const maxPlayers = Number(b.maxPlayers || 16);
  if (!name || name.length > 80) return res.status(422).json({ success: false, message: 'Name is required (max 80 characters)' });
  if (!['bullet', 'blitz', 'classical'].includes(b.format || 'blitz')) return res.status(422).json({ success: false, message: 'Unknown format' });
  if (![8, 16, 32, 64].includes(maxPlayers)) return res.status(422).json({ success: false, message: 'Max players must be 8, 16, 32 or 64' });
  if (!(entryFee >= 0 && entryFee <= MAX_ENTRY_FEE)) return res.status(422).json({ success: false, message: `Entry fee must be between 0 and ${MAX_ENTRY_FEE}` });
  if (!PRIZE_STRUCTURES[b.prizeStructure || 'top3-50-30-20']) return res.status(422).json({ success: false, message: 'Unknown prize structure' });
  if (Number.isNaN(startTime.getTime()) || startTime.getTime() < Date.now() + 5 * 60 * 1000) {
    return res.status(422).json({ success: false, message: 'Start time must be at least 5 minutes from now' });
  }
  const wallet = await walletBridge.getWallet(req.user);
  const t = await ChessTournament.create({
    code: await newCode(),
    name,
    format: b.format || 'blitz',
    maxPlayers,
    entryFee,
    currency: wallet.currency,
    prizeStructure: b.prizeStructure || 'top3-50-30-20',
    platformFeePct: PLATFORM_FEE_PCT,
    startTime,
    organizer: req.user._id
  });
  res.status(201).json({ success: true, tournament: view(t, req.user) });
}));

/* ---------------- Join / withdraw ---------------- */
router.post('/tournaments/:key/join', requireAuth, asyncHandler(async (req, res) => {
  const t = await ChessTournament.findOne(findFilter(req.params.key));
  if (!t) return res.status(404).json({ success: false, message: 'Tournament not found' });
  const uid = req.user._id;

  // Reserve the seat first: open, not started, not full, not already in.
  const seat = await ChessTournament.findOneAndUpdate(
    {
      _id: t._id,
      status: 'registering',
      startTime: { $gt: new Date() },
      'players.user': { $ne: uid },
      [`players.${t.maxPlayers - 1}`]: { $exists: false }
    },
    // paid stays 0 until the debit succeeds, so a concurrent cancel can't refund unpaid money.
    { $push: { players: { user: uid, name: userName(req.user), paid: 0 } } },
    { new: true }
  );
  if (!seat) {
    const now = await ChessTournament.findById(t._id);
    let message = 'Registration is closed';
    if (now.players.some((p) => String(p.user) === String(uid))) message = 'You have already joined';
    else if (now.status === 'registering' && now.startTime > new Date() && now.players.length >= now.maxPlayers) message = 'Tournament is full';
    return res.status(409).json({ success: false, message });
  }

  if (t.entryFee > 0) {
    try {
      await walletBridge.debitTx(req.user, t.entryFee, {
        type: TX_TYPES.PURCHASE,
        description: `Chess entry fee — ${t.name} (${t.code})`,
        metadata: { kind: 'chess-entry', tournament: t._id }
      });
    } catch (e) {
      await ChessTournament.updateOne({ _id: t._id }, { $pull: { players: { user: uid, paid: 0 } } });
      return res.status(e.status || 400).json({ success: false, message: e.message });
    }
    const recorded = await ChessTournament.updateOne(
      { _id: t._id, status: { $in: ['registering', 'active'] }, players: { $elemMatch: { user: uid, paid: 0 } } },
      { $set: { 'players.$.paid': t.entryFee } }
    );
    if (!recorded.modifiedCount) {
      // Cancelled or withdrawn while paying: give the fee straight back.
      await walletBridge.creditTx(uid, t.entryFee, {
        type: TX_TYPES.REFUND,
        allowFrozen: true,
        description: `Chess entry refund — ${t.name} (${t.code})`,
        metadata: { kind: 'chess-refund', tournament: t._id }
      });
      await ChessTournament.updateOne({ _id: t._id, status: 'registering' }, { $pull: { players: { user: uid, paid: 0 } } });
      return res.status(409).json({ success: false, message: 'The tournament changed while you were joining; your fee was refunded' });
    }
  }
  const fresh = await ChessTournament.findById(t._id);
  res.json({ success: true, message: t.entryFee > 0 ? `Joined. ${t.currency} ${t.entryFee} entry fee paid.` : 'Joined', tournament: view(fresh || seat, req.user) });
}));

router.post('/tournaments/:key/leave', requireAuth, asyncHandler(async (req, res) => {
  const filter = { ...findFilter(req.params.key), status: 'registering', startTime: { $gt: new Date() }, 'players.user': req.user._id };
  const before = await ChessTournament.findOneAndUpdate(filter, { $pull: { players: { user: req.user._id } } }, { new: false });
  if (!before) return res.status(409).json({ success: false, message: 'You can only withdraw from a tournament you joined, before it starts' });
  const mine = before.players.find((p) => String(p.user) === String(req.user._id));
  if (mine && mine.paid > 0) {
    await walletBridge.creditTx(req.user._id, mine.paid, {
      type: TX_TYPES.REFUND,
      allowFrozen: true,
      description: `Chess entry refund — ${before.name} (${before.code})`,
      metadata: { kind: 'chess-refund', tournament: before._id }
    });
  }
  const t = await ChessTournament.findById(before._id);
  res.json({ success: true, message: mine && mine.paid > 0 ? 'Withdrawn and refunded' : 'Withdrawn', tournament: view(t, req.user) });
}));

/* ---------------- Lifecycle ---------------- */
/** Refunds every remaining paid entry. Safe to run again after a failure. */
async function refundAll(t) {
  let failed = 0;
  for (const p of t.players.filter((x) => x.paid > 0)) {
    // Zero the entry first so a retry never refunds twice.
    const claimed = await ChessTournament.updateOne(
      { _id: t._id, players: { $elemMatch: { user: p.user, paid: p.paid } } },
      { $set: { 'players.$.paid': 0 } }
    );
    if (!claimed.modifiedCount) continue;
    try {
      await walletBridge.creditTx(p.user, p.paid, {
        type: TX_TYPES.REFUND,
        allowFrozen: true,
        description: `Chess entry refund — ${t.name} (${t.code}) cancelled`,
        metadata: { kind: 'chess-refund', tournament: t._id }
      });
      notify(p.user, { title: 'Tournament cancelled', message: `${t.name} was cancelled. Your ${t.currency} ${p.paid} entry fee was refunded.`, category: 'bet' });
    } catch (e) {
      failed++;
      logger.error('chess refund failed', e);
      await ChessTournament.updateOne({ _id: t._id, 'players.user': p.user }, { $set: { 'players.$.paid': p.paid } });
    }
  }
  return failed;
}

router.post('/tournaments/:key/cancel', requireAuth, asyncHandler(async (req, res) => {
  const current = await ChessTournament.findOne(findFilter(req.params.key));
  if (!current) return res.status(404).json({ success: false, message: 'Tournament not found' });
  const isAdmin = req.user.role === 'admin';
  const isOrganizer = String(current.organizer) === String(req.user._id);
  // Organisers can cancel while registration is open; admins any time before results.
  if (!isAdmin && !(isOrganizer && current.status === 'registering')) {
    return res.status(403).json({ success: false, message: 'Only an admin, or the organiser before the start, can cancel' });
  }
  let t = await ChessTournament.findOneAndUpdate(
    { _id: current._id, status: { $in: isAdmin ? ['registering', 'active'] : ['registering'] } },
    { $set: { status: 'cancelled', cancelledAt: new Date() } },
    { new: true }
  );
  if (!t) {
    if (current.status !== 'cancelled') return res.status(409).json({ success: false, message: `Tournament is already ${current.status}` });
    t = current; // resume refunds after an earlier failure
  }
  const failed = await refundAll(t);
  t = await ChessTournament.findById(t._id);
  res.status(failed ? 500 : 200).json({
    success: !failed,
    message: failed ? `${failed} refund(s) failed; cancel again to retry` : 'Tournament cancelled and entries refunded',
    tournament: view(t, req.user)
  });
}));

router.post('/tournaments/:key/start', requireAuth, asyncHandler(async (req, res) => {
  const current = await ChessTournament.findOne(findFilter(req.params.key));
  if (!current) return res.status(404).json({ success: false, message: 'Tournament not found' });
  if (req.user.role !== 'admin' && String(current.organizer) !== String(req.user._id)) {
    return res.status(403).json({ success: false, message: 'Only the organiser or an admin can start it' });
  }
  const t = await ChessTournament.findOneAndUpdate(
    { _id: current._id, status: 'registering', [`players.${MIN_PLAYERS_TO_START - 1}`]: { $exists: true } },
    { $set: { status: 'active' } },
    { new: true }
  );
  if (!t) {
    return res.status(409).json({
      success: false,
      message: current.status !== 'registering' ? `Tournament is already ${current.status}` : `At least ${MIN_PLAYERS_TO_START} players are needed to start`
    });
  }
  t.players.forEach((p) => notify(p.user, { title: 'Tournament started', message: `${t.name} has started. Good luck!`, category: 'bet' }));
  res.json({ success: true, message: 'Tournament started', tournament: view(t, req.user) });
}));

/** Pays every unpaid payout once. Safe to run again after a failure. */
async function payOut(t) {
  let failed = 0;
  for (const p of t.payouts.filter((x) => !x.paid && x.amount > 0)) {
    const claimed = await ChessTournament.updateOne(
      { _id: t._id, payouts: { $elemMatch: { place: p.place, paid: false } } },
      { $set: { 'payouts.$.paid': true } }
    );
    if (!claimed.modifiedCount) continue;
    try {
      await walletBridge.creditTx(p.user, p.amount, {
        type: TX_TYPES.REFUND,
        allowFrozen: true,
        description: `Chess prize — ${t.name} (${t.code}), place ${p.place}`,
        metadata: { kind: 'chess-prize', tournament: t._id, place: p.place }
      });
      notify(p.user, { title: 'Tournament prize', message: `You placed ${p.place} in ${t.name} and won ${t.currency} ${p.amount}.`, category: 'bet' });
    } catch (e) {
      failed++;
      logger.error('chess payout failed', e);
      await ChessTournament.updateOne({ _id: t._id, 'payouts.place': p.place }, { $set: { 'payouts.$.paid': false } });
    }
  }
  return failed;
}

/**
 * Admin: record the final placings and pay the prizes.
 * Body: { standings: [userId of 1st, userId of 2nd, ...] } (at least the paid places).
 */
router.post('/tournaments/:key/finish', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  const current = await ChessTournament.findOne(findFilter(req.params.key));
  if (!current) return res.status(404).json({ success: false, message: 'Tournament not found' });

  let t = current;
  if (current.status !== 'finished') {
    if (current.status !== 'active') return res.status(409).json({ success: false, message: `Start the tournament before recording results (it is ${current.status})` });
    const standings = Array.isArray(req.body && req.body.standings) ? req.body.standings.map(String) : [];
    const table = prizeTable(current);
    const players = new Map(current.players.map((p) => [String(p.user), p]));
    if (standings.length < table.prizes.length) {
      return res.status(422).json({ success: false, message: `Give the top ${table.prizes.length} finishers in order` });
    }
    if (new Set(standings).size !== standings.length || standings.some((id) => !players.has(id))) {
      return res.status(422).json({ success: false, message: 'Standings must list distinct players from this tournament' });
    }
    const payouts = standings.map((id, i) => ({
      place: i + 1,
      user: id,
      name: players.get(id).name,
      amount: (table.prizes[i] && table.prizes[i].amount) || 0,
      paid: false
    }));
    t = await ChessTournament.findOneAndUpdate(
      { _id: current._id, status: 'active' },
      { $set: { status: 'finished', finishedAt: new Date(), payouts } },
      { new: true }
    );
    if (!t) return res.status(409).json({ success: false, message: 'Tournament was changed by someone else' });
  }
  // Finished already: resume any payout that failed last time.
  const failed = await payOut(t);
  t = await ChessTournament.findById(t._id);
  res.status(failed ? 500 : 200).json({
    success: !failed,
    message: failed ? `${failed} payout(s) failed; finish again to retry` : 'Results recorded and prizes paid',
    tournament: view(t, req.user)
  });
}));

/** Admin: tournaments needing action, with player ids so placings can be recorded. */
router.get('/admin/tournaments', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  const status = ['registering', 'active', 'finished', 'cancelled'].includes(req.query.status) ? [req.query.status] : ['registering', 'active'];
  const items = await ChessTournament.find({ status: { $in: status } }).populate('organizer', 'fullName phone').sort({ startTime: 1 }).limit(200);
  res.json({
    success: true,
    items: items.map((t) => ({
      ...view(t, req.user),
      organizer: t.organizer && { fullName: t.organizer.fullName, phone: t.organizer.phone },
      playerList: t.players.map((p) => ({ id: String(p.user), name: p.name, paid: p.paid })),
      unpaidPayouts: t.payouts.filter((p) => !p.paid && p.amount > 0).length
    }))
  });
}));

module.exports = router;
module.exports.prizeTable = prizeTable;

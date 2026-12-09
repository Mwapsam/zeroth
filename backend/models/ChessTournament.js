const mongoose = require('mongoose');

/**
 * Chess tournament with a real-money entry fee.
 *
 * Money rules (enforced in routes/chess.js):
 *  - joining debits the entry fee from the player's wallet; withdrawing before
 *    the start, or a cancellation, refunds it
 *  - the prize pool is the fees actually paid minus the platform fee
 *  - only an admin records the final placings; each payout is credited once
 */
const PRIZE_STRUCTURES = {
  'top3-50-30-20': [50, 30, 20],
  'top3-60-25-15': [60, 25, 15],
  top5: [40, 25, 15, 10, 10],
  wta: [100]
};

const playerSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: String,
    paid: { type: Number, default: 0 },
    joinedAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const payoutSchema = new mongoose.Schema(
  {
    place: Number,
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    name: String,
    amount: Number,
    paid: { type: Boolean, default: false }
  },
  { _id: false }
);

const chessTournamentSchema = new mongoose.Schema(
  {
    code: { type: String, unique: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    format: { type: String, enum: ['bullet', 'blitz', 'classical'], default: 'blitz' },
    maxPlayers: { type: Number, enum: [8, 16, 32, 64], default: 16 },
    entryFee: { type: Number, min: 0, max: 100000, default: 0 },
    currency: { type: String, default: 'ZMW' },
    prizeStructure: { type: String, enum: Object.keys(PRIZE_STRUCTURES), default: 'top3-50-30-20' },
    platformFeePct: { type: Number, min: 0, max: 50, default: 10 },
    startTime: { type: Date, required: true },
    organizer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: {
      type: String,
      enum: ['registering', 'active', 'finished', 'cancelled'],
      default: 'registering',
      index: true
    },
    players: { type: [playerSchema], default: [] },
    payouts: { type: [payoutSchema], default: [] },
    finishedAt: Date,
    cancelledAt: Date
  },
  { timestamps: true }
);

chessTournamentSchema.index({ status: 1, startTime: 1 });
chessTournamentSchema.index({ 'players.user': 1 });

/** Fees collected so far. */
chessTournamentSchema.virtual('pot').get(function () {
  return Math.round(this.players.reduce((s, p) => s + (p.paid || 0), 0) * 100) / 100;
});

chessTournamentSchema.set('toJSON', { virtuals: true });
chessTournamentSchema.set('toObject', { virtuals: true });

module.exports = mongoose.model('ChessTournament', chessTournamentSchema);
module.exports.PRIZE_STRUCTURES = PRIZE_STRUCTURES;

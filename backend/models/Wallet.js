const mongoose = require('mongoose');

const walletSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true, index: true },
    currency: { type: String, required: true },
    balance: { type: Number, default: 0, min: 0 },
    lockedBalance: { type: Number, default: 0, min: 0 },
    isFrozen: { type: Boolean, default: false }
  },
  { timestamps: true }
);

// Balance changes go through utils/walletBridge.js (atomic $inc + Transaction).

module.exports = mongoose.model('Wallet', walletSchema);
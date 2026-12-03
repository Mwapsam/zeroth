const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
const { ROLES } = require('../config/constants');

/*
 * v3 user schema. Wallet balances live in the separate Wallet model
 * (see models/Wallet.js and utils/walletBridge.js), not on the user.
 *
 * Legacy-compat fields (etfHoldings, etfWatchlist, favorites, the `name`
 * virtual and toPublic()) keep the older controllers mounted in server.js
 * (etf, market, messages, social, ...) working against this schema.
 */
const userSchema = new mongoose.Schema(
  {
    fullName: { type: String, trim: true, maxlength: 120 },
    email: { type: String, trim: true, lowercase: true, unique: true, sparse: true, index: true },
    phone: { type: String, trim: true, unique: true, sparse: true, index: true },
    passwordHash: { type: String, required: true, select: false },
    country: { type: String, required: true, uppercase: true, maxlength: 2 },
    currency: { type: String, required: true },
    role: { type: String, enum: Object.values(ROLES), default: ROLES.USER, index: true },
    avatar: { type: String, default: 'images/default-avatar.png' },
    isActive: { type: Boolean, default: true },
    lastLoginAt: Date,
    refreshTokens: [{ token: String, createdAt: { type: Date, default: Date.now } }],
    // Bumped on logout-all / password change: invalidates all outstanding JWTs.
    tokenVersion: { type: Number, default: 0 },
    passwordReset: { tokenHash: String, expiresAt: Date },

    vendorRequest: {
      status: { type: String, enum: ['pending', 'approved', 'rejected'] },
      businessName: String,
      category: String,
      address: String,
      phone: String,
      email: String,
      lat: Number,
      lng: Number,
      description: String,
      nextOfKin: { name: String, phone: String, address: String, relationship: String },
      payout: { method: String, number: String },
      commission: Number,
      // File names inside <UPLOAD_DIR>/kyc (never public).
      documents: { passport: String, nrc: String, license: String, voter: String, selfie: String },
      requestedAt: Date,
      reviewedAt: Date
    },

    /* ---- legacy-compat ---- */
    favorites: [{ type: String }],
    etfWatchlist: [{ type: String }],
    etfHoldings: [
      {
        symbol: { type: String, required: true },
        company: String,
        shares: { type: Number, default: 0, min: 0 },
        avgPrice: { type: Number, default: 0, min: 0 },
        exchange: String,
        currency: { type: String, default: 'ZMW' }
      }
    ]
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
  }
);

// Legacy code reads/writes `user.name`; v3 stores `fullName`.
userSchema
  .virtual('name')
  .get(function () {
    return this.fullName;
  })
  .set(function (v) {
    this.fullName = v;
  });

userSchema.methods.comparePassword = function (plain) {
  return bcrypt.compare(plain, this.passwordHash);
};

userSchema.statics.hashPassword = async function (plain) {
  const rounds = Number(process.env.BCRYPT_ROUNDS || 12);
  return bcrypt.hash(plain, rounds);
};

userSchema.methods.toSafeJSON = function () {
  const obj = this.toObject();
  delete obj.passwordHash;
  delete obj.refreshTokens;
  delete obj.passwordReset;
  delete obj.tokenVersion;
  if (obj.vendorRequest) {
    const { status, businessName, requestedAt, reviewedAt } = obj.vendorRequest;
    obj.vendorRequest = { status, businessName, requestedAt, reviewedAt };
  }
  return obj;
};

// Legacy alias
userSchema.methods.toPublic = userSchema.methods.toSafeJSON;

module.exports = mongoose.model('User', userSchema);

const crypto = require('crypto');
const express = require('express');
const { body } = require('express-validator');
const router = express.Router();

const User = require('../models/User');
const AuditLog = require('../models/AuditLog');
const walletBridge = require('../utils/walletBridge');
const { currencyForCountry } = require('../utils/currency');
const { signAccess, signRefresh, verifyRefresh, hashToken } = require('../utils/token');
const { handleValidation } = require('../middleware/validate');
const { authLimiter } = require('../middleware/rateLimiter');
const { asyncHandler } = require('../middleware/errorHandler');
const { requireAuth } = require('../middleware/auth');
const { sendMail, sendPasswordReset } = require('../utils/mailer');
const logger = require('../utils/logger');
const { CURRENCIES } = require('../config/constants');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_SESSIONS = 10;
const RESET_TTL_MS = 30 * 60 * 1000;

const identifierRule = () =>
  body('identifier')
    .isString().withMessage('Phone or email is required')
    .bail()
    .trim()
    .isLength({ min: 3, max: 150 }).withMessage('Phone or email is required');

const passwordRule = (field) =>
  body(field).isString().isLength({ min: 8, max: 128 }).withMessage('Password must be at least 8 characters');

function lookup(identifier) {
  const id = String(identifier).trim();
  return EMAIL_RE.test(id) ? { email: id.toLowerCase() } : { phone: id };
}

/** Issues a new access+refresh pair and stores the refresh token hashed. */
async function issueTokens(user) {
  const accessToken = signAccess(user);
  const refreshToken = signRefresh(user);
  user.refreshTokens.push({ token: hashToken(refreshToken) });
  if (user.refreshTokens.length > MAX_SESSIONS) user.refreshTokens = user.refreshTokens.slice(-MAX_SESSIONS);
  await user.save();
  return { accessToken, refreshToken };
}

/* -------------------- REGISTER -------------------- */
router.post(
  '/register',
  authLimiter,
  [
    body('country').isIn(Object.keys(CURRENCIES)).withMessage('Invalid country'),
    passwordRule('password'),
    body('fullName').optional().isString().isLength({ min: 2, max: 120 }),
    identifierRule()
  ],
  handleValidation,
  asyncHandler(async (req, res) => {
    const { country, password, fullName, identifier } = req.body;
    const query = lookup(identifier);

    if (await User.exists(query)) {
      return res.status(409).json({ success: false, message: 'An account with this identifier already exists' });
    }

    const curr = currencyForCountry(country);
    const user = await User.create({
      fullName: fullName || 'User',
      ...query,
      passwordHash: await User.hashPassword(password),
      country,
      currency: curr.code
    });

    await walletBridge.getWallet(user);

    await AuditLog.create({
      actor: user._id,
      action: 'user.register',
      ip: req.ip,
      userAgent: req.headers['user-agent']
    });

    if (user.email) {
      sendMail({
        to: user.email,
        subject: 'Welcome to Zeroth Business Solutions',
        text: `Hi ${user.fullName}, your account is ready. Currency: ${curr.code}.`
      }).catch(() => {});
    }

    const tokens = await issueTokens(user);
    res.status(201).json({
      success: true,
      message: 'Registration successful',
      user: user.toSafeJSON(),
      currency: curr,
      ...tokens
    });
  })
);

/* -------------------- LOGIN -------------------- */
router.post(
  '/login',
  authLimiter,
  [identifierRule(), body('password').isString().notEmpty()],
  handleValidation,
  asyncHandler(async (req, res) => {
    const user = await User.findOne(lookup(req.body.identifier)).select('+passwordHash');
    if (!user || !(await user.comparePassword(req.body.password))) {
      return res.status(401).json({ success: false, message: 'Invalid credentials' });
    }
    if (!user.isActive) {
      return res.status(403).json({ success: false, message: 'Account is disabled' });
    }

    user.lastLoginAt = new Date();
    const tokens = await issueTokens(user);
    const wallet = await walletBridge.getWallet(user);

    res.json({
      success: true,
      message: 'Login successful',
      user: user.toSafeJSON(),
      wallet: { currency: wallet.currency, balance: wallet.balance },
      ...tokens
    });
  })
);

/* -------------------- REFRESH (rotating, with reuse detection) -------------------- */
router.post(
  '/refresh',
  authLimiter,
  [body('refreshToken').isString().notEmpty()],
  handleValidation,
  asyncHandler(async (req, res) => {
    let payload;
    try {
      payload = verifyRefresh(req.body.refreshToken);
    } catch {
      return res.status(401).json({ success: false, message: 'Invalid or expired refresh token' });
    }

    const user = await User.findById(payload.sub);
    if (!user || !user.isActive || (payload.tv || 0) !== (user.tokenVersion || 0)) {
      return res.status(401).json({ success: false, message: 'Invalid refresh token' });
    }

    const hashed = hashToken(req.body.refreshToken);
    // Atomically consume the token so it can be used exactly once.
    const consumed = await User.updateOne(
      { _id: user._id, 'refreshTokens.token': hashed },
      { $pull: { refreshTokens: { token: hashed } } }
    );
    if (!consumed.modifiedCount) {
      // A validly-signed token that is no longer stored was already used:
      // assume it was stolen and revoke every session for this user.
      await User.updateOne({ _id: user._id }, { $inc: { tokenVersion: 1 }, $set: { refreshTokens: [] } });
      logger.warn(`Refresh token reuse detected for user ${user._id}; all sessions revoked`);
      return res.status(401).json({ success: false, message: 'Refresh token revoked' });
    }

    const fresh = await User.findById(user._id);
    const tokens = await issueTokens(fresh);
    res.json({ success: true, ...tokens });
  })
);

/* -------------------- LOGOUT -------------------- */
router.post('/logout', requireAuth, asyncHandler(async (req, res) => {
  const { refreshToken, all } = req.body || {};
  if (all) {
    // Sign out everywhere: invalidates all access + refresh tokens.
    await User.updateOne({ _id: req.user._id }, { $inc: { tokenVersion: 1 }, $set: { refreshTokens: [] } });
  } else if (typeof refreshToken === 'string') {
    await User.updateOne({ _id: req.user._id }, { $pull: { refreshTokens: { token: hashToken(refreshToken) } } });
  }
  res.json({ success: true, message: 'Logged out' });
}));

/* -------------------- ME -------------------- */
router.get('/me', requireAuth, asyncHandler(async (req, res) => {
  const wallet = await walletBridge.getWallet(req.user);
  res.json({
    success: true,
    user: req.user.toSafeJSON(),
    wallet: { currency: wallet.currency, balance: wallet.balance }
  });
}));

/* -------------------- CHANGE PASSWORD -------------------- */
router.post(
  '/change-password',
  requireAuth,
  [body('currentPassword').isString().notEmpty(), passwordRule('newPassword')],
  handleValidation,
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user._id).select('+passwordHash');
    if (!(await user.comparePassword(req.body.currentPassword))) {
      return res.status(400).json({ success: false, message: 'Current password is incorrect' });
    }
    user.passwordHash = await User.hashPassword(req.body.newPassword);
    user.refreshTokens = [];
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();
    res.json({ success: true, message: 'Password updated. Please log in again.' });
  })
);

/* -------------------- FORGOT PASSWORD -------------------- */
router.post(
  '/forgot-password',
  authLimiter,
  [identifierRule()],
  handleValidation,
  asyncHandler(async (req, res) => {
    const generic = { success: true, message: 'If an account exists, a reset link has been sent.' };
    const user = await User.findOne(lookup(req.body.identifier));
    if (!user || !user.isActive) return res.json(generic);

    const token = crypto.randomBytes(32).toString('hex');
    user.passwordReset = { tokenHash: hashToken(token), expiresAt: new Date(Date.now() + RESET_TTL_MS) };
    await user.save();

    const base = (process.env.PUBLIC_URL || process.env.CLIENT_URL || '').replace(/\/$/, '');
    const resetUrl = `${base}/?resetToken=${token}`;
    if (user.email) {
      await sendPasswordReset(user, resetUrl);
    } else {
      // No SMS provider yet: phone-only accounts are reset with admin help.
      logger.warn(`Password reset requested for phone-only user ${user._id}; no SMS provider configured`);
    }
    if (process.env.NODE_ENV !== 'production') logger.info(`[dev] password reset link: ${resetUrl}`);
    res.json(generic);
  })
);

/* -------------------- RESET PASSWORD -------------------- */
router.post(
  '/reset-password',
  authLimiter,
  [body('token').isString().isLength({ min: 32, max: 128 }), passwordRule('newPassword')],
  handleValidation,
  asyncHandler(async (req, res) => {
    const user = await User.findOne({
      'passwordReset.tokenHash': hashToken(req.body.token),
      'passwordReset.expiresAt': { $gt: new Date() }
    });
    if (!user) return res.status(400).json({ success: false, message: 'Reset link is invalid or has expired' });

    user.passwordHash = await User.hashPassword(req.body.newPassword);
    user.passwordReset = undefined;
    user.refreshTokens = [];
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();
    await AuditLog.create({ actor: user._id, action: 'user.password_reset', ip: req.ip }).catch(() => {});
    res.json({ success: true, message: 'Password reset. You can now log in.' });
  })
);

module.exports = router;

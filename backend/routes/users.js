const escapeRegex = require('../utils/escapeRegex');
const express = require('express');
const { body } = require('express-validator');
const router = express.Router();

const User = require('../models/User');
const Wallet = require('../models/Wallet');
const Transaction = require('../models/Transaction');
const { requireAuth, requireRole } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');
const { handleValidation } = require('../middleware/validate');
const { imageUpload, publicUrl } = require('../middleware/upload');
const { CURRENCIES, ROLES, TX_STATUS } = require('../config/constants');
const { currencyForCountry } = require('../utils/currency');

const isId = (v) => /^[a-f0-9]{24}$/i.test(String(v));
/** Fields anyone signed in may see about another user. */
const PUBLIC_FIELDS = '_id fullName avatar country role createdAt';
const publicUser = (u) => ({
  _id: u._id, id: String(u._id), fullName: u.fullName, name: u.fullName,
  avatar: u.avatar, country: u.country, role: u.role, createdAt: u.createdAt
});
// Avatars must be our own uploads, bundled images, or https URLs.
const isSafeAvatar = (v) => /^\/uploads\/images\/[\w.-]+$/.test(v) || /^images\/[\w./-]+$/.test(v) || /^https:\/\/[^\s"'<>]+$/.test(v);

router.get('/me', requireAuth, (req, res) => {
  res.json({ success: true, user: req.user.toSafeJSON() });
});

router.patch(
  '/me',
  requireAuth,
  [
    body('fullName').optional().isString().trim().isLength({ min: 2, max: 120 }),
    body('country').optional().isIn(Object.keys(CURRENCIES)),
    body('avatar').optional().isString().isLength({ max: 500 }).custom(isSafeAvatar).withMessage('Invalid avatar URL')
  ],
  handleValidation,
  asyncHandler(async (req, res) => {
    const { fullName, country, avatar } = req.body;
    if (fullName !== undefined) req.user.fullName = fullName;
    if (avatar !== undefined) req.user.avatar = avatar;

    if (country !== undefined && country !== req.user.country) {
      const currency = currencyForCountry(country).code;
      const wallet = await Wallet.findOne({ user: req.user._id });
      if (wallet && wallet.currency !== currency) {
        // The balance is denominated in the old currency: only switch an empty wallet.
        const pending = await Transaction.exists({ wallet: wallet._id, status: TX_STATUS.PENDING });
        const switched = !pending && await Wallet.findOneAndUpdate(
          { _id: wallet._id, balance: 0 }, { $set: { currency } }, { new: true }
        );
        if (!switched) {
          return res.status(409).json({
            success: false,
            message: `Your wallet holds ${wallet.currency}. Empty it (and settle pending transactions) before changing country.`
          });
        }
      }
      req.user.country = country;
      req.user.currency = currency;
    }
    await req.user.save();
    res.json({ success: true, user: req.user.toSafeJSON() });
  })
);

router.post('/me/avatar', requireAuth, imageUpload.single('avatar'), asyncHandler(async (req, res) => {
  if (!req.file) return res.status(422).json({ success: false, message: 'Image file "avatar" is required' });
  req.user.avatar = publicUrl(req.file);
  await req.user.save();
  res.json({ success: true, avatar: req.user.avatar, user: req.user.toSafeJSON() });
}));

/**
 * Find people to message/follow. Name search is partial; an email or phone
 * number only matches exactly, so contact details cannot be enumerated.
 */
router.get('/search', requireAuth, asyncHandler(async (req, res) => {
  const q = String(req.query.q || '').trim();
  if (q.length < 2) return res.json({ success: true, users: [] });
  const filter = { isActive: true, _id: { $ne: req.user._id } };
  if (q.includes('@')) filter.email = q.toLowerCase();
  else if (/^\+?[\d\s-]{6,}$/.test(q)) filter.phone = q.replace(/[\s-]/g, '');
  else filter.fullName = new RegExp(escapeRegex(q), 'i');
  const users = await User.find(filter).select(PUBLIC_FIELDS).limit(20);
  res.json({ success: true, users: users.map(publicUser) });
}));

/* ---------------- Admin ---------------- */
router.get('/admin/users', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  const page = Math.max(1, parseInt(req.query.page || '1', 10));
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || '20', 10)));
  const filter = {};
  if (req.query.role) filter.role = String(req.query.role);
  if (req.query.q) {
    const rx = new RegExp(escapeRegex(req.query.q), 'i');
    filter.$or = [{ email: rx }, { phone: rx }, { fullName: rx }];
  }
  const [items, total] = await Promise.all([
    User.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    User.countDocuments(filter)
  ]);
  res.json({ success: true, total, page, limit, items: items.map((u) => u.toSafeJSON()) });
}));

router.patch('/admin/users/:id/role', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  const role = req.body?.role;
  if (!isId(req.params.id) || !Object.values(ROLES).includes(role)) {
    return res.status(400).json({ success: false, message: `role must be one of ${Object.values(ROLES).join(', ')}` });
  }
  if (String(req.params.id) === String(req.user._id)) {
    return res.status(400).json({ success: false, message: 'You cannot change your own role' });
  }
  const user = await User.findByIdAndUpdate(req.params.id, { $set: { role } }, { new: true });
  if (!user) return res.status(404).json({ success: false, message: 'User not found' });
  res.json({ success: true, user: user.toSafeJSON() });
}));

/** Deactivating signs the user out everywhere (tokenVersion bump). */
router.patch('/admin/users/:id/active', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  const active = req.body?.active === true || req.body?.active === 'true';
  if (!isId(req.params.id)) return res.status(404).json({ success: false, message: 'User not found' });
  if (!active && String(req.params.id) === String(req.user._id)) {
    return res.status(400).json({ success: false, message: 'You cannot deactivate yourself' });
  }
  const update = active
    ? { $set: { isActive: true } }
    : { $set: { isActive: false, refreshTokens: [] }, $inc: { tokenVersion: 1 } };
  const user = await User.findByIdAndUpdate(req.params.id, update, { new: true });
  if (!user) return res.status(404).json({ success: false, message: 'User not found' });
  res.json({ success: true, user: user.toSafeJSON() });
}));

/** Public profile (signed-in users). Keep last: it matches any id. */
router.get('/:id', requireAuth, asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ success: false, message: 'User not found' });
  const user = await User.findOne({ _id: req.params.id, isActive: true }).select(PUBLIC_FIELDS);
  if (!user) return res.status(404).json({ success: false, message: 'User not found' });
  res.json({ success: true, user: publicUser(user) });
}));

module.exports = router;

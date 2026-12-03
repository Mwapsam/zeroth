const escapeRegex = require('../utils/escapeRegex');
const express = require('express');
const { body } = require('express-validator');
const router = express.Router();
const fs = require('fs');
const path = require('path');

const EducationResource = require('../models/EducationResource');
const Institution = require('../models/Institution');
const { requireAuth, requireRole, optionalAuth } = require('../middleware/auth');
const walletBridge = require('../utils/walletBridge');
const notify = require('../utils/notify');
const { TX_TYPES } = require('../config/constants');
const pick = (obj, keys) =>
  keys.reduce((out, k) => (obj && obj[k] !== undefined ? { ...out, [k]: obj[k] } : out), {});

const { asyncHandler } = require('../middleware/errorHandler');
const { handleValidation } = require('../middleware/validate');
const { libraryUpload, publicUrl, UPLOAD_DIR } = require('../middleware/upload');

/* ---- Institutions ---- */
router.get('/institutions', asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.type) filter.type = String(req.query.type);
  const items = await Institution.find(filter).sort({ name: 1 });
  res.json({ success: true, items });
}));

router.post(
  '/institutions',
  requireAuth,
  requireRole('admin'),
  [
    body('name').notEmpty(),
    body('type').isIn(['university', 'college', 'highschool', 'primaryschool'])
  ],
  handleValidation,
  asyncHandler(async (req, res) => {
    const item = await Institution.create(
      pick(req.body, ['name', 'type', 'location', 'website', 'logo', 'description'])
    );
    res.status(201).json({ success: true, item });
  })
);

router.delete('/institutions/:id', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  await Institution.deleteOne({ _id: req.params.id });
  res.json({ success: true });
}));

/* ---- Library ----
 * Free resources download for anyone. Paid ones require a purchase
 * (POST /library/:id/purchase debits the buyer and pays the uploader once).
 */
const LIBRARY_FEE_PCT = Math.min(100, Math.max(0, Number(process.env.LIBRARY_FEE_PCT) || 0));
const isId = (v) => /^[a-f0-9]{24}$/i.test(String(v));
function shapeResource(item) {
  const o = item.toObject ? item.toObject() : { ...item };
  delete o.purchasers;
  delete o.pdfUrl; // only reachable through /download
  o.id = String(o._id);
  o.downloadUrl = `/api/education/library/${o._id}/download`;
  return o;
}

router.get('/library', asyncHandler(async (req, res) => {
  const filter = { isActive: true };
  if (req.query.free === 'true') filter.price = 0;
  if (req.query.paid === 'true') filter.price = { $gt: 0 };
  if (req.query.category) filter.category = String(req.query.category);
  if (req.query.q) {
    const rx = new RegExp(escapeRegex(req.query.q), 'i');
    filter.$or = [{ title: rx }, { author: rx }];
  }
  const items = await EducationResource.find(filter).sort({ createdAt: -1 }).limit(500);
  res.json({ success: true, items: items.map(shapeResource) });
}));

router.get('/library/mine', requireAuth, asyncHandler(async (req, res) => {
  const [uploaded, purchased] = await Promise.all([
    EducationResource.find({ uploader: req.user._id }).sort({ createdAt: -1 }),
    EducationResource.find({ purchasers: req.user._id }).sort({ createdAt: -1 })
  ]);
  res.json({ success: true, uploaded: uploaded.map(shapeResource), purchased: purchased.map(shapeResource) });
}));

router.post(
  '/library',
  requireAuth,
  libraryUpload.fields([{ name: 'pdf', maxCount: 1 }, { name: 'cover', maxCount: 1 }]),
  [
    body('title').trim().notEmpty().isLength({ max: 120 }),
    body('price').optional({ values: 'falsy' }).isFloat({ min: 0, max: 100000 })
  ],
  handleValidation,
  asyncHandler(async (req, res) => {
    const pdf = req.files && req.files.pdf && req.files.pdf[0];
    const cover = req.files && req.files.cover && req.files.cover[0];
    if (!pdf) return res.status(422).json({ success: false, message: 'PDF file is required' });

    const item = await EducationResource.create({
      uploader: req.user._id,
      title: req.body.title,
      author: req.body.author && String(req.body.author).slice(0, 120),
      price: Math.round(Number(req.body.price || 0) * 100) / 100,
      category: (req.body.category && String(req.body.category).slice(0, 60)) || 'general',
      coverUrl: cover ? publicUrl(cover) : undefined,
      pdfUrl: publicUrl(pdf),
      fileName: pdf.originalname.slice(0, 200),
      fileSize: pdf.size
    });
    res.status(201).json({ success: true, item: shapeResource(item) });
  })
);

router.post('/library/:id/purchase', requireAuth, asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ success: false, message: 'Resource not found' });
  const item = await EducationResource.findOne({ _id: req.params.id, isActive: true });
  if (!item) return res.status(404).json({ success: false, message: 'Resource not found' });
  if (!(item.price > 0)) return res.json({ success: true, message: 'This resource is free' });
  if (item.uploader && item.uploader.equals(req.user._id)) return res.json({ success: true, message: 'You uploaded this resource' });

  // Claim the purchase first (idempotent), then charge; undo the claim if the charge fails.
  const claimed = await EducationResource.findOneAndUpdate(
    { _id: item._id, purchasers: { $ne: req.user._id } },
    { $addToSet: { purchasers: req.user._id } }
  );
  if (!claimed) return res.json({ success: true, message: 'Already purchased', alreadyOwned: true });
  let debit;
  try {
    debit = await walletBridge.debitTx(req.user, item.price, {
      type: TX_TYPES.PURCHASE, description: `Library: ${item.title}`, metadata: { kind: 'library', resource: item._id }
    });
  } catch (err) {
    await EducationResource.updateOne({ _id: item._id }, { $pull: { purchasers: req.user._id } });
    return res.status(err.status || 400).json({ success: false, message: err.message });
  }
  const share = Math.round(item.price * (100 - LIBRARY_FEE_PCT)) / 100;
  if (item.uploader && share > 0) {
    await walletBridge.creditTx(item.uploader, share, {
      type: TX_TYPES.DEPOSIT, description: `Library sale: ${item.title}`, allowFrozen: true, metadata: { kind: 'library-sale', resource: item._id }
    }).catch((e) => require('../utils/logger').error('library payout failed', e));
    notify(item.uploader, { title: 'Book sold', message: `"${item.title}" was purchased`, category: 'payment' });
  }
  res.status(201).json({ success: true, message: 'Purchased', wallet: walletBridge.toLegacy(debit.wallet) });
}));

router.get('/library/:id/download', optionalAuth, asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ success: false, message: 'Resource not found' });
  const item = await EducationResource.findOne({ _id: req.params.id, isActive: true }).select('+purchasers');
  if (!item || !item.pdfUrl) return res.status(404).json({ success: false, message: 'Resource not found' });

  if (item.price > 0) {
    if (!req.user) return res.status(401).json({ success: false, message: 'Sign in to download this resource' });
    const allowed = req.user.role === 'admin'
      || (item.uploader && item.uploader.equals(req.user._id))
      || item.purchasers.some((p) => p.equals(req.user._id));
    if (!allowed) return res.status(402).json({ success: false, message: 'Purchase required', price: item.price });
  }

  const rel = item.pdfUrl.replace(/^\/uploads\//, '');
  const filePath = path.resolve(UPLOAD_DIR, rel);
  if (!filePath.startsWith(path.resolve(UPLOAD_DIR) + path.sep) || !fs.existsSync(filePath)) {
    return res.status(404).json({ success: false, message: 'File missing on server' });
  }
  await EducationResource.updateOne({ _id: item._id }, { $inc: { downloads: 1 } });
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.download(filePath, item.fileName || `${item.title}.pdf`);
}));

router.delete('/library/:id', requireAuth, asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ success: false, message: 'Resource not found' });
  const item = await EducationResource.findById(req.params.id);
  if (!item) return res.status(404).json({ success: false, message: 'Resource not found' });
  if (!(item.uploader && item.uploader.equals(req.user._id)) && req.user.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Forbidden' });
  }
  // Soft delete: buyers keep their purchase record.
  await EducationResource.updateOne({ _id: item._id }, { $set: { isActive: false } });
  res.json({ success: true, message: 'Resource removed' });
}));

module.exports = router;
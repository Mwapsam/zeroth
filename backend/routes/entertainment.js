const escapeRegex = require('../utils/escapeRegex');
const express = require('express');
const { body } = require('express-validator');
const router = express.Router();

const EntertainmentItem = require('../models/EntertainmentItem');
const TVStation = require('../models/TVStation');
const { requireAuth, requireRole } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');
const { handleValidation } = require('../middleware/validate');
const { entertainmentUpload, publicUrl } = require('../middleware/upload');

router.get('/items', asyncHandler(async (req, res) => {
  const filter = { isApproved: true };
  if (req.query.category) filter.category = req.query.category;
  if (req.query.q) filter.title = new RegExp(escapeRegex(req.query.q), 'i');
  const items = await EntertainmentItem.find(filter).sort({ createdAt: -1 }).limit(200);
  res.json({ success: true, items });
}));

router.post(
  '/items',
  requireAuth,
  entertainmentUpload.fields([{ name: 'media', maxCount: 1 }, { name: 'thumbnail', maxCount: 1 }]),
  [
    body('title').trim().notEmpty().isLength({ max: 150 }),
    body('category').isIn(['cartoons', 'music', 'movies', 'sports'])
  ],
  handleValidation,
  asyncHandler(async (req, res) => {
    const media = req.files && req.files.media && req.files.media[0];
    const thumb = req.files && req.files.thumbnail && req.files.thumbnail[0];
    if (!media) return res.status(422).json({ success: false, message: 'Media file is required' });
    const isAdmin = req.user.role === 'admin';
    const item = await EntertainmentItem.create({
      uploader: req.user._id,
      title: req.body.title,
      category: req.body.category,
      description: req.body.description && String(req.body.description).slice(0, 1000),
      mediaUrl: publicUrl(media),
      thumbnailUrl: thumb ? publicUrl(thumb) : undefined,
      duration: Number(req.body.duration) > 0 ? Number(req.body.duration) : undefined,
      isApproved: isAdmin
    });
    res.status(201).json({
      success: true,
      item,
      message: isAdmin ? 'Published' : 'Uploaded. It will appear once an admin approves it.'
    });
  })
);

/** The caller's uploads, including ones awaiting approval. */
router.get('/items/mine', requireAuth, asyncHandler(async (req, res) => {
  const items = await EntertainmentItem.find({ uploader: req.user._id }).sort({ createdAt: -1 });
  res.json({ success: true, items });
}));

/** Admin moderation queue. */
router.get('/items/pending', requireAuth, requireRole('admin'), asyncHandler(async (_req, res) => {
  const items = await EntertainmentItem.find({ isApproved: false }).sort({ createdAt: 1 }).limit(200);
  res.json({ success: true, items });
}));

router.delete('/items/:id', requireAuth, asyncHandler(async (req, res) => {
  if (!/^[a-f0-9]{24}$/i.test(req.params.id)) return res.status(404).json({ success: false, message: 'Item not found' });
  const item = await EntertainmentItem.findById(req.params.id);
  if (!item) return res.status(404).json({ success: false, message: 'Item not found' });
  if (!(item.uploader && item.uploader.equals(req.user._id)) && req.user.role !== 'admin') {
    return res.status(403).json({ success: false, message: 'Forbidden' });
  }
  await item.deleteOne();
  res.json({ success: true, message: 'Item removed' });
}));

router.patch(
  '/items/:id/approve',
  requireAuth,
  requireRole('admin'),
  asyncHandler(async (req, res) => {
    const item = await EntertainmentItem.findByIdAndUpdate(req.params.id, { isApproved: true }, { new: true });
    if (!item) return res.status(404).json({ success: false, message: 'Item not found' });
    res.json({ success: true, item });
  })
);

/* ---- TV stations ---- */
router.get('/tv', asyncHandler(async (req, res) => {
  const items = await TVStation.find({ isActive: true }).sort({ createdAt: -1 });
  res.json({ success: true, items });
}));

router.post(
  '/tv',
  requireAuth,
  requireRole('admin'),
  [body('name').notEmpty().isLength({ max: 60 })],
  handleValidation,
  asyncHandler(async (req, res) => {
    const item = await TVStation.create({
      name: req.body.name,
      type: req.body.type || 'streaming',
      url: req.body.url,
      icon: req.body.icon || '📺',
      addedBy: req.user._id
    });
    res.status(201).json({ success: true, item });
  })
);

router.delete('/tv/:id', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  await TVStation.deleteOne({ _id: req.params.id });
  res.json({ success: true });
}));

module.exports = router;
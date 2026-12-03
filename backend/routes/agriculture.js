/*
 * Agriculture: produce/livestock listings and animal movement permits.
 */
const crypto = require('crypto');
const express = require('express');
const { body } = require('express-validator');
const router = express.Router();

const AgricultureListing = require('../models/AgricultureListing');
const AnimalPermit = require('../models/AnimalPermit');
const escapeRegex = require('../utils/escapeRegex');
const notify = require('../utils/notify');
const { generateRef } = require('../utils/helpers');
const { hashToken } = require('../utils/token');
const { requireAuth, optionalAuth } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');
const { handleValidation } = require('../middleware/validate');
const { imageUpload, publicUrl } = require('../middleware/upload');
const { permitRules } = require('../utils/validators');

const CATEGORIES = ['crop', 'livestock', 'produce', 'equipment', 'input', 'other'];
const isId = (v) => /^[a-f0-9]{24}$/i.test(String(v));
const str = (v, max) => (v === undefined || v === null || v === '' ? undefined : String(v).trim().slice(0, max));
const num = (v) => (v === undefined || v === null || v === '' || Number.isNaN(Number(v)) ? undefined : Number(v));

/** Accepts the model's names plus the frontend's (desc, qty, region/city, image). */
function listingFields(b) {
  const out = {
    name: str(b.name, 150),
    category: b.category === undefined ? undefined : (CATEGORIES.includes(b.category) ? b.category : 'other'),
    description: str(b.description ?? b.desc, 1000),
    price: num(b.price),
    unit: str(b.unit, 20),
    quantity: num(b.quantity ?? b.qty),
    location: str(b.location ?? [b.city, b.region].filter(Boolean).join(', '), 200),
    contactName: str(b.contactName ?? b.seller ?? b.sellerName, 120),
    contactPhone: str(b.contactPhone ?? b.phone, 40)
  };
  // Only allow a pre-hosted image URL that is ours or https.
  const url = str(b.imageUrl ?? b.image, 400);
  if (url && (/^\/uploads\//.test(url) || /^https:\/\//.test(url))) out.imageUrl = url;
  Object.keys(out).forEach((k) => out[k] === undefined && delete out[k]);
  return out;
}

/* ---------------- Listings ---------------- */
router.get('/categories', (_req, res) => res.json({ success: true, categories: CATEGORIES }));

router.get('/', asyncHandler(async (req, res) => {
  const filter = { isActive: true };
  if (req.query.category) filter.category = String(req.query.category);
  if (req.query.seller && isId(req.query.seller)) filter.seller = req.query.seller;
  if (req.query.q) {
    const rx = new RegExp(escapeRegex(req.query.q), 'i');
    filter.$or = [{ name: rx }, { description: rx }, { location: rx }];
  }
  const items = await AgricultureListing.find(filter).sort({ createdAt: -1 }).limit(200)
    .populate('seller', 'fullName phone');
  res.json({ success: true, items });
}));

router.get('/mine', requireAuth, asyncHandler(async (req, res) => {
  const items = await AgricultureListing.find({ seller: req.user._id }).sort({ createdAt: -1 });
  res.json({ success: true, items });
}));

router.post(
  '/',
  requireAuth,
  imageUpload.single('image'),
  [body('name').trim().notEmpty().isLength({ max: 150 }), body('price').isFloat({ gt: 0 })],
  handleValidation,
  asyncHandler(async (req, res) => {
    const fields = listingFields(req.body);
    if (req.file) fields.imageUrl = publicUrl(req.file);
    const item = await AgricultureListing.create({ category: 'produce', unit: 'kg', ...fields, seller: req.user._id });
    res.status(201).json({ success: true, item });
  })
);

async function loadOwnedListing(req, res) {
  if (!isId(req.params.id)) { res.status(404).json({ success: false, message: 'Listing not found' }); return null; }
  const item = await AgricultureListing.findById(req.params.id);
  if (!item) { res.status(404).json({ success: false, message: 'Listing not found' }); return null; }
  if (!item.seller || (!item.seller.equals(req.user._id) && req.user.role !== 'admin')) {
    res.status(403).json({ success: false, message: 'Forbidden' });
    return null;
  }
  return item;
}

router.patch('/:id', requireAuth, imageUpload.single('image'), asyncHandler(async (req, res) => {
  const item = await loadOwnedListing(req, res);
  if (!item) return;
  const fields = listingFields(req.body);
  if (req.file) fields.imageUrl = publicUrl(req.file);
  if (req.body.isActive !== undefined) fields.isActive = req.body.isActive === true || req.body.isActive === 'true';
  const saved = await AgricultureListing.findByIdAndUpdate(item._id, { $set: fields }, { new: true, runValidators: true });
  res.json({ success: true, item: saved });
}));

router.delete('/:id', requireAuth, asyncHandler(async (req, res) => {
  const item = await loadOwnedListing(req, res);
  if (!item) return;
  await item.deleteOne();
  res.json({ success: true, message: 'Listing removed' });
}));

/* ---------------- Animal permits ---------------- */
function shapePermit(p) {
  const o = p.toObject ? p.toObject() : p;
  o.id = String(o._id);
  (o.animals || []).forEach((a) => delete a.replyTokenHash);
  return o;
}

async function loadPermit(req, res, id) {
  if (!isId(id)) { res.status(404).json({ success: false, message: 'Permit not found' }); return null; }
  const permit = await AnimalPermit.findById(id);
  if (!permit) { res.status(404).json({ success: false, message: 'Permit not found' }); return null; }
  const isOwner = permit.user && String(permit.user) === String(req.user?._id);
  if (!isOwner && req.user?.role !== 'admin') {
    res.status(403).json({ success: false, message: 'Forbidden' });
    return null;
  }
  return permit;
}

router.post('/permits', optionalAuth, permitRules, handleValidation, asyncHandler(async (req, res) => {
  const b = req.body;
  const animals = b.sellers.slice(0, 100).map((s) => ({
    seller: { name: s.name, nrc: s.nrc, phone: s.phone, village: s.village, district: s.district, province: s.province },
    animal: { description: s.animalDesc, colour: s.colour },
    village: s.village, district: s.district, province: s.province,
    confirmState: 'pending'
  }));
  const c = b.clearance || {};
  const clearances = ['chief', 'vet', 'police'].filter((r) => c[r]).map((role) => ({
    role,
    name: str(c[role].name, 120), nrc: str(c[role].nrc, 60), phone: str(c[role].phone, 40),
    comment: str(c[role].comment, 500), village: str(c[role].village, 80),
    district: str(c[role].district, 80), province: str(c[role].province, 80)
  }));
  const repName = typeof b.zbsRep === 'object' && b.zbsRep ? b.zbsRep.name : b.zbsRep;
  const permit = await AnimalPermit.create({
    user: req.user?._id,
    from: b.from,
    to: b.to,
    zbsRep: { name: String(repName).slice(0, 120), date: b.zbsRepDate ? new Date(b.zbsRepDate) : new Date() },
    animals,
    clearances,
    status: 'submitted',
    submittedBy: req.user ? undefined : { name: str(b.submitterName, 120), phone: str(b.submitterPhone, 40), email: str(b.submitterEmail, 120) }
  });
  res.status(201).json({ success: true, message: 'Permit submitted', reference: permit.reference, permit: shapePermit(permit) });
}));

router.get('/permits', requireAuth, asyncHandler(async (req, res) => {
  const filter = req.user.role === 'admin' ? {} : { user: req.user._id };
  if (req.query.status) filter.status = String(req.query.status);
  const permits = await AnimalPermit.find(filter).sort({ createdAt: -1 }).limit(200);
  res.json({ success: true, permits: permits.map(shapePermit) });
}));

router.get('/permits/:id', requireAuth, asyncHandler(async (req, res) => {
  const permit = await loadPermit(req, res, req.params.id);
  if (permit) res.json({ success: true, permit: shapePermit(permit) });
}));

router.get('/permits/:id/print', requireAuth, asyncHandler(async (req, res) => {
  const permit = await loadPermit(req, res, req.params.id);
  if (permit) res.json({ success: true, printable: true, permit: shapePermit(permit) });
}));

/*
 * Generates the seller's confirmation code and one-time reply link. No SMS
 * gateway is configured, so nothing is sent: the response carries the
 * message text for the operator to deliver (sent: false).
 */
router.post('/permits/:permitId/animals/:animalIndex/notify', requireAuth, asyncHandler(async (req, res) => {
  const permit = await loadPermit(req, res, req.params.permitId);
  if (!permit) return;
  const entry = permit.animals[Number(req.params.animalIndex)];
  if (!entry) return res.status(404).json({ success: false, message: 'Animal not found' });

  const token = crypto.randomBytes(24).toString('hex');
  if (!entry.animal.code) entry.animal.code = generateRef('ZBS-CT');
  entry.replyTokenHash = hashToken(token);
  entry.notifiedAt = new Date();
  await permit.save();

  const base = (process.env.PUBLIC_BASE_URL || '').replace(/\/$/, '');
  const replyUrl = `${base}/api/agriculture/permits/${permit._id}/animals/${req.params.animalIndex}/reply?token=${token}`;
  res.json({
    success: true,
    sent: false,
    message: 'Confirmation code generated. No SMS gateway is configured: deliver the message to the seller.',
    code: entry.animal.code,
    replyUrl,
    sms: `ZBS: You are selling ${entry.animal.description || 'an animal'} (code ${entry.animal.code}). Confirm or decline: ${replyUrl}`
  });
}));

/** Seller confirms/declines via the one-time link; no account needed, but the token is. */
router.post('/permits/:permitId/animals/:animalIndex/reply', asyncHandler(async (req, res) => {
  const token = String(req.body?.token || req.query.token || '');
  const reply = String(req.body?.reply || '').toLowerCase();
  if (!isId(req.params.permitId) || !token || !['yes', 'no'].includes(reply)) {
    return res.status(400).json({ success: false, message: 'token and reply (yes|no) are required' });
  }
  const idx = Number(req.params.animalIndex);
  if (!Number.isInteger(idx) || idx < 0) return res.status(400).json({ success: false, message: 'Invalid animal index' });

  const permit = await AnimalPermit.findOneAndUpdate(
    { _id: req.params.permitId, [`animals.${idx}.replyTokenHash`]: hashToken(token) },
    { $set: { [`animals.${idx}.confirmState`]: reply === 'yes' ? 'confirmed' : 'declined' },
      $unset: { [`animals.${idx}.replyTokenHash`]: 1 } },
    { new: true }
  );
  if (!permit) return res.status(400).json({ success: false, message: 'Invalid or used link' });
  const entry = permit.animals[idx];
  notify(permit.user, {
    title: 'Seller replied',
    message: `${entry.seller?.name || 'Seller'} ${entry.confirmState} the sale of ${entry.animal?.code || 'an animal'}`,
    category: 'application'
  });
  res.json({ success: true, confirmState: entry.confirmState });
}));

router.post('/permits/:permitId/officers/:index/notify', requireAuth, asyncHandler(async (req, res) => {
  const permit = await loadPermit(req, res, req.params.permitId);
  if (!permit) return;
  const officer = permit.clearances[Number(req.params.index)];
  if (!officer) return res.status(404).json({ success: false, message: 'Officer not found' });
  officer.notifiedAt = new Date();
  if (!officer.animalCode) {
    const first = permit.animals.find((a) => a.animal && a.animal.code);
    if (first) officer.animalCode = first.animal.code;
  }
  await permit.save();
  res.json({ success: true, sent: false, message: 'Officer marked as notified (no SMS gateway configured)', officer });
}));

/** Admin decision on a permit. */
router.patch('/permits/:id/status', requireAuth, asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') return res.status(403).json({ success: false, message: 'Forbidden' });
  const next = req.body?.status;
  const from = { approved: ['submitted'], rejected: ['submitted'], completed: ['approved'] }[next];
  if (!from || !isId(req.params.id)) return res.status(400).json({ success: false, message: 'Invalid status' });
  const permit = await AnimalPermit.findOneAndUpdate(
    { _id: req.params.id, status: { $in: from } }, { $set: { status: next } }, { new: true }
  );
  if (!permit) return res.status(409).json({ success: false, message: 'Permit is not in a state that allows this change' });
  notify(permit.user, { title: `Permit ${next}`, message: `Animal permit ${permit.reference} was ${next}`, category: 'application' });
  res.json({ success: true, permit: shapePermit(permit) });
}));

module.exports = router;

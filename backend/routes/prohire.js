const escapeRegex = require('../utils/escapeRegex');
const express = require('express');
const { body } = require('express-validator');
const router = express.Router();

const path = require('path');
const ProHire = require('../models/ProHire');
const Application = require('../models/Application');
const { requireAuth, optionalAuth } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');
const { handleValidation } = require('../middleware/validate');
const { imageUpload, prohireDocsUpload, PROHIRE_DOCS } = require('../middleware/upload');

const str = (v, max) => (v === undefined || v === null ? undefined : String(v).trim().slice(0, max));
const num = (v) => (v === undefined || v === '' || !Number.isFinite(Number(v)) ? undefined : Number(v));

router.get('/', asyncHandler(async (req, res) => {
  const filter = { isActive: true };
  if (req.query.kind) filter.kind = req.query.kind;
  if (req.query.q) filter.title = new RegExp(escapeRegex(req.query.q), 'i');
  const items = await ProHire.find(filter).sort({ createdAt: -1 }).limit(200);
  res.json({ success: true, items });
}));

router.post(
  '/',
  requireAuth,
  imageUpload.array('images', 6),
  [body('title').notEmpty()],
  handleValidation,
  asyncHandler(async (req, res) => {
    const images = (req.files || []).map((f) => `/uploads/images/${f.filename}`);
    const item = await ProHire.create({
      user: req.user._id,
      kind: req.body.kind === 'vehicle' ? 'vehicle' : 'service',
      title: str(req.body.title, 150),
      description: str(req.body.description, 1000),
      category: str(req.body.category, 60),
      specialty: str(req.body.specialty, 150),
      price: num(req.body.price),
      unit: str(req.body.unit, 30),
      years: num(req.body.years),
      currency: str(req.body.currency, 3) || req.user.currency,
      location: str(req.body.location, 160),
      city: str(req.body.city, 80),
      lat: num(req.body.lat),
      lng: num(req.body.lng),
      contactPhone: str(req.body.contactPhone, 40),
      images
    });
    res.status(201).json({ success: true, item });
  })
);

/* Owner (or admin) removes a listing. */
router.delete('/:id', requireAuth, asyncHandler(async (req, res) => {
  const filter = { _id: req.params.id };
  if (req.user.role !== 'admin') filter.user = req.user._id;
  const item = await ProHire.findOneAndUpdate(filter, { isActive: false }).catch(() => null);
  if (!item) return res.status(404).json({ success: false, message: 'Not found or not yours' });
  res.json({ success: true, message: 'Removed' });
}));

/* Professionals apply to join. Documents are stored privately (never served
   statically); admins review the resulting application. */
router.post(
  '/apply',
  optionalAuth,
  prohireDocsUpload.fields(PROHIRE_DOCS.map((name) => ({ name, maxCount: 1 }))),
  [
    body('fullName').trim().notEmpty().isLength({ max: 120 }),
    body('phone').trim().notEmpty().isLength({ max: 40 }),
    body('email').optional({ checkFalsy: true }).trim().isEmail(),
    body('category').trim().notEmpty().isLength({ max: 60 })
  ],
  handleValidation,
  asyncHandler(async (req, res) => {
    const b = req.body;
    const files = req.files || {};
    const documents = {};
    PROHIRE_DOCS.forEach((k) => { if (files[k] && files[k][0]) documents[k] = path.basename(files[k][0].path); });
    const occasions = [].concat(b.occasions || []).map((x) => str(x, 40)).filter(Boolean).slice(0, 20);

    const application = await Application.create({
      user: req.user?._id,
      type: 'prohire',
      applicantName: str(b.fullName, 120),
      applicantEmail: str(b.email, 150) || undefined,
      applicantPhone: str(b.phone, 40),
      data: {
        idNumber: str(b.idNumber, 60), gender: str(b.gender, 20), dob: str(b.dob, 20),
        city: str(b.city, 80), address: str(b.address, 300),
        category: str(b.category, 60), specialty: str(b.specialty, 150), years: num(b.years),
        rate: num(b.rate), rateCurrency: str(b.rateCurrency, 3), unit: str(b.unit, 30),
        bio: str(b.bio, 1000), occasions, capacity: num(b.capacity),
        documents
      }
    });
    res.status(201).json({ success: true, reference: application.reference, application: { _id: application._id, status: application.status } });
  })
);

module.exports = router;
/*
 * Rentals: listings follow models/Rental.js. Create/update accept both the
 * model's nested shape (contact.phone, amenities.*) and the flat names the
 * frontend uses (landlordPhone/contactPhone, pets, furnished, sqm, ...).
 */
const express = require('express');
const { body } = require('express-validator');
const router = express.Router();

const Rental = require('../models/Rental');
const Application = require('../models/Application');
const User = require('../models/User');
const escapeRegex = require('../utils/escapeRegex');
const notify = require('../utils/notify');
const { requireAuth, optionalAuth } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');
const { handleValidation } = require('../middleware/validate');
const { imageUpload, publicUrl } = require('../middleware/upload');
const { rentalApplicationRules } = require('../utils/validators');

const TYPES = ['apartment', 'house', 'room', 'studio', 'office', 'shop', 'warehouse', 'land'];
const AMENITIES = ['pets', 'furnished', 'parking', 'laundry', 'water', 'power', 'security', 'wifi'];
const OWNER_STATUSES = ['available', 'rented', 'pending', 'inactive'];
const isId = (v) => /^[a-f0-9]{24}$/i.test(String(v));

const truthy = (v) => v === true || v === 'true' || v === '1' || v === 'on' || v === 1;
const num = (v) => (v === undefined || v === null || v === '' ? undefined : Number(v));

/** Maps a request body (nested or flat) onto Rental fields. Only whitelisted keys. */
function toRentalFields(b, { partial = false } = {}) {
  const out = {};
  const set = (k, v) => { if (v !== undefined && !(typeof v === 'number' && Number.isNaN(v))) out[k] = v; };
  const str = (v, max) => (v === undefined || v === null ? undefined : String(v).trim().slice(0, max));

  set('title', str(b.title, 160));
  set('type', b.type && TYPES.includes(b.type) ? b.type : (partial ? undefined : 'apartment'));
  set('description', str(b.description, 2000));
  set('address', str(b.address ?? b.location, 300));
  set('city', str(b.city, 120));
  set('province', str(b.province, 80));
  set('area', str(b.area, 80));
  set('zip', str(b.zip, 20));
  set('rent', num(b.rent ?? b.price));
  set('deposit', num(b.deposit));
  set('currency', str(b.currency, 3));
  set('bedrooms', num(b.bedrooms ?? b.beds));
  set('bathrooms', num(b.bathrooms ?? b.baths));
  set('squareMeters', num(b.squareMeters ?? b.sqm));
  if (b.availableFrom) set('availableFrom', new Date(b.availableFrom));

  const lat = num(b.geo?.lat ?? b.lat);
  const lng = num(b.geo?.lng ?? b.lng);
  if (lat !== undefined || lng !== undefined) out.geo = { lat, lng };

  const phone = str(b.contact?.phone ?? b.contactPhone ?? b.landlordPhone ?? b.phone, 40);
  if (phone) out['contact.phone'] = phone;

  const src = typeof b.amenities === 'object' && b.amenities ? b.amenities : b;
  for (const a of AMENITIES) if (src[a] !== undefined) out[`amenities.${a}`] = truthy(src[a]);
  return out;
}

function shape(r) {
  const o = r.toObject ? r.toObject() : r;
  o.id = String(o._id);
  o.image = (o.images && o.images[0]) || undefined;
  o.landlordPhone = o.contact?.phone;
  return o;
}

/* ---------------- List / search ---------------- */
router.get('/', asyncHandler(async (req, res) => {
  const { type, city, beds, minRent, maxRent, maxPrice, pets, furnished, q, sort } = req.query;
  const filter = { status: 'available' };
  if (type && TYPES.includes(type)) filter.type = type;
  if (city) filter.city = String(city);
  if (beds) filter.bedrooms = { $gte: Number(beds) || 0 };
  const max = num(maxRent ?? maxPrice);
  const min = num(minRent);
  if (min !== undefined || max !== undefined) {
    filter.rent = {};
    if (min !== undefined) filter.rent.$gte = min;
    if (max !== undefined) filter.rent.$lte = max;
  }
  if (truthy(pets)) filter['amenities.pets'] = true;
  if (truthy(furnished)) filter['amenities.furnished'] = true;
  if (q) {
    const rx = new RegExp(escapeRegex(q), 'i');
    filter.$or = [{ title: rx }, { description: rx }, { address: rx }, { city: rx }, { area: rx }];
  }
  let sortBy = { createdAt: -1 };
  if (sort === 'price-asc') sortBy = { rent: 1 };
  if (sort === 'price-desc') sortBy = { rent: -1 };

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit, 10) || 50));
  const [total, docs] = await Promise.all([
    Rental.countDocuments(filter),
    Rental.find(filter).sort(sortBy).skip((page - 1) * limit).limit(limit)
  ]);
  const items = docs.map(shape);
  res.json({ success: true, total, page, items, rentals: items });
}));

router.get('/cities', asyncHandler(async (_req, res) => {
  const cities = (await Rental.distinct('city', { status: 'available' })).sort();
  res.json({ success: true, cities });
}));

router.get('/mine', requireAuth, asyncHandler(async (req, res) => {
  const items = (await Rental.find({ landlord: req.user._id }).sort({ createdAt: -1 })).map(shape);
  res.json({ success: true, items, rentals: items });
}));

router.get('/favorites/mine', requireAuth, asyncHandler(async (req, res) => {
  const ids = (req.user.favorites || []).filter(isId);
  const items = (await Rental.find({ _id: { $in: ids } })).map(shape);
  res.json({ success: true, items, rentals: items });
}));

router.get('/applications/mine', requireAuth, asyncHandler(async (req, res) => {
  const applications = await Application.find({ user: req.user._id, type: 'rental' }).sort({ createdAt: -1 });
  res.json({ success: true, applications });
}));

/** Applications received for the caller's own listings. */
router.get('/applications/received', requireAuth, asyncHandler(async (req, res) => {
  const mine = await Rental.find({ landlord: req.user._id }).select('_id');
  const applications = await Application.find({
    type: 'rental', 'data.rentalId': { $in: mine.map((r) => r._id) }
  }).sort({ createdAt: -1 });
  res.json({ success: true, applications });
}));

router.get('/:id', asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ success: false, message: 'Rental not found' });
  const item = await Rental.findByIdAndUpdate(req.params.id, { $inc: { views: 1 } }, { new: true })
    .populate('landlord', 'fullName avatar');
  if (!item) return res.status(404).json({ success: false, message: 'Rental not found' });
  const o = shape(item);
  res.json({ success: true, item: o, rental: o });
}));

/* ---------------- Create / update / delete ---------------- */
router.post(
  '/',
  requireAuth,
  imageUpload.array('images', 6),
  [
    body('title').trim().notEmpty().isLength({ max: 160 }),
    body().custom((b) => {
      const rent = Number(b.rent ?? b.price);
      if (!(rent > 0)) throw new Error('rent must be a positive number');
      if (!(b.address ?? b.location)) throw new Error('address is required');
      if (!b.city) throw new Error('city is required');
      if (!(b.contact?.phone ?? b.contactPhone ?? b.landlordPhone ?? b.phone)) throw new Error('contact phone is required');
      return true;
    })
  ],
  handleValidation,
  asyncHandler(async (req, res) => {
    const fields = toRentalFields(req.body);
    const doc = {
      description: fields.title,
      bedrooms: 0,
      bathrooms: 0,
      availableFrom: new Date(),
      currency: req.user.currency,
      ...fields,
      landlord: req.user._id,
      images: (req.files || []).length
        ? req.files.map(publicUrl)
        // No upload: accept a plain https image link (or one of our own uploads).
        : [String(req.body.imageUrl || '').trim()].filter((u) => /^https:\/\/\S+$/.test(u) || /^\/uploads\/images\/[\w.-]+$/.test(u)).slice(0, 1)
    };
    // Expand the dotted keys produced by toRentalFields for create().
    for (const k of Object.keys(doc)) {
      if (k.includes('.')) {
        const [a, b] = k.split('.');
        doc[a] = { ...(doc[a] || {}), [b]: doc[k] };
        delete doc[k];
      }
    }
    const item = await Rental.create(doc);
    const o = shape(item);
    res.status(201).json({ success: true, item: o, rental: o });
  })
);

async function loadOwned(req, res) {
  if (!isId(req.params.id)) { res.status(404).json({ success: false, message: 'Rental not found' }); return null; }
  const item = await Rental.findById(req.params.id);
  if (!item) { res.status(404).json({ success: false, message: 'Rental not found' }); return null; }
  if (!item.landlord.equals(req.user._id) && req.user.role !== 'admin') {
    res.status(403).json({ success: false, message: 'Forbidden' });
    return null;
  }
  return item;
}

router.patch('/:id', requireAuth, imageUpload.array('images', 6), asyncHandler(async (req, res) => {
  const item = await loadOwned(req, res);
  if (!item) return;
  const update = toRentalFields(req.body, { partial: true });
  if (req.body.status && OWNER_STATUSES.includes(req.body.status)) update.status = req.body.status;
  if (req.files && req.files.length) update.images = req.files.map(publicUrl);
  const saved = await Rental.findByIdAndUpdate(item._id, { $set: update }, { new: true, runValidators: true });
  const o = shape(saved);
  res.json({ success: true, item: o, rental: o });
}));

router.delete('/:id', requireAuth, asyncHandler(async (req, res) => {
  const item = await loadOwned(req, res);
  if (!item) return;
  await item.deleteOne();
  res.json({ success: true, message: 'Rental removed' });
}));

/* ---------------- Apply / favorite ---------------- */
router.post('/:id/apply', optionalAuth, rentalApplicationRules, handleValidation, asyncHandler(async (req, res) => {
  if (!isId(req.params.id)) return res.status(404).json({ success: false, message: 'Rental not found' });
  const rental = await Rental.findById(req.params.id);
  if (!rental || rental.status !== 'available') {
    return res.status(404).json({ success: false, message: 'Rental not available' });
  }
  const b = req.body;
  const application = await Application.create({
    user: req.user?._id,
    type: 'rental',
    applicantName: b.fullName,
    applicantEmail: b.email,
    applicantPhone: b.phone,
    data: {
      rentalId: rental._id,
      rentalTitle: rental.title,
      idNumber: b.idNumber, employment: b.employment, employer: b.employer,
      income: b.income, moveIn: b.moveIn, occupants: b.occupants, pets: b.pets,
      references: { name: b.refName, phone: b.refPhone },
      message: b.message
    }
  });
  notify(rental.landlord, {
    title: 'New rental application',
    message: `${b.fullName} applied for "${rental.title}"`,
    category: 'application',
    link: '#rentals'
  });
  res.status(201).json({ success: true, message: 'Application submitted', reference: application.reference, application });
}));

router.post('/:id/favorite', requireAuth, asyncHandler(async (req, res) => {
  const id = req.params.id;
  if (!isId(id) || !(await Rental.exists({ _id: id }))) {
    return res.status(404).json({ success: false, message: 'Rental not found' });
  }
  const has = (req.user.favorites || []).includes(id);
  const user = await User.findByIdAndUpdate(
    req.user._id,
    has ? { $pull: { favorites: id } } : { $addToSet: { favorites: id } },
    { new: true }
  );
  await Rental.updateOne({ _id: id }, { $inc: { favorites: has ? -1 : 1 } });
  res.json({ success: true, favorited: !has, favorites: user.favorites });
}));

module.exports = router;

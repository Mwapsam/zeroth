/* ============================================================
   HARDWARE CONTROLLER
   ============================================================ */
const escapeRegex = require('../utils/escapeRegex');
const HardwareItem = require('../models/HardwareItem');
const { asyncHandler, paginate, distanceKm } = require('../utils/helpers');

const HW_FIELDS = ['shop', 'shopName', 'name', 'code', 'category', 'subcategory', 'description', 'price', 'unit', 'stock', 'images', 'coverImage', 'location', 'contact', 'listingType', 'tags'];
const pick = (obj, keys) =>
    keys.reduce((out, k) => (obj && obj[k] !== undefined ? { ...out, [k]: obj[k] } : out), {});

/* ============================================================
   LIST
   ============================================================ */
exports.list = asyncHandler(async (req, res) => {
    const { category, q, city, minPrice, maxPrice, listingType, lat, lng, radius } = req.query;
    const { page, limit, skip } = paginate(req.query);

    const filter = { isActive: true };
    if (category) filter.category = category;
    if (city) filter['location.city'] = city;
    if (listingType) filter.listingType = listingType;

    if (minPrice || maxPrice) {
        filter.price = {};
        if (minPrice) filter.price.$gte = Number(minPrice);
        if (maxPrice) filter.price.$lte = Number(maxPrice);
    }
    if (q) {
        filter.$or = [
            { name: { $regex: escapeRegex(q), $options: 'i' } },
            { description: { $regex: escapeRegex(q), $options: 'i' } }
        ];
    }

    let items = await HardwareItem.find(filter).sort({ createdAt: -1 });

    if (lat && lng && radius) {
        const center = { lat: parseFloat(lat), lng: parseFloat(lng) };
        const r = parseFloat(radius);
        items = items.filter((it) => {
            const g = it.location || {};
            if (!g.lat || !g.lng) return true;
            return distanceKm(center, { lat: g.lat, lng: g.lng }) <= r;
        });
    }

    const total = items.length;
    items = items.slice(skip, skip + limit);

    res.json({
        success: true,
        total,
        page,
        items: items.map((it) => {
            const obj = it.toObject();
            obj.id = String(obj._id);
            return obj;
        })
    });
});

/* ============================================================
   GET ONE
   ============================================================ */
exports.getOne = asyncHandler(async (req, res) => {
    const item = await HardwareItem.findById(req.params.id)
        .populate('vendor', 'fullName email phone')
        .populate('shop', 'name location contact');

    if (!item) {
        return res.status(404).json({ success: false, message: 'Item not found' });
    }

    const obj = item.toObject();
    obj.id = String(obj._id);
    res.json({ success: true, item: obj });
});

/* ============================================================
   CREATE
   ============================================================ */
exports.create = asyncHandler(async (req, res) => {
    if (!req.user) {
        return res.status(401).json({ success: false, message: 'Not authenticated' });
    }

    const item = await HardwareItem.create({
        ...pick(req.body, HW_FIELDS),
        ...(req.user.role === 'admin' && req.body.isFeatured !== undefined && { isFeatured: !!req.body.isFeatured }),
        vendor: req.user._id,
        listingType: req.body?.listingType || 'hardware'
    });

    const obj = item.toObject();
    obj.id = String(obj._id);
    res.status(201).json({ success: true, item: obj });
});

/* ============================================================
   UPDATE
   ============================================================ */
exports.update = asyncHandler(async (req, res) => {
    if (!req.user) {
        return res.status(401).json({ success: false, message: 'Not authenticated' });
    }

    const filter = { _id: req.params.id };
    if (req.user.role !== 'admin') filter.vendor = req.user._id;
    const update = pick(req.body, HW_FIELDS);
    if (req.user.role === 'admin' && req.body.isFeatured !== undefined) update.isFeatured = !!req.body.isFeatured;
    const item = await HardwareItem.findOneAndUpdate(
        filter,
        { $set: update },
        { new: true, runValidators: true }
    );

    if (!item) {
        return res.status(404).json({ success: false, message: 'Not found or not yours' });
    }

    const obj = item.toObject();
    obj.id = String(obj._id);
    res.json({ success: true, item: obj });
});

/* ============================================================
   REMOVE
   ============================================================ */
exports.remove = asyncHandler(async (req, res) => {
    if (!req.user) {
        return res.status(401).json({ success: false, message: 'Not authenticated' });
    }

    const item = await HardwareItem.findOneAndDelete({
        _id: req.params.id,
        vendor: req.user._id
    });

    if (!item) {
        return res.status(404).json({ success: false, message: 'Not found or not yours' });
    }
    res.json({ success: true, message: 'Deleted' });
});

/* ============================================================
   LIST MINE
   ============================================================ */
exports.listMine = asyncHandler(async (req, res) => {
    if (!req.user) {
        return res.status(401).json({ success: false, message: 'Not authenticated' });
    }

    const items = await HardwareItem.find({ vendor: req.user._id })
        .sort({ createdAt: -1 });

    res.json({ success: true, count: items.length, items });
});
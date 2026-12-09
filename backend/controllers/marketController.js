/* ============================================================
   MARKET CONTROLLER
   Shops, products, orders.
   The frontend sends `{ type: 'shop' | 'product' | 'order', ... }`
   so this controller dispatches accordingly.
   ============================================================ */
const Shop = require('../models/Shop');
const HardwareItem = require('../models/HardwareItem');
const Order = require('../models/Order');
const User = require('../models/User');
const walletBridge = require('../utils/walletBridge');
const notify = require('../utils/notify');
const escapeRegex = require('../utils/escapeRegex');
const fs = require('fs');
const path = require('path');
const { UPLOAD_DIR, KYC_DOCS, publicUrl } = require('../middleware/upload');

const SHOP_FIELDS = ['name', 'category', 'description', 'image', 'location', 'contact'];
const SHOP_CATEGORIES = ['grocery', 'agriculture', 'electronics', 'fashion', 'hardware', 'pharmacy', 'services', 'other'];
/* "Plot 12, Cairo Rd, Lusaka" -> "Lusaka" */
const cityFrom = (address) => {
    const parts = String(address || '').split(',').map((x) => x.trim()).filter(Boolean);
    return parts.length ? parts[parts.length - 1].slice(0, 80) : 'Unspecified';
};
const pick = (obj, keys) =>
    keys.reduce((out, k) => (obj[k] !== undefined ? { ...out, [k]: obj[k] } : out), {});
const { asyncHandler, paginate, distanceKm } = require('../utils/helpers');

/* ============================================================
   LIST SHOPS
   ============================================================ */
exports.listShops = asyncHandler(async (req, res) => {
    const { category, q, city, lat, lng, radius } = req.query;
    const { page, limit, skip } = paginate(req.query);

    const filter = { isActive: true };
    if (category) filter.category = category;
    if (city) filter['location.city'] = city;
    if (q) {
        filter.$or = [
            { name: { $regex: escapeRegex(q), $options: 'i' } },
            { description: { $regex: escapeRegex(q), $options: 'i' } }
        ];
    }

    let shops = await Shop.find(filter).sort({ createdAt: -1 });

    if (lat && lng && radius && shops.length) {
        const c = { lat: parseFloat(lat), lng: parseFloat(lng) };
        const r = parseFloat(radius);
        shops = shops.filter((s) =>
            s.location?.lat && s.location?.lng
                ? distanceKm(c, { lat: s.location.lat, lng: s.location.lng }) <= r
                : true
        );
    }

    const total = shops.length;
    shops = shops.slice(skip, skip + limit);

    res.json({
        success: true,
        total,
        page,
        shops: shops.map((s) => {
            const obj = s.toObject();
            obj.id = String(obj._id);
            return obj;
        })
    });
});

/* ============================================================
   GET SHOP
   ============================================================ */
exports.getShop = asyncHandler(async (req, res) => {
    const shop = await Shop.findById(req.params.id).populate('vendor', 'fullName email phone');
    if (!shop) {
        return res.status(404).json({ success: false, message: 'Shop not found' });
    }

    const products = await HardwareItem.find({ shop: shop._id, isActive: true });

    const sObj = shop.toObject();
    sObj.id = String(sObj._id);

    res.json({
        success: true,
        shop: sObj,
        products: products.map((p) => {
            const obj = p.toObject();
            obj.id = String(obj._id);
            return obj;
        })
    });
});

/* ============================================================
   CREATE SHOP
   ============================================================ */
exports.createShop = asyncHandler(async (req, res) => {
    if (!req.user) {
        return res.status(401).json({ success: false, message: 'Not authenticated' });
    }

    const body = req.body || {};
    const payload = {
        ...pick(body, SHOP_FIELDS),
        vendor: req.user._id,
        isActive: true
    };

    /* Frontend sends `{ category, address, city, lat, lng, description }` */
    if (!payload.location || typeof payload.location !== 'object') {
        payload.location = {
            address: String(body.address || '').trim(),
            city: String(body.city || '').trim() || cityFrom(body.address),
            lat: Number(body.lat),
            lng: Number(body.lng)
        };
    }
    const loc = payload.location;
    if (!loc.address || !Number.isFinite(Number(loc.lat)) || !Number.isFinite(Number(loc.lng))) {
        return res.status(400).json({ success: false, message: 'Shop address, latitude and longitude are required' });
    }
    if (!loc.city) loc.city = cityFrom(loc.address);
    if (!SHOP_CATEGORIES.includes(payload.category)) payload.category = 'other';

    const shop = await Shop.create(payload);

    const obj = shop.toObject();
    obj.id = String(obj._id);
    res.status(201).json({ success: true, shop: obj });
});

/* ============================================================
   UPDATE SHOP
   ============================================================ */
exports.updateShop = asyncHandler(async (req, res) => {
    if (!req.user) {
        return res.status(401).json({ success: false, message: 'Not authenticated' });
    }

    const filter = { _id: req.params.id };
    if (req.user.role !== 'admin') filter.vendor = req.user._id;
    const shop = await Shop.findOneAndUpdate(
        filter,
        { $set: pick(req.body || {}, SHOP_FIELDS) },
        { new: true, runValidators: true }
    );

    if (!shop) {
        return res.status(404).json({ success: false, message: 'Not found or not yours' });
    }
    res.json({ success: true, shop });
});

/* ============================================================
   DELETE SHOP
   ============================================================ */
exports.deleteShop = asyncHandler(async (req, res) => {
    if (!req.user) {
        return res.status(401).json({ success: false, message: 'Not authenticated' });
    }

    const filter = { _id: req.params.id };
    if (req.user.role !== 'admin') filter.vendor = req.user._id;
    const shop = await Shop.findOneAndDelete(filter);

    if (!shop) {
        return res.status(404).json({ success: false, message: 'Not found or not yours' });
    }
    await HardwareItem.updateMany({ shop: shop._id }, { isActive: false });
    res.json({ success: true, message: 'Deleted' });
});

/* ============================================================
   MY SHOPS
   ============================================================ */
exports.myShops = asyncHandler(async (req, res) => {
    if (!req.user) {
        return res.status(401).json({ success: false, message: 'Not authenticated' });
    }

    const shops = await Shop.find({ vendor: req.user._id });
    res.json({
        success: true,
        shops: shops.map((s) => {
            const obj = s.toObject();
            obj.id = String(obj._id);
            return obj;
        })
    });
});

/* ============================================================
   VENDOR REGISTER
   ============================================================ */
exports.vendorRegister = asyncHandler(async (req, res) => {
    // Signed-in users request vendor status; an admin approves it.
    if (!req.user) {
        return res.status(401).json({ success: false, message: 'Sign in first, then apply to become a vendor' });
    }
    if (req.user.role === 'vendor' || req.user.role === 'admin') {
        return res.json({ success: true, message: 'Already a vendor', user: req.user.toPublic() });
    }
    const body = req.body || {};
    const files = req.files || {};
    const discard = () => Object.values(files).flat().forEach((f) => fs.promises.unlink(f.path).catch(() => {}));
    const str = (v, max) => String(v == null ? '' : v).trim().slice(0, max);

    const businessName = str(body.businessName || body.name, 160);
    if (!businessName) {
        discard();
        return res.status(400).json({ success: false, message: 'businessName is required' });
    }
    if (req.user.vendorRequest && req.user.vendorRequest.status === 'pending') {
        discard();
        return res.status(409).json({ success: false, message: 'Your vendor application is already under review' });
    }
    const missing = ['passport', 'nrc', 'selfie'].filter((k) => !(files[k] && files[k][0]));
    if (missing.length) {
        discard();
        return res.status(400).json({ success: false, message: `Required documents missing: ${missing.join(', ')}` });
    }
    const documents = {};
    KYC_DOCS.forEach((k) => { if (files[k] && files[k][0]) documents[k] = path.basename(files[k][0].path); });
    const num = (v) => (v === undefined || v === '' || !Number.isFinite(Number(v)) ? undefined : Number(v));

    req.user.vendorRequest = {
        status: 'pending',
        businessName,
        category: str(body.category, 40),
        address: str(body.address || body.businessAddress, 300),
        phone: str(body.phone || body.businessPhone, 40),
        email: str(body.email || body.businessEmail, 150),
        lat: num(body.lat),
        lng: num(body.lng),
        description: str(body.description, 800),
        nextOfKin: {
            name: str(body.kinName, 120), phone: str(body.kinPhone, 40),
            address: str(body.kinAddress, 300), relationship: str(body.kinRelationship, 40)
        },
        payout: { method: str(body.payoutMethod, 40), number: str(body.payoutNumber, 60) },
        commission: num(body.commission),
        documents,
        requestedAt: new Date()
    };
    await req.user.save();
    res.status(202).json({
        success: true,
        message: 'Vendor application submitted for review',
        vendorRequest: { status: 'pending', businessName, requestedAt: req.user.vendorRequest.requestedAt }
    });
});

/* Admin: approve / reject a vendor application */
exports.reviewVendor = asyncHandler(async (req, res) => {
    const approve = req.params.action === 'approve';
    const user = await User.findOne({ _id: req.params.userId, 'vendorRequest.status': 'pending' });
    if (!user) return res.status(404).json({ success: false, message: 'No pending vendor application' });
    user.vendorRequest.status = approve ? 'approved' : 'rejected';
    user.vendorRequest.reviewedAt = new Date();
    if (approve && user.role === 'user') user.role = 'vendor';
    await user.save();
    // An approved vendor gets their first shop from the application, when it has a location.
    const vr = user.vendorRequest;
    if (approve && vr.address && Number.isFinite(vr.lat) && Number.isFinite(vr.lng)
        && !(await Shop.exists({ vendor: user._id }))) {
        await Shop.create({
            vendor: user._id,
            name: vr.businessName,
            category: SHOP_CATEGORIES.includes(vr.category) ? vr.category : 'other',
            description: vr.description,
            location: { address: vr.address, city: cityFrom(vr.address), lat: vr.lat, lng: vr.lng },
            contact: { phone: vr.phone, email: vr.email }
        }).catch(() => null);
    }
    await notify(user._id, {
        title: 'Vendor application',
        message: `Your vendor application was ${user.vendorRequest.status}.`,
        category: 'order'
    });
    res.json({ success: true, user: user.toPublic() });
});

exports.listVendorRequests = asyncHandler(async (req, res) => {
    const users = await User.find({ 'vendorRequest.status': 'pending' }).select('fullName phone email vendorRequest');
    res.json({ success: true, items: users });
});

/* ============================================================
   CREATE ORDER
   - prices of catalogue items come from the DB, never the client
   - stock is reserved with a guarded $inc and released on failure
   - paymentMethod 'wallet' debits the wallet atomically
   ============================================================ */
const round2 = (n) => Math.round(Number(n) * 100) / 100;

exports.createOrder = asyncHandler(async (req, res) => {
    const body = req.body || {};
    const rawItems = Array.isArray(body.items) ? body.items.slice(0, 100) : [];
    const paymentMethod = body.paymentMethod || 'cash';
    const type = ['market', 'hardware', 'agriculture'].includes(body.type) ? body.type : 'market';

    if (!rawItems.length) {
        return res.status(400).json({ success: false, message: 'Order must contain at least one item' });
    }
    if (paymentMethod === 'wallet' && !req.user) {
        return res.status(401).json({ success: false, message: 'Sign in to pay from your wallet' });
    }

    // Resolve catalogue items.
    const ids = rawItems.map((it) => it && it.item).filter(Boolean).map(String);
    const catalogue = ids.length ? await HardwareItem.find({ _id: { $in: ids }, isActive: true }) : [];
    const byId = new Map(catalogue.map((d) => [String(d._id), d]));

    const items = [];
    for (const it of rawItems) {
        const quantity = Math.max(1, Math.floor(Number(it && it.quantity) || 1));
        if (it && it.item) {
            const doc = byId.get(String(it.item));
            if (!doc) return res.status(400).json({ success: false, message: 'Item not available' });
            items.push({ item: doc._id, name: doc.name, price: doc.price, quantity });
        } else {
            // Free-form line (e.g. produce from a listing). Not allowed for wallet payment
            // because its price cannot be verified.
            if (paymentMethod === 'wallet') {
                return res.status(400).json({ success: false, message: 'Wallet payment requires catalogue items' });
            }
            const price = Number(it && it.price);
            if (!(price >= 0)) return res.status(400).json({ success: false, message: 'Invalid item price' });
            items.push({ name: String((it && it.name) || 'Item').slice(0, 160), price: round2(price), quantity });
        }
    }

    const subtotal = round2(items.reduce((sum, it) => sum + it.price * it.quantity, 0));
    const deliveryFee = Math.max(0, round2(body.deliveryFee || 0));
    const tax = 0;
    const total = round2(subtotal + tax + deliveryFee);

    // Reserve stock.
    const reserved = [];
    const release = () =>
        Promise.all(reserved.map((r) => HardwareItem.updateOne({ _id: r.id }, { $inc: { stock: r.qty } })));
    for (const it of items.filter((x) => x.item)) {
        const ok = await HardwareItem.updateOne(
            { _id: it.item, stock: { $gte: it.quantity } },
            { $inc: { stock: -it.quantity } }
        );
        if (!ok.modifiedCount) {
            await release();
            return res.status(409).json({ success: false, message: `Not enough stock for ${it.name}` });
        }
        reserved.push({ id: it.item, qty: it.quantity });
    }

    let order;
    try {
        order = await Order.create({
            user: req.user?._id,
            items, subtotal, tax, deliveryFee, total, type,
            paymentMethod,
            delivery: body.delivery,
            customer: body.customer
        });
    } catch (err) {
        await release();
        throw err;
    }

    if (paymentMethod === 'wallet') {
        try {
            await walletBridge.debit(req.user, total, {
                description: `Order ${order._id}`,
                metadata: { order: order._id }
            });
            order.status = 'confirmed';
            await order.save();
        } catch (err) {
            await release();
            order.status = 'cancelled';
            await order.save();
            return res.status(err.status || 400).json({ success: false, message: err.message });
        }
    }

    if (req.user) {
        await notify(req.user._id, { title: 'Order placed', message: `Order total ${total}.`, category: 'order' });
    }
    const obj = order.toObject();
    obj.id = String(obj._id);
    res.status(201).json({ success: true, order: obj });
});

/* ============================================================
   LIST MY ORDERS
   ============================================================ */
exports.listMyOrders = asyncHandler(async (req, res) => {
    if (!req.user) {
        return res.status(401).json({ success: false, message: 'Not authenticated' });
    }

    const { page, limit, skip } = paginate(req.query);
    const filter = { user: req.user._id };
    if (req.query.type) filter.type = req.query.type;
    if (req.query.status) filter.status = req.query.status;

    const [orders, total] = await Promise.all([
        Order.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }),
        Order.countDocuments(filter)
    ]);

    res.json({
        success: true,
        total,
        page,
        orders: orders.map((o) => {
            const obj = o.toObject();
            obj.id = String(obj._id);
            return obj;
        })
    });
});

/* ============================================================
   GET ORDER
   ============================================================ */
exports.getOrder = asyncHandler(async (req, res) => {
    const o = await Order.findById(req.params.id);
    if (!o) {
        return res.status(404).json({ success: false, message: 'Order not found' });
    }

    const isAdmin = req.user?.role === 'admin';
    const isOwner = String(o.user) === String(req.user?._id);
    if (!isAdmin && !isOwner) {
        return res.status(403).json({ success: false, message: 'Forbidden' });
    }

    const obj = o.toObject();
    obj.id = String(obj._id);
    res.json({ success: true, order: obj });
});

/* ============================================================
   UPDATE ORDER STATUS (admin)
   ============================================================ */
exports.updateOrderStatus = asyncHandler(async (req, res) => {
    const { status } = req.body || {};
    if (!status) {
        return res.status(400).json({ success: false, message: 'status is required' });
    }

    const allowed = ['pending', 'confirmed', 'processing', 'dispatched', 'delivered', 'cancelled'];
    if (!allowed.includes(status)) {
        return res.status(400).json({ success: false, message: 'Invalid status' });
    }

    const existing = await Order.findById(req.params.id);
    if (!existing) {
        return res.status(404).json({ success: false, message: 'Order not found' });
    }
    if (req.user.role !== 'admin') {
        // Vendors may only update orders that contain one of their items.
        const itemIds = existing.items.map((i) => i.item).filter(Boolean);
        const owns = itemIds.length
            ? await HardwareItem.exists({ _id: { $in: itemIds }, vendor: req.user._id })
            : null;
        if (!owns) return res.status(403).json({ success: false, message: 'Forbidden' });
    }
    if (status === 'cancelled' && existing.status !== 'cancelled' && existing.status !== 'delivered') {
        // Return reserved stock.
        await Promise.all(existing.items.filter((i) => i.item).map((i) =>
            HardwareItem.updateOne({ _id: i.item }, { $inc: { stock: i.quantity } })));
        if (existing.paymentMethod === 'wallet' && existing.user && existing.status !== 'pending') {
            await walletBridge.credit(existing.user, existing.total, {
                type: 'refund', allowFrozen: true, description: `Refund for cancelled order ${existing._id}`
            });
        }
    }
    existing.status = status;
    const o = await existing.save();

    const obj = o.toObject();
    obj.id = String(obj._id);
    res.json({ success: true, order: obj });
});

/* ============================================================
   GENERIC DISPATCHER — POST /api/market with { type, ... }
   ============================================================ */
exports.create = asyncHandler(async (req, res) => {
    const type = (req.body || {}).type;

    switch (type) {
        case 'shop':
            if (!req.user || !['vendor', 'admin'].includes(req.user.role)) {
                return res.status(403).json({ success: false, message: 'Vendor account required' });
            }
            return exports.createShop(req, res);
        case 'product': return createProductHandler(req, res);
        case 'order':   return exports.createOrder(req, res);
        default:
            return res.status(400).json({
                success: false,
                message: "type must be 'shop', 'product', or 'order'"
            });
    }
});

/* Product creation handler — used by the dispatcher */
async function createProductHandler(req, res) {
    if (!req.user) {
        return res.status(401).json({ success: false, message: 'Not authenticated' });
    }

    const body = req.body || {};
    const shopId = body.shopId || body.shop;
    if (shopId) {
        const shopFilter = { _id: shopId };
        if (req.user.role !== 'admin') shopFilter.vendor = req.user._id;
        const owned = await Shop.exists(shopFilter).catch(() => null);
        if (!owned) {
            return res.status(403).json({ success: false, message: 'You can only add products to your own shop' });
        }
    }
    const product = await HardwareItem.create({
        vendor: req.user._id,
        shop: shopId,
        listingType: 'market',
        name: body.name,
        description: body.description || '',
        category: String(body.category || '').trim() || 'general',
        price: Number(body.price) || 0,
        stock: Math.max(0, parseInt(body.stock ?? body.quantity, 10) || 0),
        unit: String(body.unit || '').trim() || 'pc',
        images: safeImageUrl(body.imageUrl) ? [safeImageUrl(body.imageUrl)] : [],
        isActive: true
    });

    const obj = product.toObject();
    obj.id = String(obj._id);
    return res.status(201).json({ success: true, product: obj, item: obj });
}

/* ============================================================
   LIST dispatcher — GET /api/market?type=...
   ============================================================ */
exports.list = asyncHandler(async (req, res) => {
    const type = req.query.type;
    switch (type) {
        case 'shop':    return exports.listShops(req, res);
        case 'product': return listProductsHandler(req, res);
        case 'order':   return exports.listMyOrders(req, res);
        default:
            return res.status(400).json({
                success: false,
                message: "type must be 'shop', 'product', or 'order'"
            });
    }
});

async function listProductsHandler(req, res) {
    const { q, category, shopId } = req.query;
    const { page, limit, skip } = paginate(req.query);

    const filter = { isActive: true, listingType: 'market' };
    if (category) filter.category = category;
    if (shopId) filter.shop = shopId;
    if (q) {
        filter.$or = [
            { name: { $regex: escapeRegex(q), $options: 'i' } },
            { description: { $regex: escapeRegex(q), $options: 'i' } }
        ];
    }

    const [products, total] = await Promise.all([
        HardwareItem.find(filter).skip(skip).limit(limit).sort({ createdAt: -1 }),
        HardwareItem.countDocuments(filter)
    ]);

    return res.json({
        success: true,
        total,
        page,
        products: products.map((p) => {
            const obj = p.toObject();
            obj.id = String(obj._id);
            return obj;
        })
    });
}

/* ============================================================
   PRODUCTS — PATCH / DELETE /api/market/products/:id
   Only the vendor who listed the product (or an admin).
   ============================================================ */
const PRODUCT_FIELDS = ['name', 'description', 'category', 'unit'];
const MAX_PRODUCT_IMAGES = 5;
exports.MAX_PRODUCT_IMAGES = MAX_PRODUCT_IMAGES;

/** Only https links or files we stored ourselves can be used as product images. */
function safeImageUrl(v) {
    const link = String(v || '').trim();
    return /^https:\/\/\S{1,290}$/.test(link) || /^\/uploads\/images\/[\w.-]+$/.test(link) ? link : null;
}

/** POST /market/products/:id/images (multipart field "images"): owner or admin. */
exports.addProductImages = asyncHandler(async (req, res) => {
    const files = req.files || [];
    const cleanup = () => files.forEach((f) => fs.promises.unlink(f.path).catch(() => {}));
    if (!files.length) return res.status(400).json({ success: false, message: 'Attach at least one image' });
    if (!/^[a-f0-9]{24}$/i.test(req.params.id)) { cleanup(); return res.status(404).json({ success: false, message: 'Not found or not yours' }); }
    const urls = files.map(publicUrl);
    // Guarded push: the list never grows past MAX_PRODUCT_IMAGES.
    const product = await HardwareItem.findOneAndUpdate(
        { ...productFilter(req), [`images.${MAX_PRODUCT_IMAGES - urls.length}`]: { $exists: false } },
        { $push: { images: { $each: urls } } },
        { new: true }
    );
    if (!product) {
        cleanup();
        const exists = await HardwareItem.exists(productFilter(req));
        return exists
            ? res.status(409).json({ success: false, message: `A product can have at most ${MAX_PRODUCT_IMAGES} images` })
            : res.status(404).json({ success: false, message: 'Not found or not yours' });
    }
    const obj = product.toObject();
    obj.id = String(obj._id);
    res.status(201).json({ success: true, product: obj, images: urls });
});

function productFilter(req) {
    const filter = { _id: req.params.id, listingType: 'market' };
    if (req.user.role !== 'admin') filter.vendor = req.user._id;
    return filter;
}

exports.updateProduct = asyncHandler(async (req, res) => {
    const body = req.body || {};
    const set = pick(body, PRODUCT_FIELDS);
    if (body.price !== undefined) {
        const price = Number(body.price);
        if (!Number.isFinite(price) || price < 0) {
            return res.status(422).json({ success: false, message: 'price must be a number >= 0' });
        }
        set.price = price;
    }
    if (body.stock !== undefined) {
        const stock = parseInt(body.stock, 10);
        if (!Number.isInteger(stock) || stock < 0) {
            return res.status(422).json({ success: false, message: 'stock must be a whole number >= 0' });
        }
        set.stock = stock;
    }
    const product = await HardwareItem.findOneAndUpdate(
        productFilter(req), { $set: set }, { new: true, runValidators: true }
    );
    if (!product) {
        return res.status(404).json({ success: false, message: 'Not found or not yours' });
    }
    const obj = product.toObject();
    obj.id = String(obj._id);
    res.json({ success: true, product: obj });
});

exports.deleteProduct = asyncHandler(async (req, res) => {
    // Soft delete: past orders keep referencing the item.
    const product = await HardwareItem.findOneAndUpdate(
        productFilter(req), { $set: { isActive: false } }, { new: true }
    );
    if (!product) {
        return res.status(404).json({ success: false, message: 'Not found or not yours' });
    }
    res.json({ success: true, message: 'Deleted' });
});

/* Admin: read one identity document of a vendor application. */
exports.vendorDocument = asyncHandler(async (req, res) => {
    if (!KYC_DOCS.includes(req.params.doc)) {
        return res.status(404).json({ success: false, message: 'Unknown document' });
    }
    const user = await User.findById(req.params.userId).select('vendorRequest').catch(() => null);
    const name = user && user.vendorRequest && user.vendorRequest.documents
        && user.vendorRequest.documents[req.params.doc];
    if (!name) return res.status(404).json({ success: false, message: 'Document not found' });
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, no-store');
    res.sendFile(path.join(UPLOAD_DIR, 'kyc', path.basename(name)));
});

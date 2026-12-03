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

const SHOP_FIELDS = ['name', 'category', 'description', 'image', 'location', 'contact'];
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

    /* Frontend sends `{ category, address, lat, lng, description }` */
    if (!payload.location && (body.address || body.lat || body.lng)) {
        payload.location = {
            address: body.address || '',
            lat: body.lat != null ? Number(body.lat) : null,
            lng: body.lng != null ? Number(body.lng) : null
        };
    }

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

    const shop = await Shop.findOneAndDelete({
        _id: req.params.id,
        vendor: req.user._id
    });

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
    const businessName = String((req.body && (req.body.businessName || req.body.name)) || '').trim().slice(0, 160);
    if (!businessName) {
        return res.status(400).json({ success: false, message: 'businessName is required' });
    }
    req.user.vendorRequest = { status: 'pending', businessName, requestedAt: new Date() };
    await req.user.save();
    res.status(202).json({ success: true, message: 'Vendor application submitted for review', vendorRequest: req.user.vendorRequest });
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
    const product = await HardwareItem.create({
        vendor: req.user._id,
        shop: body.shopId || body.shop,
        listingType: 'market',
        name: body.name,
        description: body.description || '',
        category: body.category || '',
        price: Number(body.price) || 0,
        stock: Number(body.stock || body.quantity) || 0,
        unit: body.unit || '',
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
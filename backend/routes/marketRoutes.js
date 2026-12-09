/* ============================================================
   MARKET ROUTES
   ------------------------------------------------------------
   The frontend sends `{ type: 'shop' | 'product' | 'order' }`.
   `/api/market` (no subpath) is handled by the controller's
   `list` / `create` dispatchers.
   ============================================================ */
const router = require('express').Router();
const ctrl = require('../controllers/marketController');
const { MAX_PRODUCT_IMAGES } = ctrl;
const { requireAuth, optionalAuth, requireRole } = require('../middleware/auth');
const { kycUpload, KYC_DOCS, imageUpload } = require('../middleware/upload');

/* Dispatcher (GET/POST /api/market?type=...) */
router.get('/',  ctrl.list);
router.post('/', optionalAuth, ctrl.create);

/* ---- Shops ---- */
/* mine BEFORE :id */
router.get('/shops/mine',    requireAuth, ctrl.myShops);
router.get('/shops',         ctrl.listShops);
router.get('/shops/:id',     ctrl.getShop);

router.post('/shops',
    requireAuth, requireRole('vendor', 'admin'),
    ctrl.createShop);

router.patch('/shops/:id',
    requireAuth, requireRole('vendor', 'admin'),
    ctrl.updateShop);

router.delete('/shops/:id',
    requireAuth, requireRole('vendor', 'admin'),
    ctrl.deleteShop);

/* ---- Products (owner or admin) ---- */
router.patch('/products/:id',  requireAuth, ctrl.updateProduct);
router.delete('/products/:id', requireAuth, ctrl.deleteProduct);
router.post('/products/:id/images', requireAuth, imageUpload.array('images', MAX_PRODUCT_IMAGES), ctrl.addProductImages);

/* Vendor registration */
router.post('/vendor/register', requireAuth,
    kycUpload.fields(KYC_DOCS.map((name) => ({ name, maxCount: 1 }))),
    ctrl.vendorRegister);
router.get('/vendor/:userId/documents/:doc', requireAuth, requireRole('admin'), ctrl.vendorDocument);
router.get('/vendor/requests', requireAuth, requireRole('admin'), ctrl.listVendorRequests);
router.post('/vendor/:userId/:action(approve|reject)', requireAuth, requireRole('admin'), ctrl.reviewVendor);

/* ---- Orders ---- */
router.post('/orders',       optionalAuth, ctrl.createOrder);
router.get('/orders/mine',   requireAuth,  ctrl.listMyOrders);
router.get('/orders/:id',    requireAuth,  ctrl.getOrder);
router.patch('/orders/:id/status',
    requireAuth, requireRole('admin', 'vendor'),
    ctrl.updateOrderStatus);

module.exports = router;
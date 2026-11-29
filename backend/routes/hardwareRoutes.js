/* ============================================================
   HARDWARE ROUTES
   ============================================================ */
const router = require('express').Router();
const ctrl = require('../controllers/hardwareController');
const { requireAuth, requireRole } = require('../middleware/auth');

/* Public list + read */
router.get('/',      ctrl.list);
/* Vendor/admin-only management ('/mine' must precede '/:id') */
router.get('/mine',
    requireAuth,
    ctrl.listMine);
router.get('/:id',   ctrl.getOne);

router.post('/',
    requireAuth, requireRole('vendor', 'admin'),
    ctrl.create);

router.patch('/:id',
    requireAuth, requireRole('vendor', 'admin'),
    ctrl.update);

router.delete('/:id',
    requireAuth, requireRole('vendor', 'admin'),
    ctrl.remove);

module.exports = router;
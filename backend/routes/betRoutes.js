/* ============================================================
   BET ROUTES
   ============================================================ */
const router = require('express').Router();
const ctrl = require('../controllers/betController');
const { requireAuth, requireRole } = require('../middleware/auth');

/* Public catalog */
router.get('/events', ctrl.listEvents);
router.get('/games',  ctrl.listGames);

/* Everything below requires auth */
router.use(requireAuth);

router.post('/company',           ctrl.placeCompanyBet);
router.post('/pvp',               ctrl.placePvpBet);
router.post('/pvp/:id/cancel',    ctrl.cancelMatch);
router.post('/games/:id/cancel',  ctrl.cancelMatch);
router.get('/mine',               ctrl.myBets);
router.get('/history',            ctrl.betHistory);
router.post('/games/challenge',   ctrl.createGameChallenge);

/* Admin: events and settlement */
const admin = requireRole('admin');
router.post('/events',              admin, ctrl.createEvent);
router.patch('/events/:id/status',  admin, ctrl.updateEventStatus);
router.post('/events/:id/settle',   admin, ctrl.settleEvent);
router.post('/events/:id/cancel',   admin, ctrl.cancelEvent);
router.post('/games/:id/settle',    admin, ctrl.settleGame);
router.get('/admin/open-games',     admin, ctrl.listOpenGames);

module.exports = router;

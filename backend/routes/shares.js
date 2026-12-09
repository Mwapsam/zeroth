const express = require('express');
const { body, param } = require('express-validator');
const router = express.Router();

const ShareApplication = require('../models/ShareApplication');
const ShareHolding = require('../models/ShareHolding');
const walletBridge = require('../utils/walletBridge');
const notify = require('../utils/notify');
const { requireAuth, requireRole } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');
const { handleValidation } = require('../middleware/validate');
const { SHARE_COMPANIES, TX_TYPES } = require('../config/constants');

function priceFor(company) {
  return SHARE_COMPANIES[company];
}

router.get('/companies', (req, res) => {
  const items = Object.entries(SHARE_COMPANIES).map(([name, price]) => ({ name, price }));
  res.json({ success: true, items });
});

router.post(
  '/apply',
  requireAuth,
  [
    body('fullName').notEmpty().isLength({ max: 120 }),
    body('nrc').notEmpty().isLength({ max: 40 }),
    body('country').notEmpty(),
    body('phone').notEmpty(),
    body('email').isEmail(),
    body('company').custom((v) => !!priceFor(v)).withMessage('Unknown company'),
    body('quantity').isInt({ min: 1 }),
    body('paymentMethod').notEmpty()
  ],
  handleValidation,
  asyncHandler(async (req, res) => {
    const b = req.body;
    const price = priceFor(b.company);
    const total = Math.round(price * Number(b.quantity) * 100) / 100;

    const app = await ShareApplication.create({
      user: req.user._id,
      fullName: b.fullName,
      gender: b.gender || '',
      dob: b.dob || undefined,
      nrc: b.nrc,
      country: b.country,
      phone: b.phone,
      email: b.email,
      residence: b.residence,
      company: b.company,
      quantity: Number(b.quantity),
      pricePerShare: price,
      totalAmount: total,
      paymentMethod: b.paymentMethod,
      status: 'pending'
    });

    res.status(201).json({ success: true, message: 'Application submitted', application: app });
  })
);

router.get('/my-applications', requireAuth, asyncHandler(async (req, res) => {
  const items = await ShareApplication.find({ user: req.user._id }).sort({ createdAt: -1 });
  res.json({ success: true, items });
}));

router.get('/my-holdings', requireAuth, asyncHandler(async (req, res) => {
  const items = await ShareHolding.find({ user: req.user._id }).sort({ company: 1 });
  res.json({ success: true, items });
}));

// Admin: list applications (default: those still waiting on a decision).
router.get('/applications', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  const status = req.query.status ? [String(req.query.status)] : ['pending', 'approved', 'paid'];
  const items = await ShareApplication.find({ status: { $in: status } })
    .populate('user', 'fullName phone email').sort({ createdAt: 1 }).limit(200);
  res.json({ success: true, items });
}));

// Admin: review application.
// Allowed transitions; 'completed' charges the wallet and issues shares exactly once.
const SHARE_TRANSITIONS = {
  pending: ['approved', 'rejected', 'paid', 'completed'],
  approved: ['rejected', 'paid', 'completed'],
  paid: ['completed', 'rejected'],
  rejected: [],
  completed: []
};

router.patch(
  '/applications/:id',
  requireAuth,
  requireRole('admin'),
  [
    param('id').isMongoId(),
    body('status').isIn(['pending', 'approved', 'rejected', 'paid', 'completed']),
    body('adminNote').optional().isString().isLength({ max: 500 })
  ],
  handleValidation,
  asyncHandler(async (req, res) => {
    const next = req.body.status;
    const current = await ShareApplication.findById(req.params.id);
    if (!current) return res.status(404).json({ success: false, message: 'Application not found' });
    if (!(SHARE_TRANSITIONS[current.status] || []).includes(next)) {
      return res.status(409).json({ success: false, message: `Cannot move from ${current.status} to ${next}` });
    }

    // Conditional flip on the status we just read: concurrent reviews cannot both win.
    const review = {
      status: next,
      adminNote: req.body.adminNote || current.adminNote,
      reviewedBy: req.user._id,
      reviewedAt: new Date()
    };
    const app = await ShareApplication.findOneAndUpdate(
      { _id: current._id, status: current.status },
      { $set: review },
      { new: true }
    );
    if (!app) return res.status(409).json({ success: false, message: 'Application was changed by someone else' });

    if (next === 'completed') {
      if (!app.user) {
        await ShareApplication.updateOne({ _id: app._id }, { $set: { status: current.status } });
        return res.status(400).json({ success: false, message: 'Application has no linked user account' });
      }
      try {
        await walletBridge.debit(app.user, app.totalAmount, {
          type: TX_TYPES.SHARE_PURCHASE,
          description: `Purchase ${app.quantity} shares of ${app.company}`,
          metadata: { shareApplication: app._id }
        });
      } catch (err) {
        await ShareApplication.updateOne({ _id: app._id }, { $set: { status: current.status } });
        return res.status(err.status || 400).json({ success: false, message: err.message });
      }

      // Weighted average price via a pipeline update so it is atomic.
      await ShareHolding.updateOne(
        { user: app.user, company: app.company },
        [
          {
            $set: {
              averagePrice: {
                $divide: [
                  {
                    $add: [
                      { $multiply: [{ $ifNull: ['$averagePrice', 0] }, { $ifNull: ['$shares', 0] }] },
                      app.pricePerShare * app.quantity
                    ]
                  },
                  { $add: [{ $ifNull: ['$shares', 0] }, app.quantity] }
                ]
              },
              shares: { $add: [{ $ifNull: ['$shares', 0] }, app.quantity] },
              lastUpdated: '$$NOW'
            }
          }
        ],
        { upsert: true }
      );
    }

    await notify(app.user, {
      title: 'Share application update',
      message: `Your application for ${app.quantity} ${app.company} shares is now ${app.status}.`,
      category: 'application'
    });
    res.json({ success: true, application: app });
  })
);

module.exports = router;
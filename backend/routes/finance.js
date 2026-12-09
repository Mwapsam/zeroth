const express = require('express');
const { body, param } = require('express-validator');
const router = express.Router();

const LoanApplication = require('../models/LoanApplication');
const { requireAuth, requireRole } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');
const { handleValidation } = require('../middleware/validate');
const walletBridge = require('../utils/walletBridge');
const notify = require('../utils/notify');
const { TX_TYPES } = require('../config/constants');

const LOAN_INTEREST_RATE = Number(process.env.LOAN_INTEREST_RATE || 24); // % per year
const LOAN_TRANSITIONS = {
  pending: ['approved', 'rejected'],
  approved: ['disbursed', 'rejected'],
  disbursed: ['repaid', 'defaulted'],
  rejected: [],
  repaid: [],
  defaulted: ['repaid']
};

function monthlyPayment(principal, annualRatePct, months) {
  const r = annualRatePct / 100 / 12;
  if (r === 0) return principal / months;
  return (principal * r) / (1 - Math.pow(1 + r, -months));
}

router.post('/loan-calculator', (req, res) => {
  const amount = Number(req.body.amount || 0);
  const termMonths = Number(req.body.termMonths || 0);
  const rate = req.body.interestRate != null ? Number(req.body.interestRate) : LOAN_INTEREST_RATE;
  if (!(amount > 0 && termMonths > 0 && rate >= 0)) {
    return res.status(422).json({ success: false, message: 'Invalid inputs' });
  }
  const payment = monthlyPayment(amount, rate, termMonths);
  const total = payment * termMonths;
  res.json({
    success: true,
    monthlyPayment: Math.round(payment * 100) / 100,
    totalRepayment: Math.round(total * 100) / 100,
    totalInterest: Math.round((total - amount) * 100) / 100
  });
});

router.post(
  '/loans/apply',
  requireAuth,
  [
    body('amount').isFloat({ gt: 0 }),
    body('termMonths').isInt({ min: 1, max: 120 }),
    body('purpose').optional().isString().isLength({ max: 300 })
  ],
  handleValidation,
  asyncHandler(async (req, res) => {
    // The rate is set by the lender, never by the applicant.
    const interestRate = LOAN_INTEREST_RATE;
    const { amount, termMonths, purpose } = req.body;
    const src = req.body.applicant && typeof req.body.applicant === 'object' ? req.body.applicant : {};
    const applicant = {};
    ['loanType', 'currency', 'surname', 'firstName', 'otherNames', 'idNumber', 'nationality', 'phone', 'address', 'employer', 'bankName', 'bankBranch'].forEach((k) => {
      if (src[k] !== undefined && src[k] !== null) applicant[k] = String(src[k]).trim().slice(0, 160);
    });
    const payment = monthlyPayment(Number(amount), Number(interestRate), Number(termMonths));
    const app = await LoanApplication.create({
      user: req.user._id,
      amount: Number(amount),
      termMonths: Number(termMonths),
      interestRate: Number(interestRate),
      monthlyPayment: Math.round(payment * 100) / 100,
      purpose,
      applicant
    });
    res.status(201).json({ success: true, application: app });
  })
);

router.get('/loans/my', requireAuth, asyncHandler(async (req, res) => {
  const items = await LoanApplication.find({ user: req.user._id }).sort({ createdAt: -1 });
  res.json({ success: true, items });
}));

// Admin: list loans (default: those still needing action).
router.get('/loans', requireAuth, requireRole('admin'), asyncHandler(async (req, res) => {
  const status = req.query.status ? [String(req.query.status)] : ['pending', 'approved'];
  const items = await LoanApplication.find({ status: { $in: status } })
    .populate('user', 'fullName phone email').sort({ createdAt: 1 }).limit(200);
  res.json({ success: true, items });
}));

router.patch(
  '/loans/:id/review',
  requireAuth,
  requireRole('admin'),
  [
    param('id').isMongoId(),
    body('status').isIn(['pending', 'approved', 'rejected', 'disbursed', 'repaid', 'defaulted']),
    body('adminNote').optional().isString().isLength({ max: 500 })
  ],
  handleValidation,
  asyncHandler(async (req, res) => {
    const next = req.body.status;
    const current = await LoanApplication.findById(req.params.id);
    if (!current) return res.status(404).json({ success: false, message: 'Loan not found' });
    if (!(LOAN_TRANSITIONS[current.status] || []).includes(next)) {
      return res.status(409).json({ success: false, message: `Cannot move from ${current.status} to ${next}` });
    }

    const update = {
      status: next,
      adminNote: req.body.adminNote || current.adminNote,
      reviewedBy: req.user._id,
      reviewedAt: new Date()
    };
    if (next === 'disbursed') update.disbursedAt = new Date();

    // Conditional flip: a loan can only be disbursed once.
    const app = await LoanApplication.findOneAndUpdate(
      { _id: current._id, status: current.status },
      { $set: update },
      { new: true }
    );
    if (!app) return res.status(409).json({ success: false, message: 'Loan was changed by someone else' });

    if (next === 'disbursed') {
      try {
        await walletBridge.credit(app.user, app.amount, {
          type: TX_TYPES.LOAN_DISBURSEMENT,
          allowFrozen: true,
          description: `Loan disbursement ${app._id}`,
          metadata: { loan: app._id }
        });
      } catch (err) {
        await LoanApplication.updateOne({ _id: app._id }, { $set: { status: current.status }, $unset: { disbursedAt: 1 } });
        throw err;
      }
    }
    await notify(app.user, {
      title: 'Loan application update',
      message: `Your loan application is now ${app.status}.`,
      category: 'application'
    });
    res.json({ success: true, application: app });
  })
);

module.exports = router;
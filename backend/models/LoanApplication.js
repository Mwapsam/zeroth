const mongoose = require('mongoose');

const loanSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    amount: { type: Number, required: true, min: 1 },
    termMonths: { type: Number, required: true, min: 1, max: 120 },
    purpose: { type: String, maxlength: 300 },
    // Applicant details from the loan form (KYC is checked by staff on review).
    applicant: {
      loanType: String, currency: String, surname: String, firstName: String, otherNames: String,
      idNumber: String, nationality: String, phone: String, address: String,
      employer: String, bankName: String, bankBranch: String
    },
    interestRate: { type: Number, required: true },
    monthlyPayment: Number,
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected', 'disbursed', 'repaid', 'defaulted'],
      default: 'pending',
      index: true
    },
    adminNote: String,
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: Date,
    disbursedAt: Date
  },
  { timestamps: true }
);

module.exports = mongoose.model('LoanApplication', loanSchema);
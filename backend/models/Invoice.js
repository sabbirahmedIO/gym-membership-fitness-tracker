const mongoose = require('mongoose');

// One invoice per checkout attempt. It starts as "pending" and becomes "paid"
// once Stripe confirms the payment. "type" tells a first purchase from a renewal.
const invoiceSchema = new mongoose.Schema(
  {
    invoiceNumber: { type: String, required: true, unique: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    plan: { type: mongoose.Schema.Types.ObjectId, ref: 'Membership', required: true },
    planName: { type: String, required: true }, // snapshot, stays correct if the plan is edited later
    type: { type: String, enum: ['new', 'renewal'], default: 'new' },
    amount: { type: Number, required: true }, // plan price in BDT
    currency: { type: String, default: 'BDT' },
    chargedAmount: { type: Number }, // what Stripe actually charged
    chargedCurrency: { type: String },
    status: { type: String, enum: ['pending', 'paid', 'expired'], default: 'pending' },
    periodStart: { type: Date },
    periodEnd: { type: Date },
    paidAt: { type: Date },
    stripeSessionId: { type: String, unique: true, sparse: true },
    stripePaymentIntentId: { type: String },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Invoice', invoiceSchema);

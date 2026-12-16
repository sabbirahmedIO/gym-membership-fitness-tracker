const Stripe = require('stripe');
const Invoice = require('../models/Invoice');
const Payment = require('../models/Payment');
const Membership = require('../models/Membership');
const User = require('../models/User');

const CURRENCY = (process.env.STRIPE_CURRENCY || 'usd').toLowerCase();
// Plan prices are stored in BDT. If Stripe is charging in another currency we convert.
const BDT_PER_UNIT = Number(process.env.STRIPE_BDT_PER_UNIT) || 120;

const clientUrl = () => (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/$/, '');

const getStripe = () => {
  if (!process.env.STRIPE_SECRET_KEY) return null;
  return new Stripe(process.env.STRIPE_SECRET_KEY);
};

const toChargeAmount = (bdt) =>
  CURRENCY === 'bdt' ? bdt : Math.round((bdt / BDT_PER_UNIT) * 100) / 100;

const makeInvoiceNumber = () => {
  const d = new Date();
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`;
  const rand = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `INV-${ymd}-${rand}`;
};

// Turns a paid Stripe session into: paid invoice + payment record + active/extended membership.
// Safe to call many times (webhook AND the redirect-confirm may both call it).
const fulfillSession = async (session) => {
  if (!session || session.payment_status !== 'paid') return null;

  const invoice = await Invoice.findOne({ stripeSessionId: session.id });
  if (!invoice) return null;
  if (invoice.status === 'paid') return invoice;

  const plan = await Membership.findById(invoice.plan);
  const user = await User.findById(invoice.user);
  if (!plan || !user) return null;

  const now = new Date();
  const current = user.membership || {};
  const stillRunning =
    current.plan && String(current.plan) === String(plan._id) && current.endDate && current.endDate > now;

  // Renewing an unexpired plan adds time on top of the remaining time.
  const periodStart = stillRunning ? current.endDate : now;
  const periodEnd = new Date(periodStart);
  periodEnd.setMonth(periodEnd.getMonth() + plan.durationInMonths);

  // Only the first caller flips pending -> paid, so a double call cannot double-extend.
  const claimed = await Invoice.findOneAndUpdate(
    { _id: invoice._id, status: 'pending' },
    {
      status: 'paid',
      paidAt: now,
      periodStart,
      periodEnd,
      stripePaymentIntentId: session.payment_intent || undefined,
    },
    { new: true }
  );
  if (!claimed) return Invoice.findById(invoice._id);

  user.membership = {
    plan: plan._id,
    startDate: stillRunning ? current.startDate : now,
    endDate: periodEnd,
    status: 'active',
  };
  await user.save();

  await Payment.create({
    user: user._id,
    invoice: claimed._id,
    amount: claimed.chargedAmount ?? claimed.amount,
    currency: (claimed.chargedCurrency || claimed.currency).toUpperCase(),
    stripeSessionId: session.id,
    stripePaymentIntentId: session.payment_intent || undefined,
    paidAt: now,
  });

  return claimed;
};

// @route POST /api/billing/checkout   body: { planId }
const createCheckoutSession = async (req, res, next) => {
  try {
    const stripe = getStripe();
    if (!stripe) {
      return res.status(503).json({ message: 'Payments are not configured on the server (missing STRIPE_SECRET_KEY).' });
    }

    const plan = await Membership.findById(req.body.planId);
    if (!plan || !plan.isActive) return res.status(404).json({ message: 'Membership plan not found' });

    const user = await User.findById(req.user._id);
    const isRenewal = user.membership?.plan && String(user.membership.plan) === String(plan._id);

    const chargedAmount = toChargeAmount(plan.price);
    const invoice = await Invoice.create({
      invoiceNumber: makeInvoiceNumber(),
      user: user._id,
      plan: plan._id,
      planName: plan.name,
      type: isRenewal ? 'renewal' : 'new',
      amount: plan.price,
      chargedAmount,
      chargedCurrency: CURRENCY.toUpperCase(),
    });

    const session = await stripe.checkout.sessions.create({
      mode: 'payment',
      payment_method_types: ['card'],
      customer_email: user.email,
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: CURRENCY,
            unit_amount: Math.round(chargedAmount * 100),
            product_data: {
              name: `PULSE ${plan.name} membership (${plan.durationInMonths} month${plan.durationInMonths > 1 ? 's' : ''})`,
              description: `${isRenewal ? 'Renewal' : 'New membership'} - invoice ${invoice.invoiceNumber}`,
            },
          },
        },
      ],
      metadata: { invoiceId: String(invoice._id), userId: String(user._id) },
      success_url: `${clientUrl()}/dashboard/membership?payment=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${clientUrl()}/dashboard/membership?payment=cancelled`,
    });

    invoice.stripeSessionId = session.id;
    await invoice.save();

    res.json({ url: session.url });
  } catch (error) {
    next(error);
  }
};

// @route GET /api/billing/confirm?session_id=...
// Called by the frontend after Stripe redirects back. Verifies with Stripe directly,
// so billing works even if the webhook is not configured.
const confirmSession = async (req, res, next) => {
  try {
    const stripe = getStripe();
    if (!stripe) return res.status(503).json({ message: 'Payments are not configured on the server.' });

    const { session_id: sessionId } = req.query;
    if (!sessionId) return res.status(400).json({ message: 'session_id is required' });

    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (session.metadata?.userId !== String(req.user._id)) {
      return res.status(403).json({ message: 'This payment does not belong to you' });
    }

    const invoice = await fulfillSession(session);
    if (!invoice) return res.status(402).json({ message: 'Payment not completed yet' });

    res.json(invoice);
  } catch (error) {
    next(error);
  }
};

// @route POST /api/billing/webhook   (raw body, registered in server.js before express.json)
const handleWebhook = async (req, res) => {
  const stripe = getStripe();
  if (!stripe || !process.env.STRIPE_WEBHOOK_SECRET) {
    return res.status(503).json({ message: 'Webhook is not configured' });
  }

  let event;
  try {
    event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    return res.status(400).json({ message: `Webhook signature check failed: ${err.message}` });
  }

  try {
    if (event.type === 'checkout.session.completed' || event.type === 'checkout.session.async_payment_succeeded') {
      await fulfillSession(event.data.object);
    } else if (event.type === 'checkout.session.expired') {
      await Invoice.updateOne({ stripeSessionId: event.data.object.id, status: 'pending' }, { status: 'expired' });
    }
    res.json({ received: true });
  } catch (err) {
    res.status(500).json({ message: err.message });
  }
};

// @route GET /api/billing/invoices   (the logged-in member's paid invoices)
const getMyInvoices = async (req, res, next) => {
  try {
    const invoices = await Invoice.find({ user: req.user._id, status: 'paid' }).sort({ paidAt: -1 });
    const total = invoices.reduce((sum, i) => sum + i.amount, 0);
    res.json({ invoices, total });
  } catch (error) {
    next(error);
  }
};

// @route GET /api/billing/admin/invoices   (admin: every paid invoice + revenue)
const getAllInvoices = async (req, res, next) => {
  try {
    const invoices = await Invoice.find({ status: 'paid' })
      .populate('user', 'name email')
      .sort({ paidAt: -1 });
    const total = invoices.reduce((sum, i) => sum + i.amount, 0);
    res.json({ invoices, total });
  } catch (error) {
    next(error);
  }
};

module.exports = { createCheckoutSession, confirmSession, handleWebhook, getMyInvoices, getAllInvoices };

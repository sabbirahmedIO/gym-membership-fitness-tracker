const express = require('express');
const {
  createCheckoutSession,
  confirmSession,
  getMyInvoices,
  getAllInvoices,
} = require('../controllers/billingController');
const { protect, adminOnly } = require('../middleware/authMiddleware');

const router = express.Router();

router.post('/checkout', protect, createCheckoutSession);
router.get('/confirm', protect, confirmSession);
router.get('/invoices', protect, getMyInvoices);
router.get('/admin/invoices', protect, adminOnly, getAllInvoices);

module.exports = router;

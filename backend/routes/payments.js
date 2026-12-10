const router = require('express').Router();
const Stripe = require('stripe');
const Razorpay = require('razorpay');
const crypto = require('crypto');
const mongoose = require('mongoose');
const Order = require('../models/Order');
const { protect } = require('../middleware/auth');

const stripe = Stripe(process.env.STRIPE_SECRET_KEY || 'sk_test_missing');
const NEXTPAY_BASE_URL = (process.env.NEXTPAY_BASE_URL || 'https://nextpay-theta.vercel.app').replace(/\/+$/, '');

function isNextPayConfigured() {
  return Boolean(process.env.NEXTPAY_SECRET_KEY && !/replace/i.test(process.env.NEXTPAY_SECRET_KEY));
}

async function claimGateway(order, provider) {
  return Order.exists({_id:order.id, paymentProvider:provider}).then(async existing =>
    existing || (await Order.updateOne({_id:order.id,paymentProvider:null,paymentStatus:{$ne:'paid'}},
      {$set:{paymentProvider:provider}})).modifiedCount);
}

router.post('/intent', protect, async (req, res) => {
  try {
    const { orderId } = req.body;
    if (!orderId || !mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({ message: 'Invalid or missing order ID' });
    }
    const order = await Order.findById(orderId);
    if (!order || !order.user.equals(req.user.id)) return res.status(404).json({ message: 'Order not found' });
    if (order.paymentStatus === 'paid') return res.status(400).json({ message: 'Order already paid' });

    if (!await claimGateway(order,'stripe')) return res.status(409).json({message:'This order uses another payment method'});
    const intent = await stripe.paymentIntents.create({
      amount: Math.round(order.amount * 100),
      currency: order.currency || 'inr',
      metadata: { orderId: order.id }
    }, {idempotencyKey:'oxstore-' + order.id});
    order.paymentProvider = 'stripe';
    order.paymentIntentId = intent.id;
    await order.save();
    res.json({ clientSecret: intent.client_secret });
  } catch (e) {
    res.status(502).json({ message: 'Stripe checkout is temporarily unavailable' });
  }
});

router.post('/razorpay/order', protect, async (req, res) => {
  try {
    if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
      return res.status(503).json({ message: 'Razorpay is not configured' });
    }
    const { orderId } = req.body;
    if (!orderId || !mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({ message: 'Invalid or missing order ID' });
    }
    const order = await Order.findById(orderId);
    if (!order || !order.user.equals(req.user.id)) return res.status(404).json({ message: 'Order not found' });
    if (order.paymentStatus === 'paid') return res.status(400).json({ message: 'Order already paid' });

    const amountInPaise = Math.round(order.amount * 100);
    if (amountInPaise < 100) return res.status(400).json({ message: 'Minimum order amount is 100 paise (₹1)' });

    if (order.currency.toLowerCase() !== 'inr') return res.status(400).json({message:'Razorpay checkout requires an INR order'});
    if (!await claimGateway(order,'razorpay')) return res.status(409).json({message:'This order uses another payment method'});
    if (order.razorpayOrderId) return res.json({keyId:process.env.RAZORPAY_KEY_ID, orderId:order.id,
      gatewayOrder:{id:order.razorpayOrderId,amount:amountInPaise,currency:'INR'}});

    const razorpay = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET
    });

    const gatewayOrder = await razorpay.orders.create({
      amount: amountInPaise,
      currency: 'INR',
      receipt: `ox_${order.id.slice(-20)}`,
      notes: { oxstoreOrderId: order.id }
    });

    await Order.updateOne({_id:order.id,razorpayOrderId:null},{$set:{razorpayOrderId:gatewayOrder.id}});
    const saved = await Order.findById(order.id).select('razorpayOrderId');

    res.json({
      keyId: process.env.RAZORPAY_KEY_ID,
      gatewayOrder: { id: saved.razorpayOrderId, amount: gatewayOrder.amount, currency: gatewayOrder.currency },
      orderId: order.id
    });
  } catch (e) {
    res.status(502).json({ message: 'Razorpay checkout is temporarily unavailable' });
  }
});

router.post('/razorpay/verify', protect, async (req, res) => {
  try {
    const { orderId, razorpay_payment_id, razorpay_order_id, razorpay_signature } = req.body;
    if (!orderId || !razorpay_payment_id || !razorpay_order_id || !razorpay_signature) {
      return res.status(400).json({ message: 'Missing required payment verification fields' });
    }
    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({ message: 'Invalid order ID' });
    }
    const order = await Order.findById(orderId);
    if (!order || !order.user.equals(req.user.id) || order.razorpayOrderId !== razorpay_order_id) {
      return res.status(400).json({ message: 'Invalid Razorpay order' });
    }

    const expected = crypto
      .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest('hex');

    const valid =
      typeof razorpay_signature === 'string' && /^[0-9a-f]{64}$/.test(razorpay_signature) &&
      expected.length === razorpay_signature.length &&
      crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(razorpay_signature));

    if (!valid) return res.status(400).json({ message: 'Payment signature verification failed' });

    const gateway = new Razorpay({key_id:process.env.RAZORPAY_KEY_ID,key_secret:process.env.RAZORPAY_KEY_SECRET});
    const payment = await gateway.payments.fetch(razorpay_payment_id);
    if (payment.status !== 'captured' || payment.order_id !== order.razorpayOrderId ||
        payment.currency !== order.currency.toUpperCase() || payment.amount !== Math.round(order.amount * 100)) {
      return res.status(409).json({message:'Payment capture is pending. Check your orders before retrying.'});
    }
    await Order.updateOne({_id:order.id, paymentProvider:'razorpay', razorpayOrderId:payment.order_id,paymentStatus:{$ne:'paid'}},
      {$set:{paymentStatus:'paid',status:'confirmed',razorpayPaymentId:payment.id},$push:{timeline:{status:'confirmed',note:'Payment captured'}}});
    res.json({ message: 'Payment verified' });
  } catch (e) {
    res.status(502).json({ message: 'Payment verification temporarily unavailable' });
  }
});

async function loadPayableOrder(orderId, userId, res) {
  if (!orderId || !mongoose.Types.ObjectId.isValid(orderId)) {
    res.status(400).json({ message: 'Invalid or missing order ID' });
    return null;
  }
  const order = await Order.findById(orderId);
  if (!order || !order.user.equals(userId)) {
    res.status(404).json({ message: 'Order not found' });
    return null;
  }
  if (order.paymentStatus === 'paid') {
    res.status(400).json({ message: 'Order already paid' });
    return null;
  }
  return order;
}

router.post('/nextpay/order', protect, async (req, res) => {
  try {
    if (!isNextPayConfigured()) {
      return res.status(503).json({ message: 'NextPay is not configured' });
    }
    const order = await loadPayableOrder(req.body.orderId, req.user.id, res);
    if (!order) return;

    const amountInPaise = Math.round(order.amount * 100);
    if (amountInPaise < 100) return res.status(400).json({ message: 'Minimum order amount is 100 paise (₹1)' });
    if (order.currency.toLowerCase() !== 'inr') return res.status(400).json({ message: 'NextPay checkout requires an INR order' });
    if (!await claimGateway(order, 'nextpay')) return res.status(409).json({ message: 'This order uses another payment method' });

    const npRes = await fetch(`${NEXTPAY_BASE_URL}/api/payments`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${process.env.NEXTPAY_SECRET_KEY}`,
        'Idempotency-Key': `oxstore-${order.id}`
      },
      body: JSON.stringify({
        mode: 'checkout',
        amount: amountInPaise,
        currency: 'INR',
        reference: `OxStore Order #${order.id.slice(-7).toUpperCase()}`
      })
    });
    const gateway = await npRes.json().catch(() => ({}));
    const nextpayOrderId = gateway.order_id || gateway.id;
    if (!npRes.ok || !nextpayOrderId || !gateway.session_token) {
      return res.status(502).json({ message: gateway.error || 'NextPay checkout is temporarily unavailable' });
    }

    await Order.updateOne(
      { _id: order.id, paymentProvider: 'nextpay', paymentStatus: { $ne: 'paid' } },
      { $set: { nextpayOrderId } }
    );

    res.json({
      baseUrl: NEXTPAY_BASE_URL,
      publicKey: gateway.public_key || process.env.NEXTPAY_PUBLIC_KEY || '',
      sessionToken: gateway.session_token,
      gatewayOrder: {
        id: nextpayOrderId,
        amount: Number(gateway.amount ?? amountInPaise),
        currency: gateway.currency || 'INR',
        label: gateway.label || `Order #${order.id.slice(-7).toUpperCase()}`
      },
      orderId: order.id
    });
  } catch (e) {
    res.status(502).json({ message: 'NextPay checkout is temporarily unavailable' });
  }
});

router.post('/nextpay/verify', protect, async (req, res) => {
  try {
    if (!isNextPayConfigured()) {
      return res.status(503).json({ message: 'NextPay is not configured' });
    }
    const { orderId, nextpay_order_id, nextpay_payment_id } = req.body;
    if (!orderId || !nextpay_order_id || !nextpay_payment_id) {
      return res.status(400).json({ message: 'Missing required payment verification fields' });
    }
    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return res.status(400).json({ message: 'Invalid order ID' });
    }
    const order = await Order.findById(orderId);
    if (!order || !order.user.equals(req.user.id) || order.nextpayOrderId !== nextpay_order_id) {
      return res.status(400).json({ message: 'Invalid NextPay order' });
    }
    if (order.paymentStatus === 'paid') {
      return res.json({ message: 'Payment verified' });
    }

    const verifyUrl = `${NEXTPAY_BASE_URL}/api/payments?order_id=${encodeURIComponent(nextpay_order_id)}&payment_id=${encodeURIComponent(nextpay_payment_id)}`;
    const npRes = await fetch(verifyUrl, {
      headers: { Authorization: `Bearer ${process.env.NEXTPAY_SECRET_KEY}` }
    });
    const payment = await npRes.json().catch(() => ({}));
    if (!npRes.ok) {
      return res.status(409).json({ message: payment.error || 'Payment verification failed' });
    }

    const status = String(payment.status || '').toLowerCase();
    const isVerified = payment.verified === true || ['captured', 'paid'].includes(status);
    const verifiedOrderId = payment.order_id || payment.orderId;
    const verifiedPaymentId = payment.payment_id || payment.paymentId || payment.id || nextpay_payment_id;
    const verifiedAmount = Number(payment.amount);
    const verifiedCurrency = (payment.currency || 'INR').toLowerCase();

    if (
      !isVerified ||
      (verifiedOrderId && verifiedOrderId !== order.nextpayOrderId) ||
      verifiedCurrency !== order.currency.toLowerCase() ||
      verifiedAmount !== Math.round(order.amount * 100)
    ) {
      return res.status(409).json({ message: 'Payment capture is pending. Check your orders before retrying.' });
    }

    await Order.updateOne(
      { _id: order.id, paymentProvider: 'nextpay', nextpayOrderId: order.nextpayOrderId, paymentStatus: { $ne: 'paid' } },
      {
        $set: { paymentStatus: 'paid', status: 'confirmed', nextpayPaymentId: verifiedPaymentId },
        $push: { timeline: { status: 'confirmed', note: `Payment captured via NextPay${payment.method ? ` (${payment.method})` : ''}` } }
      }
    );
    res.json({ message: 'Payment verified' });
  } catch (e) {
    res.status(502).json({ message: 'Payment verification temporarily unavailable' });
  }
});

const stripeWebhook = async (req, res) => {
  try {
    const event = stripe.webhooks.constructEvent(req.body, req.headers['stripe-signature'], process.env.STRIPE_WEBHOOK_SECRET);
    if (event.type === 'payment_intent.succeeded') {
      const id = event.data.object.metadata.orderId;
      const intent = event.data.object;
      await Order.updateOne({_id:id,paymentIntentId:intent.id,currency:intent.currency,amount:intent.amount_received/100,paymentStatus:{$ne:'paid'}}, { paymentStatus: 'paid', status: 'confirmed', $push: { timeline: { status: 'confirmed', note: 'Payment received' } } });
    }
    if (event.type === 'payment_intent.payment_failed') {
      await Order.findOneAndUpdate({ paymentIntentId: event.data.object.id,paymentStatus:{$ne:'paid'} }, { paymentStatus: 'failed' });
    }
    res.json({ received: true });
  } catch (e) {
    res.sendStatus(e.type === 'StripeSignatureVerificationError' ? 400 : 500);
  }
};

const razorpayWebhook = async (req, res) => {
  try {
    const signature = req.headers['x-razorpay-signature'];
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!signature || !secret) return res.status(400).json({ message: 'Invalid Razorpay webhook' });
    const expected = crypto.createHmac('sha256', secret).update(req.body).digest('hex');
    if (expected.length !== signature.length || !crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature))) {
      return res.status(400).json({ message: 'Invalid Razorpay webhook signature' });
    }
    const event = JSON.parse(req.body.toString('utf8'));
    if (['payment.captured', 'order.paid'].includes(event.event)) {
      const payment = event.payload.payment?.entity;
      const razorpayOrderId = payment?.order_id || event.payload.order?.entity?.id;
      if (razorpayOrderId) {
        await Order.findOneAndUpdate(
          { razorpayOrderId, paymentProvider:'razorpay', amount:(payment?.amount ?? event.payload.order?.entity?.amount_paid)/100, currency:(payment?.currency ?? event.payload.order?.entity?.currency)?.toLowerCase(), paymentStatus: { $ne: 'paid' } },
          { paymentStatus: 'paid', status: 'confirmed', razorpayPaymentId: payment?.id, $push: { timeline: { status: 'confirmed', note: 'Razorpay webhook confirmed payment' } } }
        );
      }
    }
    res.json({ received: true });
  } catch (e) {
    res.sendStatus(500);
  }
};

module.exports = { router, webhook: stripeWebhook, razorpayWebhook };

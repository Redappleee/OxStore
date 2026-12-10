const router = require('express').Router();
const mongoose = require('mongoose');
const Order = require('../models/Order');
const Cart = require('../models/Cart');
const Product = require('../models/Product');
const Coupon = require('../models/Coupon');
const { protect } = require('../middleware/auth');

router.get('/', protect, async (req, res) => {
  res.json({ orders: await Order.find({ user: req.user.id }).sort('-createdAt') });
});

router.post('/', protect, async (req, res) => {
  try {
    let cart = await Cart.findOne({ user: req.user.id }).populate('items.product');
    let validCartItems = (cart?.items || []).filter(i => i.product);

    if (!validCartItems.length && Array.isArray(req.body.items) && req.body.items.length > 0) {
      const rawItems = req.body.items;
      const pIds = rawItems
        .map(i => i.product?._id || i.product || i.id)
        .filter(id => id && mongoose.Types.ObjectId.isValid(id.toString()));

      if (pIds.length > 0) {
        const products = await Product.find({ _id: { $in: pIds } });
        const productMap = new Map(products.map(p => [p._id.toString(), p]));
        validCartItems = rawItems.map(i => {
          const rawId = i.product?._id || i.product || i.id;
          const pId = rawId ? rawId.toString() : null;
          const product = pId ? productMap.get(pId) : null;
          return product ? { product, quantity: i.quantity ?? 1, size: i.size, color: i.color } : null;
        }).filter(Boolean);
      }
    }

    if (!validCartItems.length) {
      return res.status(400).json({ message: 'Your cart is empty or contains unavailable items' });
    }

    const items = validCartItems.map(i => ({
      product: i.product._id,
      name: i.product.name,
      image: i.product.images?.[0]?.url || '',
      price: i.product.price,
      quantity: i.quantity,
      size: i.size,
      color: i.color
    }));

    if (items.some(item => !Number.isSafeInteger(item.quantity) || item.quantity < 1)) {
      return res.status(400).json({message:'Quantities must be positive whole numbers'});
    }
    const order = await mongoose.connection.transaction(async session => {
    for (const item of items) {
      const result = await Product.updateOne(
        { _id: item.product, stock: { $gte: item.quantity } },
        { $inc: { stock: -item.quantity } }, {session}
      );
      if (!result.modifiedCount) {
        throw Object.assign(new Error('Insufficient stock'), {status:409});
      }
    }

    const subtotal = items.reduce((n, i) => n + Math.round(i.price * 100) * i.quantity, 0) / 100;
    let amount = subtotal;
    if (req.body.couponCode) {
      const coupon = await Coupon.findOneAndUpdate({
        code:String(req.body.couponCode).trim().toUpperCase(),isActive:true,minOrderAmount:{$lte:subtotal},
        $or:[{expiresAt:null},{expiresAt:{$gt:new Date()}}],$expr:{$lt:['$usedCount','$usageLimit']}
      },{$inc:{usedCount:1}},{session});
      if (!coupon) throw Object.assign(new Error('Coupon unavailable'),{status:400});
      const discount = coupon.discountType === 'percentage'
        ? Math.min(subtotal * coupon.discountValue / 100, coupon.maxDiscount || Infinity)
        : coupon.discountValue;
      amount = Math.max(0,subtotal - Math.round(Math.min(subtotal,discount)));
    }
    if (amount < 1 || (req.body.expectedAmount !== undefined && Math.round(req.body.expectedAmount*100)!==Math.round(amount*100))) {
      throw Object.assign(new Error('Review your payment total'),{status:400});
    }
    const [created] = await Order.create([{
      user: req.user.id,
      items,
      amount,
      currency: 'inr',
      shippingAddress: req.body.shippingAddress,
      timeline: [{ status: 'processing', note: 'Order created' }]
    }], {session});

    if (cart) {
      const cleared = await Cart.updateOne({_id:cart.id,__v:cart.__v},{ $set:{items:[]}, $inc:{__v:1} },{session});
      if (!cleared.modifiedCount) throw Object.assign(new Error('Cart changed'), {status:409});
    }

    return created;
    });
    res.status(201).json({ order });
  } catch (err) {
    console.error('Order creation error:', err);
    res.status(err.status || 500).json({ message: err.status === 400 ? err.message : err.status === 409 ? 'Stock or cart changed. Refresh your bag.' : 'Could not process order' });
  }
});

router.get('/:id', protect, async (req, res) => {
  const order = await Order.findById(req.params.id);
  if (!order) return res.status(404).json({ message: 'Order not found' });
  if (!order.user.equals(req.user.id) && req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Access denied' });
  }
  res.json({ order });
});

module.exports = router;

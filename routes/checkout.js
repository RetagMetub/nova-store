// routes/checkout.js - Checkout page, coupons, place order (transaction), order success page
const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { isLoggedIn } = require('../middleware/auth');
const { rules, validate } = require('../middleware/validators');
const pricing = require('../services/pricing');
const fraud = require('../services/fraud');

// CHECKOUT PAGE  ( /checkout )
router.get('/checkout', isLoggedIn, async (req, res, next) => {
  try {
    const uid = req.session.user.id;
    const summary = await pricing.getCartSummary(uid, req.session.coupon);
    if (!summary.items.length) {
      req.flash('info', 'Your cart is empty. Add some products first.');
      return res.redirect('/cart');
    }
    if (summary.couponError) { req.flash('error', summary.couponError); delete req.session.coupon; }

    const tips = await pricing.suggestDiscount(uid, summary);     // AI: dynamic discount suggestion
    const [[user]] = await pool.execute('SELECT name, phone, address FROM users WHERE id = ?', [uid]);
    res.render('pages/checkout', { title: 'Checkout', summary, tips, user });
  } catch (err) { next(err); }
});

// APPLY COUPON
router.post('/checkout/coupon', isLoggedIn, async (req, res, next) => {
  try {
    const code = String(req.body.code || '').trim().toUpperCase();
    const back = req.body.from === 'cart' ? '/cart' : '/checkout';
    if (!code) { req.flash('error', 'Please enter a coupon code.'); return res.redirect(back); }

    const summary = await pricing.getCartSummary(req.session.user.id, null);
    const coupon = await pricing.findCoupon(code);
    if (!coupon) { req.flash('error', 'Coupon code not found.'); return res.redirect(back); }
    if (code === 'WELCOME10') {
      const [[h]] = await pool.execute("SELECT COUNT(*) AS c FROM orders WHERE user_id = ? AND status <> 'cancelled'", [req.session.user.id]);
      if (h.c > 0) { req.flash('error', 'WELCOME10 is only for your first order.'); return res.redirect(back); }
    }
    const r = pricing.couponDiscount(coupon, summary.subtotal);
    if (!r.ok) { req.flash('error', r.message); return res.redirect(back); }

    req.session.coupon = coupon.code;
    req.flash('success', `Coupon ${coupon.code} applied - you save ${r.discount.toFixed(2)} SAR!`);
    res.redirect(back);
  } catch (err) { next(err); }
});

router.post('/checkout/coupon/remove', isLoggedIn, (req, res) => {
  delete req.session.coupon;
  req.flash('info', 'Coupon removed.');
  res.redirect(req.body.from === 'cart' ? '/cart' : '/checkout');
});
// Place order: uses a transactionso the order is saved completely or not at all
// PLACE ORDER - uses a database TRANSACTION so the order, items, stock and cart
// are all saved together, or nothing is saved if anything fails.
router.post('/checkout/place-order', isLoggedIn, rules.checkout, validate, async (req, res, next) => {
  const uid = req.session.user.id;
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    // lock the cart products rows (FOR UPDATE) so two customers cannot buy the last item at the same time
    const [items] = await conn.execute(
      `SELECT ci.product_id, ci.quantity, p.name, p.price, p.stock
       FROM cart_items ci JOIN products p ON p.id = ci.product_id
       WHERE ci.user_id = ? FOR UPDATE`, [uid]);
    if (!items.length) {
      await conn.rollback();
      req.flash('error', 'Your cart is empty.');
      return res.redirect('/cart');
    }
    const outOfStock = items.find(i => i.quantity > i.stock);
    if (outOfStock) {
      await conn.rollback();
      req.flash('error', `Sorry, "${outOfStock.name}" has only ${outOfStock.stock} left. Please update your cart.`);
      return res.redirect('/checkout');
    }

    // calculate totals on the SERVER (never trust prices sent from the browser)
    const subtotal = pricing.round(items.reduce((s, i) => s + Number(i.price) * i.quantity, 0));
    let discount = 0, couponId = null;
    if (req.session.coupon) {
      const coupon = await pricing.findCoupon(req.session.coupon);
      const r = pricing.couponDiscount(coupon, subtotal);
      if (r.ok) { discount = r.discount; couponId = coupon.id; }
    }
    const after = pricing.round(subtotal - discount);
    const shipping = after >= pricing.FREE_SHIPPING_OVER ? 0 : pricing.SHIPPING_FEE;
    const total = pricing.round(after + shipping);

    const { shipping_name, shipping_phone, shipping_address, shipping_city, payment_method } = req.body;

    // AI: fraud detection score
    const risk = await fraud.evaluate({ userId: uid, total, items, shippingName: shipping_name, accountName: req.session.user.name });

    const [order] = await conn.execute(
      `INSERT INTO orders (user_id, coupon_id, subtotal, discount, shipping_fee, total, shipping_name, shipping_phone,
        shipping_address, shipping_city, payment_method, status, fraud_score, fraud_flags)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [uid, couponId, subtotal, discount, shipping, total, shipping_name, shipping_phone, shipping_address,
        shipping_city, payment_method, payment_method === 'card_sim' ? 'processing' : 'pending',
        risk.score, risk.flags.join('; ') || null]);

    for (const i of items) {
      await conn.execute('INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES (?, ?, ?, ?)',
        [order.insertId, i.product_id, i.quantity, i.price]);
      await conn.execute('UPDATE products SET stock = stock - ? WHERE id = ?', [i.quantity, i.product_id]);
    }
    await conn.execute('DELETE FROM cart_items WHERE user_id = ?', [uid]);
    await conn.commit();

    delete req.session.coupon;
    res.redirect(`/order-success/${order.insertId}`);
  } catch (err) {
    await conn.rollback();
    next(err);
  } finally {
    conn.release();
  }
});

// PAYMENT SUCCESS PAGE  ( /order-success/:id )
router.get('/order-success/:id', isLoggedIn, async (req, res, next) => {
  try {
    const [[order]] = await pool.execute('SELECT * FROM orders WHERE id = ? AND user_id = ?', [req.params.id, req.session.user.id]);
    if (!order) return res.status(404).render('pages/404', { title: 'Order not found' });
    const [items] = await pool.execute(
      `SELECT oi.*, p.name FROM order_items oi JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ?`, [order.id]);
    res.render('pages/order-success', { title: 'Order placed', order, items });
  } catch (err) { next(err); }
});

module.exports = router;



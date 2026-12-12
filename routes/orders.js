// routes/orders.js - Order history & order details (a user can only see HIS OWN orders)
const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { isLoggedIn } = require('../middleware/auth');

router.use(isLoggedIn);

// ORDER HISTORY  ( /orders )
router.get('/', async (req, res, next) => {
  try {
    const [orders] = await pool.execute(
      `SELECT o.*, COUNT(oi.id) AS items, SUM(oi.quantity) AS units
       FROM orders o JOIN order_items oi ON oi.order_id = o.id
       WHERE o.user_id = ? GROUP BY o.id ORDER BY o.created_at DESC`, [req.session.user.id]);
    res.render('pages/orders', { title: 'My Orders', orders });
  } catch (err) { next(err); }
});

// ORDER DETAILS  ( /orders/:id )
router.get('/:id', async (req, res, next) => {
  try {
    const [[order]] = await pool.execute(
      `SELECT o.*, c.code AS coupon_code FROM orders o LEFT JOIN coupons c ON c.id = o.coupon_id
       WHERE o.id = ? AND o.user_id = ?`, [req.params.id, req.session.user.id]);   // ownership check
    if (!order) return res.status(404).render('pages/404', { title: 'Order not found' });
    const [items] = await pool.execute(
      `SELECT oi.*, p.name,
        (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order LIMIT 1) AS image
       FROM order_items oi JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ?`, [order.id]);
    res.render('pages/order-detail', { title: `Order #${order.id}`, order, items });
  } catch (err) { next(err); }
});

// CANCEL ORDER (only while pending) - stock is returned in a transaction
router.post('/:id/cancel', async (req, res, next) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[order]] = await conn.execute(
      'SELECT id, status FROM orders WHERE id = ? AND user_id = ? FOR UPDATE', [req.params.id, req.session.user.id]);
    if (!order || order.status !== 'pending') {
      await conn.rollback();
      req.flash('error', 'Only pending orders can be cancelled.');
      return res.redirect(`/orders/${req.params.id}`);
    }
    const [items] = await conn.execute('SELECT product_id, quantity FROM order_items WHERE order_id = ?', [order.id]);
    for (const i of items) await conn.execute('UPDATE products SET stock = stock + ? WHERE id = ?', [i.quantity, i.product_id]);
    await conn.execute("UPDATE orders SET status = 'cancelled' WHERE id = ?", [order.id]);
    await conn.commit();
    req.flash('success', `Order #${order.id} has been cancelled.`);
    res.redirect(`/orders/${order.id}`);
  } catch (err) { await conn.rollback(); next(err); } finally { conn.release(); }
});

module.exports = router;

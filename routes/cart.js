// routes/cart.js - Shopping cart (separate page from checkout)
// ALL cart routes are protected by isLoggedIn -> "Add to Cart works ONLY if user is logged in".
const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { isLoggedIn } = require('../middleware/auth');
const { getCartSummary } = require('../services/pricing');

router.use(isLoggedIn);

// CART PAGE  ( /cart )
router.get('/', async (req, res, next) => {
  try {
    const summary = await getCartSummary(req.session.user.id, req.session.coupon);
    res.render('pages/cart', { title: 'My Cart', summary });
  } catch (err) { next(err); }
});

// ADD TO CART  (POST /cart/add/:id)
router.post('/add/:id', async (req, res, next) => {
  try {
    const productId = parseInt(req.params.id, 10);
    const qty = Math.max(1, Math.min(parseInt(req.body.quantity, 10) || 1, 20));
    const [[product]] = await pool.execute('SELECT id, name, stock FROM products WHERE id = ? AND is_active = 1', [productId]);
    if (!product) { req.flash('error', 'Product not found.'); return res.redirect('/'); }

    const [[existing]] = await pool.execute(
      'SELECT quantity FROM cart_items WHERE user_id = ? AND product_id = ?', [req.session.user.id, productId]);
    const newQty = (existing ? existing.quantity : 0) + qty;
    if (newQty > product.stock) {
      req.flash('error', `Sorry, only ${product.stock} item(s) of "${product.name}" are in stock.`);
      return res.redirect(req.get('Referrer') || `/product/${productId}`);
    }
    // insert or increase the quantity in one query
    await pool.execute(
      `INSERT INTO cart_items (user_id, product_id, quantity) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE quantity = quantity + VALUES(quantity)`, [req.session.user.id, productId, qty]);
    req.flash('success', `"${product.name}" was added to your cart 🛒`);
    res.redirect(req.body.buyNow ? '/checkout' : (req.get('Referrer') || '/cart'));
  } catch (err) { next(err); }
});

// UPDATE QUANTITY
router.post('/update/:id', async (req, res, next) => {
  try {
    const productId = parseInt(req.params.id, 10);
    const qty = parseInt(req.body.quantity, 10);
    const back = req.body.from === 'checkout' ? '/checkout' : '/cart';
    if (!qty || qty < 1) {
      await pool.execute('DELETE FROM cart_items WHERE user_id = ? AND product_id = ?', [req.session.user.id, productId]);
      req.flash('info', 'Item removed from cart.');
      return res.redirect(back);
    }
    const [[product]] = await pool.execute('SELECT stock, name FROM products WHERE id = ?', [productId]);
    if (!product) return res.redirect(back);
    if (qty > product.stock) {
      req.flash('error', `Only ${product.stock} item(s) of "${product.name}" are available.`);
      return res.redirect(back);
    }
    await pool.execute('UPDATE cart_items SET quantity = ? WHERE user_id = ? AND product_id = ?', [qty, req.session.user.id, productId]);
    req.flash('success', 'Cart updated.');
    res.redirect(back);
  } catch (err) { next(err); }
});

// REMOVE ITEM
router.post('/remove/:id', async (req, res, next) => {
  try {
    await pool.execute('DELETE FROM cart_items WHERE user_id = ? AND product_id = ?', [req.session.user.id, parseInt(req.params.id, 10)]);
    req.flash('info', 'Item removed from cart.');
    res.redirect(req.body.from === 'checkout' ? '/checkout' : '/cart');
  } catch (err) { next(err); }
});

// CLEAR CART
router.post('/clear', async (req, res, next) => {
  try {
    await pool.execute('DELETE FROM cart_items WHERE user_id = ?', [req.session.user.id]);
    req.flash('info', 'Your cart is now empty.');
    res.redirect('/cart');
  } catch (err) { next(err); }
});

module.exports = router;

// routes/admin.js - Admin panel (role-based access: admin only)
// Products CRUD, users, orders, coupons/discounts, messages + AI tools
const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const multer = require('multer');
const pool = require('../config/db');
const { isAdmin } = require('../middleware/auth');
const { rules, validate } = require('../middleware/validators');
const stockPredictor = require('../services/stockPredictor');
const categorizer = require('../services/categorizer');
const fraud = require('../services/fraud');

router.use(isAdmin);   // every /admin route requires role = admin

// ---------- Image upload (multer): only images, max 2MB, random file names ----------
const upload = multer({
  storage: multer.diskStorage({
    destination: path.join(__dirname, '..', 'public', 'uploads'),
    filename: (req, file, cb) => cb(null, crypto.randomBytes(12).toString('hex') + path.extname(file.originalname).toLowerCase())
  }),
  limits: { fileSize: 2 * 1024 * 1024, files: 5 },
  fileFilter: (req, file, cb) => {
    const ok = /^image\/(jpeg|png|webp|gif)$/.test(file.mimetype) && /\.(jpe?g|png|webp|gif)$/i.test(file.originalname);
    cb(ok ? null : new Error('ONLY_IMAGES'), ok);
  }
});

// ================= DASHBOARD =================
router.get('/', async (req, res, next) => {
  try {
    const [[stats]] = await pool.query(`SELECT
      (SELECT COUNT(*) FROM users WHERE role = 'customer') AS customers,
      (SELECT COUNT(*) FROM products WHERE is_active = 1) AS products,
      (SELECT COUNT(*) FROM orders) AS orders,
      (SELECT COALESCE(SUM(total),0) FROM orders WHERE status <> 'cancelled') AS revenue,
      (SELECT COUNT(*) FROM orders WHERE status = 'pending') AS pending,
      (SELECT COUNT(*) FROM orders WHERE fraud_score >= 50 AND status NOT IN ('cancelled','delivered')) AS risky`);
    const [recentOrders] = await pool.query(
      `SELECT o.id, o.total, o.status, o.fraud_score, o.created_at, u.name AS customer
       FROM orders o JOIN users u ON u.id = o.user_id ORDER BY o.created_at DESC LIMIT 6`);
    const [topProducts] = await pool.query(
      `SELECT p.id, p.name, SUM(oi.quantity) AS sold, SUM(oi.quantity * oi.unit_price) AS revenue
       FROM order_items oi JOIN products p ON p.id = oi.product_id JOIN orders o ON o.id = oi.order_id
       WHERE o.status <> 'cancelled' GROUP BY p.id ORDER BY sold DESC LIMIT 5`);
    const [sales] = await pool.query(
      `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS day, SUM(total) AS total FROM orders
       WHERE status <> 'cancelled' AND created_at >= CURDATE() - INTERVAL 13 DAY
       GROUP BY day ORDER BY day`);
    // last 14 days (missing days = 0) for the sales chart
    const pad = n => String(n).padStart(2, '0');
    const days = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400000);
      const key = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
      const row = sales.find(s => s.day === key);
      days.push({ day: key.slice(5), total: row ? Number(row.total) : 0 });
    }
    const predictions = (await stockPredictor.predict()).filter(p => p.status !== 'healthy').slice(0, 8);
    res.render('admin/dashboard', { title: 'Admin Dashboard', stats, recentOrders, topProducts, days, predictions, levelOf: fraud.levelOf });
  } catch (err) { next(err); }
});

// ================= AI TOOLS =================
// Predictive stock management page
router.get('/stock', async (req, res, next) => {
  try {
    res.render('admin/stock', { title: 'Stock Prediction (AI)', predictions: await stockPredictor.predict() });
  } catch (err) { next(err); }
});

// Automated product categorization (called by AJAX from the product form)
router.post('/api/categorize', async (req, res, next) => {
  try {
    const text = `${req.body.name || ''} ${req.body.summary || ''} ${req.body.description || ''}`.slice(0, 3000);
    const result = await categorizer.predict(text);
    res.json(result || { best: null });
  } catch (err) { next(err); }
});

// ================= PRODUCTS CRUD =================
router.get('/products', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim();
    const [products] = await pool.execute(
      `SELECT p.*, c.name AS category,
        (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order LIMIT 1) AS image
       FROM products p JOIN categories c ON c.id = p.category_id
       WHERE p.name LIKE ? ORDER BY p.is_active DESC, p.id DESC`, [`%${q}%`]);
    res.render('admin/products', { title: 'Manage Products', products, q });
  } catch (err) { next(err); }
});

router.get('/products/new', (req, res) => {
  res.render('admin/product-form', { title: 'Add Product', product: null, images: [] });
});

router.post('/products', upload.array('images', 5), rules.product, validate, async (req, res, next) => {
  try {
    const { category_id, name, summary, description, price, stock } = req.body;
    const [r] = await pool.execute(
      'INSERT INTO products (category_id, name, summary, description, price, stock) VALUES (?, ?, ?, ?, ?, ?)',
      [category_id, name, summary, description, price, stock]);
    await saveImages(r.insertId, req.files, 0);
    req.flash('success', `Product "${name}" was created.`);
    res.redirect('/admin/products');
  } catch (err) { next(err); }
});

router.get('/products/:id/edit', async (req, res, next) => {
  try {
    const [[product]] = await pool.execute('SELECT * FROM products WHERE id = ?', [req.params.id]);
    if (!product) return res.status(404).render('pages/404', { title: 'Not found' });
    const [images] = await pool.execute('SELECT * FROM product_images WHERE product_id = ? ORDER BY sort_order', [product.id]);
    res.render('admin/product-form', { title: 'Edit Product', product, images });
  } catch (err) { next(err); }
});

router.post('/products/:id', upload.array('images', 5), rules.product, validate, async (req, res, next) => {
  try {
    const id = req.params.id;
    const { category_id, name, summary, description, price, stock } = req.body;
    const active = req.body.is_active ? 1 : 0;
    await pool.execute(
      'UPDATE products SET category_id = ?, name = ?, summary = ?, description = ?, price = ?, stock = ?, is_active = ? WHERE id = ?',
      [category_id, name, summary, description, price, stock, active, id]);

    // delete selected images
    const remove = [].concat(req.body.removeImages || []).map(Number).filter(Boolean);
    for (const imgId of remove) {
      const [[img]] = await pool.execute('SELECT url FROM product_images WHERE id = ? AND product_id = ?', [imgId, id]);
      if (img) {
        await pool.execute('DELETE FROM product_images WHERE id = ?', [imgId]);
        if (img.url.startsWith('/uploads/')) fs.unlink(path.join(__dirname, '..', 'public', img.url), () => {});
      }
    }
    const [[{ maxOrder }]] = await pool.execute('SELECT COALESCE(MAX(sort_order), -1) AS maxOrder FROM product_images WHERE product_id = ?', [id]);
    await saveImages(id, req.files, maxOrder + 1);
    req.flash('success', `Product "${name}" was updated.`);
    res.redirect('/admin/products');
  } catch (err) { next(err); }
});

router.post('/products/:id/delete', async (req, res, next) => {
  try {
    const id = req.params.id;
    const [[used]] = await pool.execute('SELECT COUNT(*) AS c FROM order_items WHERE product_id = ?', [id]);
    if (used.c > 0) {
      // keep order history correct: products that were sold are hidden (soft delete), not removed
      await pool.execute('UPDATE products SET is_active = 0 WHERE id = ?', [id]);
      await pool.execute('DELETE FROM cart_items WHERE product_id = ?', [id]);
      req.flash('info', 'This product has orders, so it was hidden from the store instead of being deleted.');
    } else {
      await pool.execute('DELETE FROM products WHERE id = ?', [id]);
      req.flash('success', 'Product deleted.');
    }
    res.redirect('/admin/products');
  } catch (err) { next(err); }
});

async function saveImages(productId, files, startOrder) {
  for (const [i, f] of (files || []).entries()) {
    await pool.execute('INSERT INTO product_images (product_id, url, sort_order) VALUES (?, ?, ?)',
      [productId, `/uploads/${f.filename}`, startOrder + i]);
  }
}

// ================= USERS =================
router.get('/users', async (req, res, next) => {
  try {
    const [users] = await pool.query(
      `SELECT u.id, u.name, u.email, u.phone, u.role, u.created_at,
        COUNT(o.id) AS orders, COALESCE(SUM(CASE WHEN o.status <> 'cancelled' THEN o.total END),0) AS spent
       FROM users u LEFT JOIN orders o ON o.user_id = u.id GROUP BY u.id ORDER BY u.created_at DESC`);
    res.render('admin/users', { title: 'Users', users });
  } catch (err) { next(err); }
});

router.post('/users/:id/role', async (req, res, next) => {
  try {
    if (Number(req.params.id) === req.session.user.id) {
      req.flash('error', 'You cannot change your own role.');
      return res.redirect('/admin/users');
    }
    const role = req.body.role === 'admin' ? 'admin' : 'customer';
    await pool.execute('UPDATE users SET role = ? WHERE id = ?', [role, req.params.id]);
    req.flash('success', 'User role updated.');
    res.redirect('/admin/users');
  } catch (err) { next(err); }
});

// ================= ORDERS =================
router.get('/orders', async (req, res, next) => {
  try {
    const status = req.query.status || '';
    const allowed = ['pending', 'processing', 'shipped', 'delivered', 'cancelled'];
    const [orders] = await pool.query(
      `SELECT o.*, u.name AS customer, u.email FROM orders o JOIN users u ON u.id = o.user_id
       ${allowed.includes(status) ? 'WHERE o.status = ?' : ''} ORDER BY o.created_at DESC`,
      allowed.includes(status) ? [status] : []);
    res.render('admin/orders', { title: 'Manage Orders', orders, status, levelOf: fraud.levelOf });
  } catch (err) { next(err); }
});

router.get('/orders/:id', async (req, res, next) => {
  try {
    const [[order]] = await pool.execute(
      `SELECT o.*, u.name AS customer, u.email, c.code AS coupon_code FROM orders o
       JOIN users u ON u.id = o.user_id LEFT JOIN coupons c ON c.id = o.coupon_id WHERE o.id = ?`, [req.params.id]);
    if (!order) return res.status(404).render('pages/404', { title: 'Not found' });
    const [items] = await pool.execute(
      'SELECT oi.*, p.name FROM order_items oi JOIN products p ON p.id = oi.product_id WHERE oi.order_id = ?', [order.id]);
    res.render('admin/order-detail', { title: `Order #${order.id}`, order, items, level: fraud.levelOf(order.fraud_score) });
  } catch (err) { next(err); }
});

router.post('/orders/:id/status', async (req, res, next) => {
  const allowed = ['pending', 'processing', 'shipped', 'delivered', 'cancelled'];
  const status = req.body.status;
  if (!allowed.includes(status)) { req.flash('error', 'Invalid status.'); return res.redirect('/admin/orders'); }
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [[order]] = await conn.execute('SELECT status FROM orders WHERE id = ? FOR UPDATE', [req.params.id]);
    if (!order) { await conn.rollback(); return res.redirect('/admin/orders'); }
    // returning stock when an order is cancelled by the admin
    if (status === 'cancelled' && order.status !== 'cancelled') {
      const [items] = await conn.execute('SELECT product_id, quantity FROM order_items WHERE order_id = ?', [req.params.id]);
      for (const i of items) await conn.execute('UPDATE products SET stock = stock + ? WHERE id = ?', [i.quantity, i.product_id]);
    }
    if (order.status === 'cancelled' && status !== 'cancelled') {
      await conn.rollback();
      req.flash('error', 'A cancelled order cannot be re-opened.');
      return res.redirect(`/admin/orders/${req.params.id}`);
    }
    await conn.execute('UPDATE orders SET status = ? WHERE id = ?', [status, req.params.id]);
    await conn.commit();
    req.flash('success', `Order #${req.params.id} is now "${status}".`);
    res.redirect(req.body.back === 'list' ? '/admin/orders' : `/admin/orders/${req.params.id}`);
  } catch (err) { await conn.rollback(); next(err); } finally { conn.release(); }
});

// ================= COUPONS / DISCOUNTS =================
router.get('/coupons', async (req, res, next) => {
  try {
    const [coupons] = await pool.query(
      `SELECT c.*, COUNT(o.id) AS used, COALESCE(SUM(o.discount),0) AS total_discount
       FROM coupons c LEFT JOIN orders o ON o.coupon_id = c.id GROUP BY c.id ORDER BY c.id DESC`);
    res.render('admin/coupons', { title: 'Coupons & Discounts', coupons });
  } catch (err) { next(err); }
});

router.post('/coupons', rules.coupon, validate, async (req, res, next) => {
  try {
    const { code, discount_type, discount_value, min_order, expires_at } = req.body;
    await pool.execute(
      'INSERT INTO coupons (code, discount_type, discount_value, min_order, expires_at) VALUES (?, ?, ?, ?, ?)',
      [code, discount_type, discount_value, min_order || 0, expires_at || null]);
    req.flash('success', `Coupon ${code} created.`);
    res.redirect('/admin/coupons');
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') { req.flash('error', 'This coupon code already exists.'); return res.redirect('/admin/coupons'); }
    next(err);
  }
});

router.post('/coupons/:id/toggle', async (req, res, next) => {
  try {
    await pool.execute('UPDATE coupons SET is_active = 1 - is_active WHERE id = ?', [req.params.id]);
    req.flash('success', 'Coupon status changed.');
    res.redirect('/admin/coupons');
  } catch (err) { next(err); }
});

router.post('/coupons/:id/delete', async (req, res, next) => {
  try {
    await pool.execute('DELETE FROM coupons WHERE id = ?', [req.params.id]);
    req.flash('success', 'Coupon deleted.');
    res.redirect('/admin/coupons');
  } catch (err) { next(err); }
});

// ================= CONTACT MESSAGES =================
router.get('/messages', async (req, res, next) => {
  try {
    const [messages] = await pool.query('SELECT * FROM contact_messages ORDER BY created_at DESC');
    res.render('admin/messages', { title: 'Messages', messages });
  } catch (err) { next(err); }
});

module.exports = router;

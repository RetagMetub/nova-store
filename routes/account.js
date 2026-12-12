// routes/account.js - User dashboard: edit profile, change password, recent orders
const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const pool = require('../config/db');
const { isLoggedIn } = require('../middleware/auth');
const { rules, validate } = require('../middleware/validators');

router.use(isLoggedIn);

// MY ACCOUNT  ( /account )
router.get('/', async (req, res, next) => {
  try {
    const uid = req.session.user.id;
    const [[user]] = await pool.execute('SELECT id, name, email, phone, address, role, created_at FROM users WHERE id = ?', [uid]);
    const [orders] = await pool.execute(
      `SELECT o.id, o.total, o.status, o.created_at, COUNT(oi.id) AS items
       FROM orders o JOIN order_items oi ON oi.order_id = o.id
       WHERE o.user_id = ? GROUP BY o.id ORDER BY o.created_at DESC LIMIT 5`, [uid]);
    const [[stats]] = await pool.execute(
      "SELECT COUNT(*) AS orders, COALESCE(SUM(CASE WHEN status <> 'cancelled' THEN total END),0) AS spent FROM orders WHERE user_id = ?", [uid]);
    res.render('pages/account', { title: 'My Account', user, orders, stats });
  } catch (err) { next(err); }
});

// EDIT PROFILE
router.post('/profile', rules.profile, validate, async (req, res, next) => {
  try {
    const { name, phone, address } = req.body;
    await pool.execute('UPDATE users SET name = ?, phone = ?, address = ? WHERE id = ?', [name, phone, address, req.session.user.id]);
    req.session.user.name = name;
    req.flash('success', 'Your profile has been updated.');
    res.redirect('/account');
  } catch (err) { next(err); }
});

// CHANGE PASSWORD
router.post('/password', rules.changePassword, validate, async (req, res, next) => {
  try {
    const [[user]] = await pool.execute('SELECT password_hash FROM users WHERE id = ?', [req.session.user.id]);
    const ok = await bcrypt.compare(req.body.currentPassword, user.password_hash);
    if (!ok) { req.flash('error', 'Your current password is incorrect.'); return res.redirect('/account#password'); }
    const hash = await bcrypt.hash(req.body.newPassword, 12);
    await pool.execute('UPDATE users SET password_hash = ? WHERE id = ?', [hash, req.session.user.id]);
    req.flash('success', 'Your password has been changed.');
    res.redirect('/account');
  } catch (err) { next(err); }
});

module.exports = router;

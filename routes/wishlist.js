// routes/wishlist.js - Wishlist page (add / remove / move to cart)
const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { isLoggedIn } = require('../middleware/auth');
const { CARD_FIELDS } = require('../services/recommendation');

router.use(isLoggedIn);

router.get('/', async (req, res, next) => {
  try {
    const [products] = await pool.execute(
      `SELECT ${CARD_FIELDS} FROM wishlist w JOIN products p ON p.id = w.product_id
       JOIN categories c ON c.id = p.category_id WHERE w.user_id = ? ORDER BY w.added_at DESC`, [req.session.user.id]);
    res.render('pages/wishlist', { title: 'My Wishlist', products });
  } catch (err) { next(err); }
});

// toggle: add if not there, remove if already there
router.post('/toggle/:id', async (req, res, next) => {
  try {
    const uid = req.session.user.id, pid = parseInt(req.params.id, 10);
    const [[row]] = await pool.execute('SELECT id FROM wishlist WHERE user_id = ? AND product_id = ?', [uid, pid]);
    if (row) {
      await pool.execute('DELETE FROM wishlist WHERE id = ?', [row.id]);
      req.flash('info', 'Removed from your wishlist.');
    } else {
      const [[p]] = await pool.execute('SELECT id FROM products WHERE id = ?', [pid]);
      if (!p) { req.flash('error', 'Product not found.'); return res.redirect('/'); }
      await pool.execute('INSERT INTO wishlist (user_id, product_id) VALUES (?, ?)', [uid, pid]);
      req.flash('success', 'Added to your wishlist ❤️');
    }
    res.redirect(req.get('Referrer') || '/wishlist');
  } catch (err) { next(err); }
});

module.exports = router;

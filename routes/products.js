// routes/products.js - Product details page + reviews & ratings
const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { isLoggedIn } = require('../middleware/auth');
const { rules, validate } = require('../middleware/validators');
const sentiment = require('../services/sentiment');
const recommendation = require('../services/recommendation');

// PRODUCT DETAILS PAGE  ( /product/:id )
router.get('/product/:id', async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    if (!id) return res.status(404).render('pages/404', { title: 'Product not found' });

    const [[product]] = await pool.execute(
      `SELECT p.*, c.name AS category, c.slug AS category_slug FROM products p
       JOIN categories c ON c.id = p.category_id WHERE p.id = ? AND p.is_active = 1`, [id]);
    if (!product) return res.status(404).render('pages/404', { title: 'Product not found' });

    const [images] = await pool.execute('SELECT url FROM product_images WHERE product_id = ? ORDER BY sort_order', [id]);
    const [reviews] = await pool.execute(
      `SELECT r.*, u.name AS user_name FROM reviews r JOIN users u ON u.id = r.user_id
       WHERE r.product_id = ? ORDER BY r.created_at DESC`, [id]);

    const avgRating = reviews.length ? (reviews.reduce((s, r) => s + r.rating, 0) / reviews.length).toFixed(1) : null;
    const sentimentSummary = sentiment.summarize(reviews);          // AI: sentiment analysis
    const related = await recommendation.related(id, product.category_id);   // AI: related products
    const alsoBought = await recommendation.alsoBought(id);                  // AI: co-occurrence

    let inWishlist = false, canReview = false, hasReviewed = false;
    if (req.session.user) {
      const uid = req.session.user.id;
      const [[w]] = await pool.execute('SELECT id FROM wishlist WHERE user_id = ? AND product_id = ?', [uid, id]);
      inWishlist = !!w;
      hasReviewed = reviews.some(r => r.user_id === uid);
      // only customers who bought (and did not cancel) can review = verified reviews
      const [[bought]] = await pool.execute(
        `SELECT o.id FROM orders o JOIN order_items oi ON oi.order_id = o.id
         WHERE o.user_id = ? AND oi.product_id = ? AND o.status <> 'cancelled' LIMIT 1`, [uid, id]);
      canReview = !!bought && !hasReviewed;
    }

    res.render('pages/product', {
      title: product.name, product, images, reviews, avgRating, sentimentSummary,
      related, alsoBought, inWishlist, canReview, hasReviewed
    });
  } catch (err) { next(err); }
});

// ADD REVIEW (logged-in + verified buyer)
router.post('/product/:id/review', isLoggedIn, rules.review, validate, async (req, res, next) => {
  try {
    const id = parseInt(req.params.id, 10);
    const uid = req.session.user.id;
    const [[bought]] = await pool.execute(
      `SELECT o.id FROM orders o JOIN order_items oi ON oi.order_id = o.id
       WHERE o.user_id = ? AND oi.product_id = ? AND o.status <> 'cancelled' LIMIT 1`, [uid, id]);
    if (!bought) {
      req.flash('error', 'Only customers who bought this product can review it.');
      return res.redirect(`/product/${id}#reviews`);
    }
    const s = sentiment.analyze(req.body.comment);
    await pool.execute(
      `INSERT INTO reviews (product_id, user_id, rating, comment, sentiment_score, sentiment_label)
       VALUES (?, ?, ?, ?, ?, ?)`, [id, uid, req.body.rating, req.body.comment, s.score, s.label]);
    req.flash('success', `Thank you for your review! (AI sentiment detected: ${s.label})`);
    res.redirect(`/product/${id}#reviews`);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') {
      req.flash('error', 'You have already reviewed this product.');
      return res.redirect(`/product/${req.params.id}#reviews`);
    }
    next(err);
  }
});

module.exports = router;

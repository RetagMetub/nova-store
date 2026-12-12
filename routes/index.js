// routes/index.js - Home, category listing, search results and static pages
const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const { listProducts } = require('../services/catalog');
const recommendation = require('../services/recommendation');
const { rules, validate } = require('../middleware/validators');

// HOME PAGE  ( / )
router.get('/', async (req, res, next) => {
  try {
    const { q = '', category = '', sort = 'newest', min = '', max = '', page = 1 } = req.query;
    const result = await listProducts({ q: q.trim(), category, sort, minPrice: min, maxPrice: max, page });

    // AI: personalized recommendations (collaborative filtering) for logged-in users
    let recommended = { method: null, products: [] };
    if (req.session.user && !q && !category) {
      recommended = await recommendation.forUser(req.session.user.id, 4);
    }
    res.render('pages/home', {
      title: 'Nova Store - Shop Smart',
      ...result, recommended,
      filters: { q, category, sort, min, max },
      searchQuery: q,
      baseUrl: '/'
    });
  } catch (err) { next(err); }
});

// CATEGORY LISTING PAGE  ( /category/:slug )
router.get('/category/:slug', async (req, res, next) => {
  try {
    const [[cat]] = await pool.execute('SELECT * FROM categories WHERE slug = ?', [req.params.slug]);
    if (!cat) return res.status(404).render('pages/404', { title: 'Category not found' });
    const { sort = 'newest', min = '', max = '', page = 1 } = req.query;
    const result = await listProducts({ category: cat.slug, sort, minPrice: min, maxPrice: max, page });
    res.render('pages/listing', {
      title: cat.name, heading: `${cat.icon || ''} ${cat.name}`, subheading: `${result.total} products in this category`,
      ...result, filters: { q: '', category: cat.slug, sort, min, max }, baseUrl: `/category/${cat.slug}`
    });
  } catch (err) { next(err); }
});

// SEARCH RESULTS PAGE  ( /search?q=... )
router.get('/search', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim().slice(0, 100);
    const { category = '', sort = 'newest', min = '', max = '', page = 1 } = req.query;
    const result = await listProducts({ q, category, sort, minPrice: min, maxPrice: max, page });
    res.render('pages/listing', {
      title: `Search: ${q}`, heading: q ? `Results for "${q}"` : 'All products',
      subheading: `${result.total} product(s) found`,
      ...result, filters: { q, category, sort, min, max }, searchQuery: q, baseUrl: '/search'
    });
  } catch (err) { next(err); }
});

// STATIC PAGES using the same EJS layout (partials)
router.get('/about', (req, res) => res.render('pages/about', { title: 'About Us' }));
router.get('/faq', (req, res) => res.render('pages/faq', { title: 'FAQ' }));
router.get('/contact', (req, res) => res.render('pages/contact', { title: 'Contact Us' }));

router.post('/contact', rules.contact, validate, async (req, res, next) => {
  try {
    const { name, email, message } = req.body;
    await pool.execute('INSERT INTO contact_messages (name, email, message) VALUES (?, ?, ?)', [name, email, message]);
    req.flash('success', 'Thank you! Your message has been sent. We will reply within 24 hours.');
    res.redirect('/contact');
  } catch (err) { next(err); }
});

module.exports = router;

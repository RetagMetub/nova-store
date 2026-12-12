// middleware/auth.js
// Authentication & Authorization middleware (session based + role based)
const pool = require('../config/db');

// Must be logged in (protects /cart, /checkout, /account, /orders, /wishlist ...)
function isLoggedIn(req, res, next) {
  if (req.session.user) return next();
  req.flash('error', 'Please log in first to continue.');
  // remember where the user wanted to go (only GET pages, never POST actions)
  req.session.returnTo = req.method === 'GET' ? req.originalUrl : (req.get('Referrer') || '/');
  return res.redirect('/login');
}

// Must be an admin (protects /admin/*)
function isAdmin(req, res, next) {
  if (req.session.user && req.session.user.role === 'admin') return next();
  if (!req.session.user) {
    req.flash('error', 'Please log in as admin.');
    return res.redirect('/login');
  }
  return res.status(403).render('pages/error', { title: 'Access denied', message: 'You do not have permission to view this page (admin only).' });
}

// Only for guests (logged-in users should not see /login or /register)
function isGuest(req, res, next) {
  if (!req.session.user) return next();
  return res.redirect('/');
}

// Variables available in every EJS view
async function setLocals(req, res, next) {
  try {
    res.locals.currentUser = req.session.user || null;
    res.locals.csrfToken = req.csrfToken();
    res.locals.success = req.flash('success');
    res.locals.error = req.flash('error');
    res.locals.info = req.flash('info');
    res.locals.old = req.session.old || {};
    delete req.session.old;
    res.locals.currentPath = req.path;
    res.locals.searchQuery = '';

    const [categories] = await pool.execute('SELECT id, name, slug, icon FROM categories ORDER BY name');
    res.locals.categories = categories;

    res.locals.cartCount = 0;
    res.locals.wishlistCount = 0;
    if (req.session.user) {
      const [[cart]] = await pool.execute('SELECT COALESCE(SUM(quantity),0) AS c FROM cart_items WHERE user_id = ?', [req.session.user.id]);
      const [[wish]] = await pool.execute('SELECT COUNT(*) AS c FROM wishlist WHERE user_id = ?', [req.session.user.id]);
      res.locals.cartCount = Number(cart.c);
      res.locals.wishlistCount = Number(wish.c);
    }
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = { isLoggedIn, isAdmin, isGuest, setLocals };

// =============================================================
//  Nova Store - server.js (application entry point)
//  Stack: Node.js + Express + MySQL (mysql2) + EJS
// =============================================================
require('dotenv').config({ quiet: true });
const path = require('path');
const express = require('express');
const session = require('express-session');
const MySQLStore = require('express-mysql-session')(session);
const cookieParser = require('cookie-parser');
const flash = require('connect-flash');
const csrf = require('csurf');
const helmet = require('helmet');

const pool = require('./config/db');
const { setLocals } = require('./middleware/auth');

const app = express();
const PORT = process.env.PORT || 3000;

// ---------- View engine (EJS) ----------
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// ---------- Security headers (Helmet + Content Security Policy) ----------
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'blob:'],
      connectSrc: ["'self'"],
      upgradeInsecureRequests: null   // allow plain http on localhost / LAN during the demo
    }
  }
}));

// ---------- Body parsing & static files ----------
app.use(express.urlencoded({ extended: false, limit: '100kb' }));
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, 'public')));

// ---------- Secure session management ----------
// Sessions are stored in MySQL, the cookie is HttpOnly, SameSite and expires after 2 hours.
const sessionStore = new MySQLStore({ createDatabaseTable: true, clearExpired: true }, pool);
app.use(session({
  name: 'nova.sid',
  secret: process.env.SESSION_SECRET,
  store: sessionStore,
  resave: false,
  saveUninitialized: false,
  rolling: true,
  cookie: {
    httpOnly: true,                       // JS in the browser cannot read the cookie (XSS protection)
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 1000 * 60 * 60 * 2            // session expiry: 2 hours of inactivity
    // Session settings: HttpOnly cookie, expires after 2 hours
  }
}));

app.use(flash());

// ---------- CSRF protection for every POST form ----------
// csurf reads the token from req.body._csrf, req.query._csrf or the "CSRF-Token" header (AJAX)
app.use(csrf());

// ---------- Shared template variables (user, cart count, categories, flash, csrf) ----------
app.use(setLocals);

// ---------- Routes ----------
app.use('/', require('./routes/index'));
app.use('/', require('./routes/auth'));
app.use('/', require('./routes/products'));
app.use('/cart', require('./routes/cart'));
app.use('/', require('./routes/checkout'));
app.use('/account', require('./routes/account'));
app.use('/orders', require('./routes/orders'));
app.use('/wishlist', require('./routes/wishlist'));
app.use('/admin', require('./routes/admin'));
app.use('/api', require('./routes/api'));

// default values so error pages can always render the layout
function ensureLocals(req, res) {
  const d = { currentUser: req.session && req.session.user || null, categories: [], cartCount: 0, wishlistCount: 0,
    success: [], error: [], info: [], old: {}, currentPath: req.path, searchQuery: '' };
  for (const k in d) if (res.locals[k] === undefined) res.locals[k] = d[k];
  if (res.locals.csrfToken === undefined) { try { res.locals.csrfToken = req.csrfToken(); } catch (e) { res.locals.csrfToken = ''; } }
}

// ---------- 404 ----------
app.use((req, res) => {
  ensureLocals(req, res);
  res.status(404).render('pages/404', { title: 'Page not found' });
});

// ---------- Error handler ----------
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  if (err.code === 'EBADCSRFTOKEN') {
    if (req.xhr || req.path.startsWith('/api')) return res.status(403).json({ error: 'Invalid CSRF token' });
    req.flash('error', 'Your form expired or is invalid. Please try again.');
    return res.redirect(req.get('Referrer') || '/');
  }
  if (err.code === 'LIMIT_FILE_SIZE' || err.message === 'ONLY_IMAGES') {
    req.flash('error', 'Images must be JPG/PNG/WEBP/GIF and smaller than 2MB.');
    return res.redirect(req.get('Referrer') || '/admin/products');
  }
  console.error(err);
  ensureLocals(req, res);
  res.status(500).render('pages/error', { title: 'Server error', message: 'Something went wrong on our side. Please try again later.' });
});

app.listen(PORT, () => console.log(`Nova Store running on http://localhost:${PORT}`));

// routes/auth.js - Register, Login, Logout, Forgot / Reset password
// Import required libraries for authentication and security
const express = require('express');
const router = express.Router();
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { rateLimit } = require('express-rate-limit');
const pool = require('../config/db');
const { isGuest } = require('../middleware/auth');
const { rules, validate } = require('../middleware/validators');
// Set the hashing strength to protect user passwords
const SALT_ROUNDS = 12; // bcrypt cost factor (guideline: at least 10)

// Rate limiting: max 5 failed login attempts per 15 minutes per IP (brute-force protection)
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  skipSuccessfulRequests: true,
  // a login is "successful" only if the user is now in the session (failed logins redirect too, so status code is not enough)
  requestWasSuccessful: (req) => !!(req.session && req.session.user),
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    req.flash('error', 'Too many login attempts. Please wait 15 minutes and try again.');
    res.redirect('/login');
  }
});
// Limit password reset requests to 5 attempts every 15 minutes
const forgotLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: 5, standardHeaders: true, legacyHeaders: false });

// ---------- REGISTER ----------

// Register: validate input, check email is unique, hash password with bcrypt, then log the user in
// Display the registration page for guest users
router.get('/register', isGuest, (req, res) => res.render('pages/register', { title: 'Create account' }));
// Validate user input, check email uniqueness, and hash the password
router.post('/register', isGuest, rules.register, validate, async (req, res, next) => {
  try {
    const { name, email, password, address, phone } = req.body;

    // Email uniqueness check
    const [exists] = await pool.execute('SELECT id FROM users WHERE email = ?', [email]);
    if (exists.length) {
      req.session.old = { name, email, address, phone };
      req.flash('error', 'This email is already registered. Please log in instead.');
      return res.redirect('/register');
    }

    const hash = await bcrypt.hash(password, SALT_ROUNDS);   // never store the plain password
    const [result] = await pool.execute(
      'INSERT INTO users (name, email, password_hash, phone, address) VALUES (?, ?, ?, ?, ?)',
      [name, email, hash, phone, address]);

    // log the user in right after registering (new session id prevents session fixation)
    req.session.regenerate(err => {
      if (err) return next(err);
      req.session.user = { id: result.insertId, name, email, role: 'customer' };
      req.flash('success', `Welcome to Nova Store, ${name}! 🎉 Use code WELCOME10 for 10% off your first order.`);
      req.session.save(() => res.redirect('/'));
    });
  } catch (err) { next(err); }
});

// ---------- LOGIN ----------
// Display the login page for guest users
router.get('/login', isGuest, (req, res) => res.render('pages/login', { title: 'Log in' }));
// Verify user credentials using bcrypt and create a new session
router.post('/login', isGuest, loginLimiter, rules.login, validate, async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const [[user]] = await pool.execute('SELECT * FROM users WHERE email = ?', [email]);
    const ok = user && await bcrypt.compare(password, user.password_hash);
    if (!ok) {
      req.session.old = { email };
      req.flash('error', 'Invalid email or password.');    // same message for both cases (no user enumeration)
      return res.redirect('/login');
    }
    const returnTo = req.session.returnTo;
    req.session.regenerate(err => {
      if (err) return next(err);
      req.session.user = { id: user.id, name: user.name, email: user.email, role: user.role };
      req.flash('success', `Welcome back, ${user.name}!`);
      const target = user.role === 'admin' && !returnTo ? '/admin' : (returnTo && returnTo.startsWith('/') ? returnTo : '/');
      req.session.save(() => res.redirect(target));
    });
  } catch (err) { next(err); }
});

// ---------- LOGOUT ----------
// Destroy the user session and clear the session cookie
router.post('/logout', (req, res) => {
  req.session.destroy(() => {
    res.clearCookie('nova.sid');
    res.redirect('/');
  });
});

// ---------- FORGOT PASSWORD ----------
// Display the forgot password page for guest users
router.get('/forgot-password', isGuest, (req, res) => res.render('pages/forgot', { title: 'Forgot password', resetLink: null }));
// Validate the email and process the password reset request
router.post('/forgot-password', isGuest, forgotLimiter, rules.forgot, validate, async (req, res, next) => {
  try {
    const { email } = req.body;
    const [[user]] = await pool.execute('SELECT id FROM users WHERE email = ?', [email]);
    let resetLink = null;
    if (user) {
      const token = crypto.randomBytes(32).toString('hex');                 // random secret token
      const tokenHash = crypto.createHash('sha256').update(token).digest('hex'); // only the hash is stored
      await pool.execute('UPDATE password_resets SET used = 1 WHERE user_id = ?', [user.id]);
      await pool.execute(
        'INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 30 MINUTE))',
        [user.id, tokenHash]);
      resetLink = `/reset-password/${token}`;
      console.log(`[DEMO EMAIL] Password reset link for ${email}: http://localhost:${process.env.PORT || 3000}${resetLink}`);
    }
    // In a real store the link is emailed. For the demo it is shown on the page.
    res.render('pages/forgot', {
      title: 'Forgot password',
      resetLink,
      info: ['If this email is registered, a reset link has been sent (valid for 30 minutes).']
    });
  } catch (err) { next(err); }
});
// Check if the password reset token is valid
async function findValidReset(token) {
  if (!/^[a-f0-9]{64}$/.test(token)) return null;
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const [[row]] = await pool.execute(
    'SELECT * FROM password_resets WHERE token_hash = ? AND used = 0 AND expires_at > NOW()', [tokenHash]);
  return row || null;
}
// Display the reset password page if the token is valid
router.get('/reset-password/:token', isGuest, async (req, res, next) => {
  try {
    const row = await findValidReset(req.params.token);
    if (!row) { req.flash('error', 'This reset link is invalid or has expired.'); return res.redirect('/forgot-password'); }
    res.render('pages/reset', { title: 'Reset password', token: req.params.token });
  } catch (err) { next(err); }
});
// Hash the new password, update the database, and mark the reset token as used
router.post('/reset-password/:token', isGuest, rules.reset, validate, async (req, res, next) => {
  try {
    const row = await findValidReset(req.params.token);
    if (!row) { req.flash('error', 'This reset link is invalid or has expired.'); return res.redirect('/forgot-password'); }
    const hash = await bcrypt.hash(req.body.password, SALT_ROUNDS);
    await pool.execute('UPDATE users SET password_hash = ? WHERE id = ?', [hash, row.user_id]);
    await pool.execute('UPDATE password_resets SET used = 1 WHERE id = ?', [row.id]);
    req.flash('success', 'Your password has been changed. Please log in.');
    res.redirect('/login');
  } catch (err) { next(err); }
});
// Export the authentication router for use in the main application
module.exports = router;

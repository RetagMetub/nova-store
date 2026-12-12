// middleware/validators.js
// Server-side input validation & sanitization using express-validator.
// (Client-side validation is done with HTML5 attributes + public/js/validation.js)
const { body, validationResult } = require('express-validator');

// Removes any HTML tags from text input (extra XSS protection on top of EJS <%= %> escaping)
const stripTags = v => String(v).replace(/<[^>]*>/g, '');

const passwordRule = (field = 'password') =>
  body(field)
    .isLength({ min: 8 }).withMessage('Password must be at least 8 characters.')
    .matches(/[A-Z]/).withMessage('Password must contain an uppercase letter.')
    .matches(/[a-z]/).withMessage('Password must contain a lowercase letter.')
    .matches(/[0-9]/).withMessage('Password must contain a number.');

const phoneRule = (field = 'phone') =>
  body(field).trim().matches(/^\+?[0-9]{9,15}$/).withMessage('Phone must be 9-15 digits (e.g. 0551234567).');

const rules = {
  register: [
    body('name').trim().isLength({ min: 3, max: 100 }).withMessage('Name must be 3-100 characters.').customSanitizer(stripTags),
    body('email').trim().isEmail().withMessage('Please enter a valid email.').normalizeEmail(),
    passwordRule(),
    body('confirmPassword').custom((v, { req }) => v === req.body.password).withMessage('Passwords do not match.'),
    body('address').trim().isLength({ min: 5, max: 255 }).withMessage('Address must be 5-255 characters.').customSanitizer(stripTags),
    phoneRule()
  ],
  login: [
    body('email').trim().isEmail().withMessage('Please enter a valid email.').normalizeEmail(),
    body('password').notEmpty().withMessage('Password is required.')
  ],
  profile: [
    body('name').trim().isLength({ min: 3, max: 100 }).withMessage('Name must be 3-100 characters.').customSanitizer(stripTags),
    body('address').trim().isLength({ min: 5, max: 255 }).withMessage('Address must be 5-255 characters.').customSanitizer(stripTags),
    phoneRule()
  ],
  changePassword: [
    body('currentPassword').notEmpty().withMessage('Current password is required.'),
    passwordRule('newPassword'),
    body('confirmPassword').custom((v, { req }) => v === req.body.newPassword).withMessage('Passwords do not match.')
  ],
  forgot: [
    body('email').trim().isEmail().withMessage('Please enter a valid email.').normalizeEmail()
  ],
  reset: [
    passwordRule(),
    body('confirmPassword').custom((v, { req }) => v === req.body.password).withMessage('Passwords do not match.')
  ],
  checkout: [
    body('shipping_name').trim().isLength({ min: 3, max: 100 }).withMessage('Full name is required.').customSanitizer(stripTags),
    phoneRule('shipping_phone'),
    body('shipping_address').trim().isLength({ min: 5, max: 255 }).withMessage('Shipping address is required.').customSanitizer(stripTags),
    body('shipping_city').trim().isLength({ min: 2, max: 80 }).withMessage('City is required.').customSanitizer(stripTags),
    body('payment_method').isIn(['cod', 'card_sim']).withMessage('Choose a valid payment method.')
  ],
  review: [
    body('rating').isInt({ min: 1, max: 5 }).withMessage('Rating must be between 1 and 5.').toInt(),
    body('comment').trim().customSanitizer(stripTags).isLength({ min: 3, max: 1000 }).withMessage('Review must be 3-1000 characters.')
  ],
  product: [
    body('name').trim().customSanitizer(stripTags).isLength({ min: 3, max: 150 }).withMessage('Product name must be 3-150 characters.'),
    body('summary').trim().customSanitizer(stripTags).isLength({ min: 5, max: 255 }).withMessage('Summary must be 5-255 characters.'),
    body('description').trim().customSanitizer(stripTags).isLength({ min: 10 }).withMessage('Description must be at least 10 characters.'),
    body('price').isFloat({ min: 0 }).withMessage('Price must be a positive number.').toFloat(),
    body('stock').isInt({ min: 0 }).withMessage('Stock must be a positive integer.').toInt(),
    body('category_id').isInt({ min: 1 }).withMessage('Choose a category.').toInt()
  ],
  coupon: [
    body('code').trim().toUpperCase().matches(/^[A-Z0-9]{3,30}$/).withMessage('Code: 3-30 letters/numbers.'),
    body('discount_type').isIn(['percent', 'fixed']).withMessage('Invalid discount type.'),
    body('discount_value').isFloat({ min: 1 }).withMessage('Discount value must be at least 1.').toFloat()
      .custom((v, { req }) => req.body.discount_type !== 'percent' || v <= 90).withMessage('Percent discount max is 90%.'),
    body('min_order').optional({ values: 'falsy' }).isFloat({ min: 0 }).withMessage('Minimum order must be positive.').toFloat(),
    body('expires_at').optional({ values: 'falsy' }).isISO8601().withMessage('Invalid expiry date.')
  ],
  contact: [
    body('name').trim().isLength({ min: 2, max: 100 }).withMessage('Name is required.'),
    body('email').trim().isEmail().withMessage('Please enter a valid email.').normalizeEmail(),
    body('message').trim().customSanitizer(stripTags).isLength({ min: 10, max: 2000 }).withMessage('Message must be 10-2000 characters.')
  ]
};

// Runs after the rules: if there are errors, flash them and go back with the old input.
function validate(req, res, next) {
  const errors = validationResult(req);
  if (errors.isEmpty()) return next();
  const old = { ...req.body };
  ['password', 'confirmPassword', 'currentPassword', 'newPassword', '_csrf'].forEach(k => delete old[k]);
  req.session.old = old;
  errors.array().forEach(e => req.flash('error', e.msg));
  return res.redirect(req.get('Referrer') || '/');
}

module.exports = { rules, validate };

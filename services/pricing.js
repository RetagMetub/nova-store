// services/pricing.js
// Cart totals, coupon logic and
// AI Feature (Moderate): Dynamic Discount Suggestion based on cart value and user history.
const pool = require('../config/db');

const SHIPPING_FEE = Number(process.env.SHIPPING_FEE || 25);
const FREE_SHIPPING_OVER = Number(process.env.FREE_SHIPPING_OVER || 500);

const round = n => Math.round(n * 100) / 100;

// Calculates how much a coupon saves for a given subtotal (or returns an error message)
function couponDiscount(coupon, subtotal) {
  if (!coupon || !coupon.is_active) return { ok: false, message: 'This coupon is not valid.' };
  if (coupon.expires_at && new Date(coupon.expires_at) < new Date(new Date().toDateString())) {
    return { ok: false, message: 'This coupon has expired.' };
  }
  if (subtotal < Number(coupon.min_order)) {
    return { ok: false, message: `This coupon needs a minimum order of ${Number(coupon.min_order).toFixed(2)} SAR.` };
  }
  const value = Number(coupon.discount_value);
  const discount = coupon.discount_type === 'percent' ? subtotal * (value / 100) : Math.min(value, subtotal);
  return { ok: true, discount: round(discount) };
}

async function findCoupon(code) {
  const [[coupon]] = await pool.execute('SELECT * FROM coupons WHERE code = ?', [String(code || '').trim().toUpperCase()]);
  return coupon || null;
}

// Loads the cart of a user and calculates subtotal, discount, shipping, total
async function getCartSummary(userId, couponCode) {
  const [items] = await pool.execute(
    `SELECT ci.id, ci.product_id, ci.quantity, p.name, p.price, p.stock,
            (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order LIMIT 1) AS image
     FROM cart_items ci JOIN products p ON p.id = ci.product_id
     WHERE ci.user_id = ? ORDER BY ci.added_at`, [userId]);

  items.forEach(i => { i.lineTotal = round(Number(i.price) * i.quantity); });
  const subtotal = round(items.reduce((s, i) => s + i.lineTotal, 0));

  let discount = 0, coupon = null, couponError = null;
  if (couponCode) {
    coupon = await findCoupon(couponCode);
    const r = couponDiscount(coupon, subtotal);
    if (r.ok) discount = r.discount; else { couponError = r.message; coupon = null; }
  }
  const afterDiscount = round(subtotal - discount);
  const shipping = items.length === 0 || afterDiscount >= FREE_SHIPPING_OVER ? 0 : SHIPPING_FEE;
  const total = round(afterDiscount + shipping);
  return { items, subtotal, discount, shipping, total, coupon, couponError, freeShippingOver: FREE_SHIPPING_OVER };
}

// Smart suggestions: looks at the cart value and the customer's order history
async function suggestDiscount(userId, summary) {
  const tips = [];
  const [[hist]] = await pool.execute(
    "SELECT COUNT(*) AS orders, COALESCE(SUM(total),0) AS spent FROM orders WHERE user_id = ? AND status <> 'cancelled'", [userId]);

  // 1) Find the coupon that gives the biggest saving for THIS cart
  const [coupons] = await pool.execute('SELECT * FROM coupons WHERE is_active = 1');
  let best = null;
  coupons.forEach(c => {
    if (c.code === 'WELCOME10' && hist.orders > 0) return;           // welcome coupon only for the first order
    const r = couponDiscount(c, summary.subtotal);
    if (r.ok && (!best || r.discount > best.discount)) best = { code: c.code, discount: r.discount };
  });
  if (best && (!summary.coupon || summary.coupon.code !== best.code) && best.discount > summary.discount) {
    tips.push({ type: 'coupon', code: best.code, text: `Use code ${best.code} to save ${best.discount.toFixed(2)} SAR on this order.` });
  }

  // 2) Close to a better coupon? tell the user how much more to add
  coupons.forEach(c => {
    const gap = Number(c.min_order) - summary.subtotal;
    if (gap > 0 && gap <= 300) {
      const r = couponDiscount(c, Number(c.min_order));
      if (r.ok && r.discount > (best ? best.discount : 0)) {
        tips.push({ type: 'upsell', text: `Add ${gap.toFixed(2)} SAR more to unlock ${c.code} (save ${r.discount.toFixed(2)} SAR).` });
      }
    }
  });

  // 3) Free shipping nudge
  const after = summary.subtotal - summary.discount;
  if (summary.shipping > 0 && FREE_SHIPPING_OVER - after <= 200) {
    tips.push({ type: 'shipping', text: `You are only ${(FREE_SHIPPING_OVER - after).toFixed(2)} SAR away from FREE shipping!` });
  }

  // 4) Loyal customer message
  if (hist.orders >= 3) tips.push({ type: 'loyal', text: `Thank you for being a loyal customer (${hist.orders} orders)!` });
  return tips;
}

module.exports = { getCartSummary, suggestDiscount, couponDiscount, findCoupon, round, SHIPPING_FEE, FREE_SHIPPING_OVER };

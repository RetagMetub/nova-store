// services/recommendation.js
// AI Features:
//  - (Easy)      Related products: same category
//  - (Moderate)  "Customers who bought this also bought": MySQL co-occurrence query
//  - (Difficult) Personalized recommendations: user-based Collaborative Filtering (user-product matrix + cosine similarity)
const pool = require('../config/db');

const CARD_FIELDS = `p.id, p.name, p.summary, p.price, p.stock, c.name AS category, c.slug AS category_slug,
  (SELECT url FROM product_images pi WHERE pi.product_id = p.id ORDER BY sort_order LIMIT 1) AS image,
  (SELECT ROUND(AVG(rating),1) FROM reviews r WHERE r.product_id = p.id) AS avg_rating`;

// 1) Related products (same category)
async function related(productId, categoryId, limit = 4) {
  const [rows] = await pool.query(
    `SELECT ${CARD_FIELDS} FROM products p JOIN categories c ON c.id = p.category_id
     WHERE p.category_id = ? AND p.id <> ? AND p.is_active = 1
     ORDER BY RAND() LIMIT ?`, [categoryId, productId, limit]);
  return rows;
}

// 2) Co-occurrence: find other products that appear in the SAME orders as this product
async function alsoBought(productId, limit = 4) {
  const [rows] = await pool.query(
    `SELECT ${CARD_FIELDS}, COUNT(DISTINCT b.order_id) AS times_together
     FROM order_items a
     JOIN order_items b ON b.order_id = a.order_id AND b.product_id <> a.product_id
     JOIN orders o ON o.id = a.order_id AND o.status <> 'cancelled'
     JOIN products p ON p.id = b.product_id AND p.is_active = 1
     JOIN categories c ON c.id = p.category_id
     WHERE a.product_id = ?
     GROUP BY p.id
     ORDER BY times_together DESC, p.name
     LIMIT ?`, [productId, limit]);
  return rows;
}

// 3) Collaborative filtering
//    Build a matrix: rows = users, columns = products, value = interest score
//    (purchase = 3 per unit up to 5, rating = rating-2, wishlist = 2).
//    Then find users similar to me (cosine similarity) and recommend
//    products they liked that I have not interacted with yet.
async function buildMatrix() {
  const matrix = {}; // matrix[userId][productId] = score
  const add = (u, p, s) => { matrix[u] = matrix[u] || {}; matrix[u][p] = (matrix[u][p] || 0) + s; };

  const [purchases] = await pool.query(
    `SELECT o.user_id, oi.product_id, SUM(oi.quantity) AS qty FROM orders o
     JOIN order_items oi ON oi.order_id = o.id WHERE o.status <> 'cancelled'
     GROUP BY o.user_id, oi.product_id`);
  purchases.forEach(r => add(r.user_id, r.product_id, Math.min(Number(r.qty), 5) * 3));

  const [ratings] = await pool.query('SELECT user_id, product_id, rating FROM reviews');
  ratings.forEach(r => add(r.user_id, r.product_id, r.rating - 2));

  const [wishes] = await pool.query('SELECT user_id, product_id FROM wishlist');
  wishes.forEach(r => add(r.user_id, r.product_id, 2));
  return matrix;
}

function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (const k in a) { na += a[k] * a[k]; if (b[k]) dot += a[k] * b[k]; }
  for (const k in b) nb += b[k] * b[k];
  return na && nb ? dot / (Math.sqrt(na) * Math.sqrt(nb)) : 0;
}

async function forUser(userId, limit = 4) {
  const matrix = await buildMatrix();
  const mine = matrix[userId] || {};
  const scores = {};

  if (Object.keys(mine).length) {
    for (const other in matrix) {
      if (Number(other) === Number(userId)) continue;
      const sim = cosine(mine, matrix[other]);
      if (sim <= 0) continue;
      for (const pid in matrix[other]) {
        if (mine[pid]) continue;                      // skip products I already know
        scores[pid] = (scores[pid] || 0) + sim * matrix[other][pid];
      }
    }
  }

  let ids = Object.entries(scores).sort((a, b) => b[1] - a[1]).slice(0, limit).map(e => Number(e[0]));
  let method = 'collaborative';

  // Cold start (new user / no similar users): fall back to best sellers
  if (ids.length < limit) {
    const [popular] = await pool.query(
      `SELECT oi.product_id, SUM(oi.quantity) AS sold FROM order_items oi
       GROUP BY oi.product_id ORDER BY sold DESC LIMIT 20`);
    popular.forEach(r => { if (ids.length < limit && !ids.includes(r.product_id) && !mine[r.product_id]) ids.push(r.product_id); });
    if (!Object.keys(scores).length) method = 'popular';
  }
  if (!ids.length) return { method, products: [] };

  const [rows] = await pool.query(
    `SELECT ${CARD_FIELDS} FROM products p JOIN categories c ON c.id = p.category_id
     WHERE p.id IN (?) AND p.is_active = 1`, [ids]);
  rows.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
  return { method, products: rows };
}

module.exports = { related, alsoBought, forUser, cosine, CARD_FIELDS };

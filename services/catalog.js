// services/catalog.js
// Product listing with search, category filter, price filter, sorting and pagination.
// The SQL is built ONLY from fixed strings; all user values go into ? placeholders.
const pool = require('../config/db');
const { CARD_FIELDS } = require('./recommendation');

const SORTS = {
  newest: 'p.created_at DESC, p.id DESC',
  price_asc: 'p.price ASC',
  price_desc: 'p.price DESC',
  rating: 'avg_rating IS NULL, avg_rating DESC',
  name: 'p.name ASC'
};

async function listProducts({ q, category, sort, minPrice, maxPrice, page = 1, perPage = 12 }) {
  const where = ['p.is_active = 1'];
  const params = [];
  if (q) {
    where.push('(p.name LIKE ? OR p.summary LIKE ? OR p.description LIKE ?)');
    const like = `%${q}%`;
    params.push(like, like, like);
  }
  if (category) { where.push('c.slug = ?'); params.push(category); }
  if (minPrice !== undefined && minPrice !== '' && !isNaN(minPrice)) { where.push('p.price >= ?'); params.push(Number(minPrice)); }
  if (maxPrice !== undefined && maxPrice !== '' && !isNaN(maxPrice)) { where.push('p.price <= ?'); params.push(Number(maxPrice)); }

  const orderBy = SORTS[sort] || SORTS.newest;             // whitelist -> no injection through "sort"
  const whereSql = where.join(' AND ');

  const [[{ total }]] = await pool.query(
    `SELECT COUNT(*) AS total FROM products p JOIN categories c ON c.id = p.category_id WHERE ${whereSql}`, params);

  const pages = Math.max(1, Math.ceil(total / perPage));
  const current = Math.min(Math.max(1, parseInt(page, 10) || 1), pages);
  const [products] = await pool.query(
    `SELECT ${CARD_FIELDS} FROM products p JOIN categories c ON c.id = p.category_id
     WHERE ${whereSql} ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
    [...params, perPage, (current - 1) * perPage]);

  return { products, total, pages, page: current };
}

module.exports = { listProducts, SORTS };

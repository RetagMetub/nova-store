// services/stockPredictor.js
// AI Feature (Difficult): Predictive Stock Management.
// Uses the sales history of the last 30 days to calculate the average daily sales
// of each product and predicts how many days are left until it goes out of stock.
const pool = require('../config/db');

async function predict(days = 30) {
  const [rows] = await pool.query(
    `SELECT p.id, p.name, p.stock,
            COALESCE(SUM(CASE WHEN o.created_at >= NOW() - INTERVAL ? DAY THEN oi.quantity END), 0) AS sold_period
     FROM products p
     LEFT JOIN order_items oi ON oi.product_id = p.id
     LEFT JOIN orders o ON o.id = oi.order_id AND o.status <> 'cancelled'
     WHERE p.is_active = 1
     GROUP BY p.id`, [days]);

  return rows.map(r => {
    const dailyRate = Number(r.sold_period) / days;                  // average units sold per day
    const daysLeft = dailyRate > 0 ? Math.floor(r.stock / dailyRate) : null;
    let status = 'healthy';
    if (r.stock === 0) status = 'out';
    else if (daysLeft !== null && daysLeft <= 7) status = 'critical';
    else if ((daysLeft !== null && daysLeft <= 21) || r.stock <= 5) status = 'warning';
    // suggested re-order quantity = enough for the next 30 days + 20% safety stock
    const reorder = dailyRate > 0 ? Math.max(0, Math.ceil(dailyRate * 30 * 1.2) - r.stock) : (r.stock <= 5 ? 10 : 0);
    return {
      id: r.id, name: r.name, stock: r.stock, sold: Number(r.sold_period),
      dailyRate: Number(dailyRate.toFixed(2)), daysLeft, status, reorder,
      stockoutDate: daysLeft !== null ? new Date(Date.now() + daysLeft * 86400000).toISOString().slice(0, 10) : null
    };
  }).sort((a, b) => {
    const order = { out: 0, critical: 1, warning: 2, healthy: 3 };
    return order[a.status] - order[b.status] || (a.daysLeft ?? 9999) - (b.daysLeft ?? 9999);
  });
}

module.exports = { predict };

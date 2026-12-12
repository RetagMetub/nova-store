// services/fraud.js
// AI Feature (Difficult): Fraud Detection on orders (rule-based scoring with thresholds).
// Every rule adds points. score >= 50 -> HIGH risk (admin must review), 25-49 -> MEDIUM.
const pool = require('../config/db');

async function evaluate({ userId, total, items, shippingName, accountName }) {
  const flags = [];
  let score = 0;
  const hit = (points, reason) => { score += points; flags.push(reason); };

  // Rule 1: very large order value
  if (total > 5000) hit(30, 'Very high order value');
  else if (total > 2500) hit(15, 'High order value');

  // Rule 2: unusually large quantity of one item (reselling / card testing)
  if (items.some(i => i.quantity >= 5)) hit(20, 'Large quantity of a single item');

  // Rule 3: brand new account placing a big order
  const [[user]] = await pool.execute('SELECT TIMESTAMPDIFF(HOUR, created_at, NOW()) AS age FROM users WHERE id = ?', [userId]);
  if (user && user.age < 24 && total > 1000) hit(25, 'New account (<24h) with large order');

  // Rule 4: many orders in a short time (velocity check)
  const [[recent]] = await pool.execute(
    'SELECT COUNT(*) AS c FROM orders WHERE user_id = ? AND created_at >= NOW() - INTERVAL 1 HOUR', [userId]);
  if (recent.c >= 3) hit(30, `${recent.c} orders in the last hour`);

  // Rule 5: order is far above this customer's normal spending (3x average)
  const [[hist]] = await pool.execute(
    "SELECT AVG(total) AS avgTotal, COUNT(*) AS n FROM orders WHERE user_id = ? AND status <> 'cancelled'", [userId]);
  if (hist.n >= 2 && total > 3 * Number(hist.avgTotal)) hit(15, 'Order is 3x above customer average');

  // Rule 6: shipping name different from account name
  if (shippingName && accountName && shippingName.trim().toLowerCase() !== accountName.trim().toLowerCase()) {
    hit(10, 'Shipping name differs from account name');
  }

  const level = score >= 50 ? 'high' : score >= 25 ? 'medium' : 'low';
  return { score: Math.min(score, 100), level, flags };
}

const levelOf = score => (score >= 50 ? 'high' : score >= 25 ? 'medium' : 'low');

module.exports = { evaluate, levelOf };

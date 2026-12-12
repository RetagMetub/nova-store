// routes/api.js - JSON endpoints used by AJAX in the browser
const express = require('express');
const router = express.Router();
const pool = require('../config/db');
const chatbot = require('../services/chatbot');

// AI (Easy): Smart Search Autocomplete - LIKE query, called with fetch() while typing
router.get('/suggest', async (req, res, next) => {
  try {
    const q = String(req.query.q || '').trim().slice(0, 50);
    if (q.length < 2) return res.json([]);
    const [rows] = await pool.execute(
      `SELECT p.id, p.name, p.price, c.name AS category,
         (SELECT url FROM product_images WHERE product_id = p.id ORDER BY sort_order LIMIT 1) AS image
       FROM products p JOIN categories c ON c.id = p.category_id
       WHERE p.is_active = 1 AND (p.name LIKE ? OR p.summary LIKE ? OR c.name LIKE ?)
       ORDER BY (p.name LIKE ?) DESC, p.name LIMIT 6`,
      [`%${q}%`, `%${q}%`, `%${q}%`, `${q}%`]);
    res.json(rows);
  } catch (err) { next(err); }
});

// AI: Customer support chatbot (POST, protected by CSRF header)
router.post('/chat', async (req, res, next) => {
  try {
    res.json(await chatbot.reply(req.body.message));
  } catch (err) { next(err); }
});

module.exports = router;

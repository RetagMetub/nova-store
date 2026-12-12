// scripts/init-db.js
// Creates the database from database/schema.sql and inserts demo data:
// users (with bcrypt hashed passwords), product images, orders and reviews.
// Run:  npm run db:init
require('dotenv').config({ quiet: true });
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const sentiment = require('../services/sentiment');

(async () => {
  const conn = await mysql.createConnection({
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    multipleStatements: true
  });

  console.log('1) Creating database and tables from schema.sql ...');
  let sql = fs.readFileSync(path.join(__dirname, '..', 'database', 'schema.sql'), 'utf8');
  const dbName = process.env.DB_NAME || 'nova_store';
  sql = sql.replace(/nova_store/g, dbName);
  await conn.query(sql);
  await conn.query(`USE \`${dbName}\``);

  console.log('2) Adding product images ...');
  const [products] = await conn.query('SELECT id FROM products ORDER BY id');
  for (const p of products) {
    for (let j = 1; j <= 3; j++) {
      await conn.execute('INSERT INTO product_images (product_id, url, sort_order) VALUES (?, ?, ?)',
        [p.id, `/images/products/p${p.id}_${j}.svg`, j - 1]);
    }
  }

  console.log('3) Creating users (bcrypt, 12 salt rounds) ...');
  const users = [
    ['Admin Nova', 'admin@novastore.sa', 'Admin@123', '0500000000', 'Riyadh, King Fahd Rd', 'admin', 120],
    ['Sara Alqahtani', 'sara@example.com', 'User@1234', '0551234567', 'Riyadh, Al Olaya St 12', 'customer', 90],
    ['Mohammed Alharbi', 'mohammed@example.com', 'User@1234', '0559876543', 'Jeddah, Tahlia St 5', 'customer', 80],
    ['Noura Alotaibi', 'noura@example.com', 'User@1234', '0561112233', 'Dammam, Corniche Rd 8', 'customer', 70],
    ['Khalid Alshehri', 'khalid@example.com', 'User@1234', '0543334455', 'Riyadh, Al Malqa 3', 'customer', 60],
    ['Reem Aldosari', 'reem@example.com', 'User@1234', '0537778899', 'Khobar, Prince Turki St', 'customer', 50],
    ['Faisal Alenezi', 'faisal@example.com', 'User@1234', '0525556677', 'Makkah, Al Aziziyah', 'customer', 40]
  ];
  const ids = {};
  for (const [name, email, pass, phone, address, role, daysAgo] of users) {
    const hash = await bcrypt.hash(pass, 12);
    const [r] = await conn.execute(
      'INSERT INTO users (name, email, password_hash, phone, address, role, created_at) VALUES (?, ?, ?, ?, ?, ?, NOW() - INTERVAL ? DAY)',
      [name, email, hash, phone, address, role, daysAgo]);
    ids[email.split('@')[0]] = r.insertId;
  }

  console.log('4) Creating demo orders (sales history for AI features) ...');
  // [user, daysAgo, status, [[productId, qty], ...]]
  const orders = [
    ['sara', 28, 'delivered', [[1, 1], [3, 1], [5, 1]]],
    ['sara', 15, 'delivered', [[2, 1], [18, 2]]],
    ['sara', 4, 'shipped', [[22, 2], [23, 1]]],
    ['mohammed', 26, 'delivered', [[1, 1], [3, 1]]],
    ['mohammed', 12, 'delivered', [[4, 1], [5, 1]]],
    ['mohammed', 2, 'processing', [[6, 1], [3, 1]]],
    ['noura', 22, 'delivered', [[15, 1], [18, 1], [20, 1]]],
    ['noura', 9, 'delivered', [[11, 1], [14, 2]]],
    ['noura', 1, 'pending', [[13, 1], [12, 1]]],
    ['khalid', 20, 'delivered', [[4, 1], [5, 1], [1, 1]]],
    ['khalid', 7, 'delivered', [[19, 1], [21, 1]]],
    ['khalid', 3, 'shipped', [[16, 1], [15, 1], [18, 1]]],
    ['reem', 18, 'delivered', [[9, 1], [7, 2], [8, 1]]],
    ['reem', 6, 'delivered', [[22, 1], [24, 1]]],
    ['reem', 0, 'pending', [[10, 2], [9, 1]]],
    ['faisal', 14, 'delivered', [[19, 1], [20, 1], [21, 1]]],
    ['faisal', 5, 'delivered', [[17, 2], [18, 1], [15, 1]]],
    ['faisal', 1, 'processing', [[1, 1], [5, 1], [4, 1]]],
    ['sara', 10, 'delivered', [[4, 1], [1, 1]]],
    ['mohammed', 8, 'cancelled', [[6, 1]]]
  ];
  const [prices] = await conn.query('SELECT id, price FROM products');
  const priceOf = id => Number(prices.find(p => p.id === id).price);
  for (const [u, daysAgo, status, items] of orders) {
    const subtotal = items.reduce((s, [pid, q]) => s + priceOf(pid) * q, 0);
    const shipping = subtotal >= 500 ? 0 : 25;
    const [[user]] = await conn.execute('SELECT name, phone, address FROM users WHERE id = ?', [ids[u]]);
    const [r] = await conn.execute(
      `INSERT INTO orders (user_id, subtotal, discount, shipping_fee, total, shipping_name, shipping_phone, shipping_address,
        shipping_city, payment_method, status, created_at)
       VALUES (?, ?, 0, ?, ?, ?, ?, ?, ?, 'cod', ?, NOW() - INTERVAL ? DAY - INTERVAL ? HOUR)`,
      [ids[u], subtotal, shipping, subtotal + shipping, user.name, user.phone, user.address,
        user.address.split(',')[0], status, daysAgo, Math.floor(Math.random() * 10)]);
    for (const [pid, q] of items) {
      await conn.execute('INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES (?, ?, ?, ?)',
        [r.insertId, pid, q, priceOf(pid)]);
    }
  }
  // one suspicious order to demo fraud detection
  const [fr] = await conn.execute(
    `INSERT INTO orders (user_id, subtotal, discount, shipping_fee, total, shipping_name, shipping_phone, shipping_address,
      shipping_city, payment_method, status, fraud_score, fraud_flags)
     VALUES (?, 5394, 0, 0, 5394, 'Unknown Person', '0599999999', 'Hotel room 302', 'Riyadh', 'cod', 'pending', 60,
     'Very high order value; Large quantity of a single item; Shipping name differs from account name')`, [ids.faisal]);
  await conn.execute('INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES (?, 6, 6, 899)', [fr.insertId]);

  console.log('5) Adding reviews (with AI sentiment analysis) ...');
  const reviews = [
    ['sara', 1, 5, 'Amazing sound quality and the noise cancelling is excellent. Highly recommend!'],
    ['mohammed', 1, 4, 'Very comfortable and great battery, but a bit expensive.'],
    ['khalid', 1, 5, 'Best headphones I have ever owned. Love them.'],
    ['sara', 3, 4, 'Good speaker with nice bass, perfect for trips.'],
    ['mohammed', 3, 2, 'The sound is ok but the bluetooth connection is slow and it disconnects. Disappointed.'],
    ['mohammed', 4, 5, 'Fantastic keyboard, the switches feel great and the RGB is beautiful.'],
    ['khalid', 5, 4, 'Light and fast mouse, works perfectly for gaming.'],
    ['noura', 15, 5, 'Great mat, not slippery at all. Very happy with it.'],
    ['noura', 18, 3, 'It keeps water cold, nothing special.'],
    ['noura', 11, 5, 'Excellent coffee maker, easy to use and the coffee tastes great.'],
    ['reem', 9, 4, 'Comfortable sneakers and they look nice.'],
    ['reem', 22, 1, 'Terrible, it caused irritation on my skin. Bad product, I want a refund.'],
    ['sara', 22, 4, 'Nice serum, my skin looks brighter.'],
    ['faisal', 19, 5, 'A wonderful book every developer should read. Brilliant.'],
    ['khalid', 21, 4, 'Useful patterns and clear examples.'],
    ['faisal', 17, 5, 'Good quality ball, perfect for matches.']
  ];
  for (const [u, pid, rating, comment] of reviews) {
    const s = sentiment.analyze(comment);
    await conn.execute(
      'INSERT INTO reviews (product_id, user_id, rating, comment, sentiment_score, sentiment_label) VALUES (?, ?, ?, ?, ?, ?)',
      [pid, ids[u], rating, comment, s.score, s.label]);
  }

  await conn.execute('INSERT INTO wishlist (user_id, product_id) VALUES (?, 2), (?, 6), (?, 23)', [ids.sara, ids.sara, ids.noura]);
  await conn.execute("INSERT INTO contact_messages (name, email, message) VALUES ('Ahmed', 'ahmed@example.com', 'Do you deliver to Abha? I want to order the air fryer.')");

  await conn.end();
  console.log('\n✅ Database is ready!');
  console.log('   Admin    : admin@novastore.sa / Admin@123');
  console.log('   Customer : sara@example.com   / User@1234');
})().catch(err => { console.error('❌ Database init failed:', err.message); process.exit(1); });

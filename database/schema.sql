-- =============================================================
--  Nova Store - E-Commerce Database Schema (MySQL 8 / MariaDB 10+)
--  Normalized design (3NF) - 13 tables
-- =============================================================
DROP DATABASE IF EXISTS nova_store;
CREATE DATABASE nova_store CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE nova_store;

-- 1) USERS ------------------------------------------------------
CREATE TABLE users (
  id            INT AUTO_INCREMENT PRIMARY KEY,
  name          VARCHAR(100)  NOT NULL,
  email         VARCHAR(150)  NOT NULL UNIQUE,
  password_hash VARCHAR(255)  NOT NULL,
  phone         VARCHAR(20)   NOT NULL,
  address       VARCHAR(255)  NOT NULL,
  role          ENUM('customer','admin') NOT NULL DEFAULT 'customer',
  created_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 2) CATEGORIES -------------------------------------------------
CREATE TABLE categories (
  id    INT AUTO_INCREMENT PRIMARY KEY,
  name  VARCHAR(80)  NOT NULL UNIQUE,
  slug  VARCHAR(80)  NOT NULL UNIQUE,
  icon  VARCHAR(10)  NULL
) ENGINE=InnoDB;

-- 3) PRODUCTS ---------------------------------------------------
CREATE TABLE products (
  id           INT AUTO_INCREMENT PRIMARY KEY,
  category_id  INT NOT NULL,
  name         VARCHAR(150) NOT NULL,
  summary      VARCHAR(255) NOT NULL,
  description  TEXT NOT NULL,
  price        DECIMAL(10,2) NOT NULL CHECK (price >= 0),
  stock        INT NOT NULL DEFAULT 0 CHECK (stock >= 0),
  is_active    TINYINT(1) NOT NULL DEFAULT 1,
  created_at   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_products_category FOREIGN KEY (category_id) REFERENCES categories(id) ON DELETE RESTRICT,
  INDEX idx_products_name (name),
  INDEX idx_products_category (category_id)
) ENGINE=InnoDB;

-- 4) PRODUCT IMAGES (one product -> many images) ---------------
CREATE TABLE product_images (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  product_id  INT NOT NULL,
  url         VARCHAR(255) NOT NULL,
  sort_order  INT NOT NULL DEFAULT 0,
  CONSTRAINT fk_images_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 5) REVIEWS (with AI sentiment score) -------------------------
CREATE TABLE reviews (
  id               INT AUTO_INCREMENT PRIMARY KEY,
  product_id       INT NOT NULL,
  user_id          INT NOT NULL,
  rating           TINYINT NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment          TEXT NOT NULL,
  sentiment_score  INT NOT NULL DEFAULT 0,
  sentiment_label  ENUM('positive','neutral','negative') NOT NULL DEFAULT 'neutral',
  created_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_reviews_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  CONSTRAINT fk_reviews_user    FOREIGN KEY (user_id)    REFERENCES users(id)    ON DELETE CASCADE,
  UNIQUE KEY uq_review_user_product (user_id, product_id)
) ENGINE=InnoDB;

-- 6) CART ITEMS -------------------------------------------------
CREATE TABLE cart_items (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT NOT NULL,
  product_id  INT NOT NULL,
  quantity    INT NOT NULL DEFAULT 1 CHECK (quantity > 0),
  added_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_cart_user    FOREIGN KEY (user_id)    REFERENCES users(id)    ON DELETE CASCADE,
  CONSTRAINT fk_cart_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  UNIQUE KEY uq_cart_user_product (user_id, product_id)
) ENGINE=InnoDB;

-- 7) WISHLIST ---------------------------------------------------
CREATE TABLE wishlist (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT NOT NULL,
  product_id  INT NOT NULL,
  added_at    TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_wish_user    FOREIGN KEY (user_id)    REFERENCES users(id)    ON DELETE CASCADE,
  CONSTRAINT fk_wish_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE CASCADE,
  UNIQUE KEY uq_wish_user_product (user_id, product_id)
) ENGINE=InnoDB;

-- 8) COUPONS ----------------------------------------------------
CREATE TABLE coupons (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  code            VARCHAR(30) NOT NULL UNIQUE,
  discount_type   ENUM('percent','fixed') NOT NULL,
  discount_value  DECIMAL(10,2) NOT NULL,
  min_order       DECIMAL(10,2) NOT NULL DEFAULT 0,
  expires_at      DATE NULL,
  is_active       TINYINT(1) NOT NULL DEFAULT 1
) ENGINE=InnoDB;

-- 9) ORDERS -----------------------------------------------------
CREATE TABLE orders (
  id               INT AUTO_INCREMENT PRIMARY KEY,
  user_id          INT NOT NULL,
  coupon_id        INT NULL,
  subtotal         DECIMAL(10,2) NOT NULL,
  discount         DECIMAL(10,2) NOT NULL DEFAULT 0,
  shipping_fee     DECIMAL(10,2) NOT NULL DEFAULT 0,
  total            DECIMAL(10,2) NOT NULL,
  shipping_name    VARCHAR(100) NOT NULL,
  shipping_phone   VARCHAR(20)  NOT NULL,
  shipping_address VARCHAR(255) NOT NULL,
  shipping_city    VARCHAR(80)  NOT NULL,
  payment_method   ENUM('cod','card_sim') NOT NULL DEFAULT 'cod',
  status           ENUM('pending','processing','shipped','delivered','cancelled') NOT NULL DEFAULT 'pending',
  fraud_score      INT NOT NULL DEFAULT 0,
  fraud_flags      VARCHAR(255) NULL,
  created_at       TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_orders_user   FOREIGN KEY (user_id)   REFERENCES users(id)   ON DELETE CASCADE,
  CONSTRAINT fk_orders_coupon FOREIGN KEY (coupon_id) REFERENCES coupons(id) ON DELETE SET NULL,
  INDEX idx_orders_user (user_id)
) ENGINE=InnoDB;

-- 10) ORDER ITEMS (price snapshot at time of purchase) ---------
CREATE TABLE order_items (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  order_id    INT NOT NULL,
  product_id  INT NOT NULL,
  quantity    INT NOT NULL CHECK (quantity > 0),
  unit_price  DECIMAL(10,2) NOT NULL,
  CONSTRAINT fk_items_order   FOREIGN KEY (order_id)   REFERENCES orders(id)   ON DELETE CASCADE,
  CONSTRAINT fk_items_product FOREIGN KEY (product_id) REFERENCES products(id) ON DELETE RESTRICT,
  INDEX idx_items_product (product_id)
) ENGINE=InnoDB;

-- 11) PASSWORD RESETS ------------------------------------------
CREATE TABLE password_resets (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  user_id     INT NOT NULL,
  token_hash  VARCHAR(255) NOT NULL,
  expires_at  DATETIME NOT NULL,
  used        TINYINT(1) NOT NULL DEFAULT 0,
  CONSTRAINT fk_reset_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 12) CONTACT MESSAGES -----------------------------------------
CREATE TABLE contact_messages (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  name        VARCHAR(100) NOT NULL,
  email       VARCHAR(150) NOT NULL,
  message     TEXT NOT NULL,
  created_at  TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 13) SESSIONS (used by express-mysql-session for secure server-side sessions)
CREATE TABLE sessions (
  session_id  VARCHAR(128) COLLATE utf8mb4_bin NOT NULL PRIMARY KEY,
  expires     INT UNSIGNED NOT NULL,
  data        MEDIUMTEXT COLLATE utf8mb4_bin
) ENGINE=InnoDB;

-- =============================================================
--  SEED DATA (users are created by scripts/seed.js so passwords
--  are hashed with bcrypt - never stored as plain text)
-- =============================================================
INSERT INTO categories (name, slug, icon) VALUES
 ('Electronics','electronics','💻'),
 ('Fashion','fashion','👕'),
 ('Home & Kitchen','home-kitchen','🏠'),
 ('Sports','sports','⚽'),
 ('Books','books','📚'),
 ('Beauty','beauty','💄');

INSERT INTO products (category_id, name, summary, description, price, stock) VALUES
 (1,'Wireless Noise-Cancelling Headphones','Over-ear, 40h battery, active noise cancelling','Immerse yourself in music with premium over-ear headphones. Active noise cancelling blocks outside sound, 40-hour battery life, fast USB-C charging and a soft memory-foam headband for all-day comfort.',349.00,25),
 (1,'Smart Watch Series 5','Heart-rate, GPS, sleep tracking, 7-day battery','Track workouts, heart rate, sleep and steps. Built-in GPS, water resistance up to 50m, AMOLED always-on display and up to 7 days of battery life.',599.00,18),
 (1,'Bluetooth Portable Speaker','Waterproof IPX7 speaker with deep bass','Compact waterproof speaker with 360° sound, deep bass and 12 hours of playtime. Perfect for the beach, trips and parties.',189.00,40),
 (1,'Mechanical Gaming Keyboard','RGB backlit, hot-swappable switches','Full-size mechanical keyboard with per-key RGB lighting, hot-swappable switches, aluminium frame and detachable USB-C cable.',279.00,4),
 (1,'Wireless Gaming Mouse','16000 DPI, ultra-light 63g','Ultra-lightweight wireless mouse with a precise 16000 DPI sensor, 70-hour battery and six programmable buttons.',159.00,30),
 (1,'4K Action Camera','4K60 video, image stabilization, waterproof','Capture adventures in 4K at 60fps with electronic image stabilization, waterproof case to 30m and a front selfie screen.',899.00,10),
 (2,'Classic Cotton T-Shirt','100% organic cotton, regular fit','Soft and breathable everyday T-shirt made from 100% organic cotton. Pre-shrunk fabric and reinforced seams.',59.00,120),
 (2,'Slim Fit Denim Jeans','Stretch denim, five pockets','Comfortable slim-fit jeans made from stretch denim that keeps its shape all day long.',149.00,60),
 (2,'Leather Running Sneakers','Lightweight sneakers with cushioned sole','Lightweight running sneakers with breathable mesh, leather details and a cushioned sole for daily comfort.',329.00,35),
 (2,'Waterproof Winter Jacket','Insulated hooded jacket, wind resistant','Stay warm with this insulated waterproof jacket. Adjustable hood, wind-resistant shell and inner pockets.',399.00,3),
 (3,'Stainless Steel Coffee Maker','12-cup programmable drip coffee maker','Brew up to 12 cups with programmable timer, keep-warm plate and reusable filter. Stainless steel body.',259.00,22),
 (3,'Non-Stick Cookware Set (10 pcs)','Granite coating, induction compatible','Ten-piece cookware set with granite non-stick coating, cool-touch handles, suitable for all stoves including induction.',449.00,15),
 (3,'Air Fryer XL 5.5L','Oil-free cooking, 8 presets','Cook crispy food with up to 85% less oil. 5.5L basket, digital touch panel and 8 cooking presets.',379.00,28),
 (3,'Scented Soy Candle Set','3 candles, vanilla, lavender, oud','Hand-poured soy wax candles in vanilla, lavender and oud scents. 40 hours burn time each.',89.00,70),
 (4,'Yoga Mat Pro 6mm','Non-slip, eco-friendly TPE','Eco-friendly non-slip yoga mat, 6mm thick for joint support, with carrying strap.',119.00,50),
 (4,'Adjustable Dumbbells 20kg','Quick-change weight, space saving','Adjustable dumbbell set from 2 to 20kg with a quick-lock dial system. Replaces 10 pairs of weights.',549.00,8),
 (4,'Professional Football','Size 5, match quality','FIFA quality size 5 football with thermally bonded panels for accurate flight and touch.',129.00,45),
 (4,'Insulated Sports Water Bottle','1L stainless steel, keeps cold 24h','Double-wall insulated bottle that keeps drinks cold for 24 hours and hot for 12 hours. Leak-proof lid.',79.00,90),
 (5,'Clean Code (Paperback)','A handbook of agile software craftsmanship','The classic book about writing clean, readable and maintainable code. A must-read for every developer.',139.00,20),
 (5,'Atomic Habits','Build good habits and break bad ones','A practical guide to building good habits, breaking bad ones and getting 1% better every day.',89.00,55),
 (5,'Node.js Design Patterns','Build modular and scalable server apps','Learn to build scalable Node.js applications using proven design patterns, streams and async techniques.',189.00,12),
 (6,'Vitamin C Face Serum','Brightening serum, 30ml','Brightening vitamin C serum with hyaluronic acid that evens skin tone and boosts hydration.',119.00,65),
 (6,'Oud Perfume 100ml','Long-lasting oriental fragrance','A luxurious long-lasting oriental fragrance with notes of oud, amber and rose.',459.00,14),
 (6,'Hair Dryer Ionic 2200W','Fast drying with ionic technology','Powerful 2200W hair dryer with ionic technology for frizz-free results, 3 heat settings and cool shot.',219.00,26);

INSERT INTO coupons (code, discount_type, discount_value, min_order, expires_at) VALUES
 ('WELCOME10','percent',10,0,'2027-12-31'),
 ('SAVE50','fixed',50,300,'2027-12-31'),
 ('NOVA20','percent',20,1000,'2027-12-31');

# 🛍️ Nova Store — E-Commerce Website (ITAP 4371)

A complete online store built with **Node.js, Express.js, MySQL and EJS**.
It includes every mandatory page, 12+ additional pages, 11 AI features and 8 security features.

| | |
|---|---|
| **Tech stack** | Node.js 18+, Express 4, MySQL 8 / MariaDB 10+, EJS, HTML/CSS/JS |
| **Admin login** | `admin@novastore.sa` / `Admin@123` |
| **Customer login** | `sara@example.com` / `User@1234` |
| **Coupons** | `WELCOME10` (10% first order), `SAVE50` (50 SAR off ≥ 300), `NOVA20` (20% off ≥ 1000) |

---

## 🚀 How to run

1. **Install** [Node.js](https://nodejs.org) (v18 or newer) and **MySQL** (or XAMPP / MariaDB).
2. Open a terminal inside the project folder and install the packages:
   ```bash
   npm install
   ```
3. Copy `.env.example` to `.env` and put your MySQL user/password:
   ```env
   DB_USER=root
   DB_PASSWORD=your_mysql_password
   SESSION_SECRET=any_long_random_text
   ```
4. Create the database, tables and demo data (users get bcrypt-hashed passwords):
   ```bash
   npm run db:init
   ```
   > Alternative: import `database/schema.sql` in phpMyAdmin / MySQL Workbench — but then run
   > `npm run db:init` anyway to create the users and demo orders, because passwords must be hashed by bcrypt.
5. Start the server:
   ```bash
   npm start        # or: npm run dev  (auto-restart with nodemon)
   ```
6. Open **http://localhost:3000**

---

## 📁 Project structure

```
nova-store/
├── server.js              # entry point: middleware, security, routes, error handling
├── config/db.js           # MySQL connection pool (mysql2/promise)
├── .env.example           # environment variables template (secrets are NOT in the code)
├── middleware/
│   ├── auth.js            # isLoggedIn, isAdmin, isGuest, setLocals
│   └── validators.js      # express-validator rules (server-side validation)
├── routes/                # one file per feature
│   ├── index.js           # home, category, search, about, faq, contact
│   ├── auth.js            # register, login, logout, forgot/reset password
│   ├── products.js        # product details + reviews
│   ├── cart.js            # shopping cart
│   ├── checkout.js        # checkout, coupons, place order, success page
│   ├── account.js         # profile & password
│   ├── orders.js          # order history, details, cancel
│   ├── wishlist.js        # wishlist
│   ├── admin.js           # admin panel (products, orders, users, coupons, AI tools)
│   └── api.js             # AJAX: autocomplete + chatbot
├── services/              # business logic & AI features
│   ├── catalog.js         # product listing, filters, sorting, pagination
│   ├── pricing.js         # totals, coupons, dynamic discount suggestion (AI)
│   ├── recommendation.js  # related, also-bought, collaborative filtering (AI)
│   ├── sentiment.js       # review sentiment analysis (AI)
│   ├── categorizer.js     # Naive Bayes product categorization (AI)
│   ├── stockPredictor.js  # predictive stock management (AI)
│   ├── fraud.js           # order fraud detection (AI)
│   └── chatbot.js         # support chatbot (AI)
├── views/
│   ├── partials/          # head, header, footer, product-card, modals, filters ...
│   ├── pages/             # all customer pages (.ejs)
│   └── admin/             # admin pages (.ejs)
├── public/                # css, js, images, uploads
├── database/
│   ├── schema.sql         # database schema + seed data
│   └── er-diagram.png     # ER diagram (also .svg and .dot source)
└── scripts/
    ├── init-db.js         # creates DB + demo users/orders/reviews
    └── generate-images.js # generates the product images
```

---

## ✅ Requirements checklist

### Mandatory pages
| Page | Route | Notes |
|---|---|---|
| Home | `/` | product grid (image, name, summary, price), header with Login/Register **modals** or Profile/Cart, search bar, category filter, price filter, sorting, pagination |
| Product details | `/product/:id` | multiple images gallery, description, price, stock, reviews, **Add to Cart only when logged in** (guest → `/login` + flash message) |
| Checkout | `/checkout` | cart items, quantity update, totals, coupon code, shipping form, payment method (Cash on Delivery / card simulation), order summary |
| Register / Login | `/register`, `/login` | name, email, password, confirm, address, phone; client + server validation, email uniqueness |

### Additional pages (12)
`/cart` · `/account` · `/orders` + `/orders/:id` · `/admin` (products CRUD, users, orders, coupons, messages) ·
`/category/:slug` · `/search?q=` · `/wishlist` · Reviews & Ratings · `/about` `/contact` `/faq` ·
`/forgot-password` + `/reset-password/:token` · `/order-success/:id` · `/admin/coupons`

### AI features (11)
| Level | Feature | Where |
|---|---|---|
| Easy | Smart search autocomplete (LIKE + AJAX) | header search — `routes/api.js` |
| Easy | Related products (same category) | product page |
| Moderate | "Customers who bought this also bought" (MySQL co-occurrence) | product page — `services/recommendation.js` |
| Moderate | Sentiment analysis on reviews (`sentiment` npm) | product page — `services/sentiment.js` |
| Moderate | Dynamic discount suggestion (cart value + history) | checkout — `services/pricing.js` |
| Moderate | Customer-support chatbot (intents + live product lookup) | 💬 button — `services/chatbot.js` |
| Difficult | Collaborative filtering recommendations (user-product matrix + cosine similarity) | home "Recommended for you" |
| Difficult | Fraud detection on orders (rule-based scoring) | admin orders — `services/fraud.js` |
| Difficult | Voice search (Web Speech API) | 🎤 in the search bar (Chrome/Edge) |
| Difficult | Automated product categorization (Naive Bayes NLP) | admin → add product — `services/categorizer.js` |
| Difficult | Predictive stock management | admin → Stock AI — `services/stockPredictor.js` |

### Security features (all 8)
1. **Password hashing** — bcryptjs, 12 salt rounds
2. **SQL injection prevention** — `?` placeholders in every query (`pool.execute`), whitelisted sort columns
3. **XSS prevention** — EJS `<%= %>` escaping, HTML tags stripped from inputs, strict Content-Security-Policy (Helmet)
4. **Authentication & authorization** — sessions, `isLoggedIn` / `isAdmin` middleware, role-based access, users only see their own orders
5. **CSRF protection** — `csurf` on all POST forms and AJAX (header token)
6. **Input validation** — HTML5 + `public/js/validation.js` (client) and `express-validator` (server)
7. **Secure sessions** — HttpOnly + SameSite cookie, 2-hour expiry, session regenerated on login, secrets in `.env`, sessions stored in MySQL
8. **Rate limiting** — 5 failed logins / 15 min (`express-rate-limit`), also on forgot-password

Extra: database transactions + row locking (`FOR UPDATE`) when placing orders, prices always calculated on the server, password-reset tokens stored as SHA-256 hashes and expire after 30 minutes, upload filter (images only, 2MB).

// services/chatbot.js
// AI Feature (Easy/Moderate): Customer support chatbot using rule-based intent detection
// + live product lookup from MySQL (e.g. "do you have headphones?").
const pool = require('../config/db');

const intents = [
  { name: 'greeting', keys: ['hello', 'hi', 'hey', 'salam', 'marhaba', 'good morning', 'good evening'],
    reply: 'Hello! 👋 I am Nova Assistant. Ask me about shipping, payment, returns, coupons, your orders or any product.' },
  { name: 'shipping', keys: ['shipping', 'delivery', 'deliver', 'ship', 'arrive', 'how long'],
    reply: `🚚 Delivery takes 2-5 working days. Shipping costs ${process.env.SHIPPING_FEE || 25} SAR and is FREE for orders above ${process.env.FREE_SHIPPING_OVER || 500} SAR.` },
  { name: 'payment', keys: ['payment', 'pay', 'cash', 'card', 'cod'],
    reply: '💳 We support Cash on Delivery and a simulated card payment at checkout.' },
  { name: 'returns', keys: ['return', 'refund', 'exchange', 'broken', 'damaged'],
    reply: '↩️ You can return any product within 14 days. Contact us from the Contact page with your order number.' },
  { name: 'coupon', keys: ['coupon', 'discount', 'promo', 'code', 'offer', 'sale'],
    reply: '🏷️ Try WELCOME10 for 10% off your first order, SAVE50 for 50 SAR off orders above 300 SAR, and NOVA20 for 20% off orders above 1000 SAR. The checkout page also suggests the best coupon for you automatically!' },
  { name: 'order', keys: ['my order', 'track', 'order status', 'where is my order', 'cancel'],
    reply: '📦 Open "My Orders" from the menu to see the status of every order. Pending orders can be cancelled from the order details page.' },
  { name: 'account', keys: ['password', 'forgot', 'login', 'register', 'account', 'sign up'],
    reply: '🔐 You can register from the top menu. Forgot your password? Use "Forgot password" on the login page.' },
  { name: 'contact', keys: ['contact', 'phone', 'email', 'support', 'human', 'agent'],
    reply: '📞 Email support@novastore.sa or call 920000000 (Sun-Thu, 9am-6pm). You can also use the Contact page.' },
  { name: 'thanks', keys: ['thank', 'thanks', 'shukran'],
    reply: 'You are welcome! 😊 Anything else I can help with?' }
];

const PRODUCT_WORDS = /(do you have|have you got|looking for|search|find|show me|i want|i need|price of|how much)/i;

async function reply(message) {
  const text = String(message || '').toLowerCase().trim().slice(0, 300);
  if (!text) return { reply: 'Please type a question 🙂' };

  // 1) Product question -> search the database
  if (PRODUCT_WORDS.test(text)) {
    const term = text.replace(PRODUCT_WORDS, '').replace(/[?.!,]/g, '').replace(/\b(a|an|the|any|some|please)\b/g, '').trim();
    if (term.length >= 2) {
      const like = `%${term.split(/\s+/)[0]}%`;
      const [rows] = await pool.execute(
        'SELECT id, name, price, stock FROM products WHERE is_active = 1 AND (name LIKE ? OR summary LIKE ?) LIMIT 3', [like, like]);
      if (rows.length) {
        return {
          reply: `I found ${rows.length} product(s) for "${term}":`,
          products: rows.map(r => ({ id: r.id, name: r.name, price: Number(r.price).toFixed(2), inStock: r.stock > 0 }))
        };
      }
      return { reply: `Sorry, I could not find products for "${term}". Try another word or browse the categories.` };
    }
  }

  // 2) Intent detection: the intent with the most matching keywords wins
  let best = null, bestHits = 0;
  intents.forEach(intent => {
    const hits = intent.keys.filter(k => text.includes(k)).length;
    if (hits > bestHits) { best = intent; bestHits = hits; }
  });
  if (best) return { reply: best.reply, intent: best.name };

  return { reply: 'I am not sure I understood 🤔. Try asking about shipping, payment, returns, coupons, orders — or type "do you have headphones".' };
}

module.exports = { reply };

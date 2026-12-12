// services/categorizer.js
// AI Feature (Difficult): Automated Product Categorization using NLP.
// A Naive Bayes text classifier is trained on the existing products in the database
// (name + summary + description). When the admin types a new product, the classifier
// predicts the best category and shows the confidence.
const pool = require('../config/db');

const STOP_WORDS = new Set(('a an the and or for with to of in on at by from is are be this that it its your you our ' +
  'all up per new pro set pcs x').split(' '));

// Seed keywords help the model when a category has few products
const SEED_KEYWORDS = {
  'electronics': 'wireless bluetooth battery usb charging smart digital camera speaker headphones keyboard mouse screen display gaming laptop phone',
  'fashion': 'cotton shirt jeans jacket sneakers shoes dress fit wear leather fabric size hoodie',
  'home-kitchen': 'kitchen cook cookware coffee fryer candle home stainless steel oven pan furniture decor',
  'sports': 'sports fitness yoga gym dumbbells football running bottle training workout exercise',
  'books': 'book paperback author guide chapters edition read novel handbook learn',
  'beauty': 'serum skin perfume hair fragrance cream beauty makeup care dryer oud'
};

// Text -> list of clean tokens
function tokenize(text) {
  return String(text).toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter(w => w.length > 2 && !STOP_WORDS.has(w) && isNaN(w))
    .map(w => w.replace(/(ing|es|s)$/, ''));   // very small "stemmer"
}

async function train() {
  const [cats] = await pool.query('SELECT id, name, slug FROM categories');
  const [products] = await pool.query('SELECT category_id, name, summary, description FROM products');
  const model = { cats: {}, vocab: new Set(), totalDocs: 0 };

  cats.forEach(c => {
    model.cats[c.id] = { id: c.id, name: c.name, docs: 0, words: {}, totalWords: 0 };
    tokenize(SEED_KEYWORDS[c.slug] || c.name).forEach(w => addWord(model, c.id, w, 2));
    model.cats[c.id].docs += 1;
    model.totalDocs += 1;
  });

  products.forEach(p => {
    const cat = model.cats[p.category_id];
    if (!cat) return;
    cat.docs += 1; model.totalDocs += 1;
    // the product name is more important than the description, so it is counted 3 times
    tokenize(`${p.name} ${p.name} ${p.name} ${p.summary} ${p.description}`).forEach(w => addWord(model, p.category_id, w, 1));
  });
  return model;
}

function addWord(model, catId, w, n) {
  const cat = model.cats[catId];
  cat.words[w] = (cat.words[w] || 0) + n;
  cat.totalWords += n;
  model.vocab.add(w);
}

// Naive Bayes: P(category | words) ∝ P(category) * Π P(word | category)  (log space + Laplace smoothing)
async function predict(text) {
  const model = await train();
  const tokens = tokenize(text);
  if (!tokens.length) return null;
  const V = model.vocab.size;
  const logScores = Object.values(model.cats).map(cat => {
    let score = Math.log(cat.docs / model.totalDocs);
    tokens.forEach(w => { score += Math.log(((cat.words[w] || 0) + 1) / (cat.totalWords + V)); });
    return { id: cat.id, name: cat.name, score };
  });
  // softmax -> probabilities
  const max = Math.max(...logScores.map(s => s.score));
  const exp = logScores.map(s => ({ ...s, p: Math.exp(s.score - max) }));
  const sum = exp.reduce((a, s) => a + s.p, 0);
  const ranked = exp.map(s => ({ id: s.id, name: s.name, confidence: Math.round((s.p / sum) * 100) }))
    .sort((a, b) => b.confidence - a.confidence);
  return { best: ranked[0], alternatives: ranked.slice(1, 3), tokens };
}

module.exports = { predict, tokenize };

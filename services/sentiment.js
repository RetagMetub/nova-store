// services/sentiment.js
// AI Feature (Moderate): Sentiment Analysis on product reviews using the npm "sentiment" library.
// The library uses the AFINN word list: every word has a score from -5 (very negative) to +5 (very positive).
const Sentiment = require('sentiment');
const analyzer = new Sentiment();

// Extra e-commerce words that AFINN does not know
const extras = {
  extras: {
    broken: -3, defective: -3, refund: -2, scam: -4, fake: -3, slow: -2, cheap: -1,
    durable: 2, comfortable: 2, fast: 2, recommend: 2, recommended: 2, worth: 2, sturdy: 2, overpriced: -2
  }
};

function analyze(text) {
  const result = analyzer.analyze(text, extras);
  // comparative = score / number of words, so long and short reviews are comparable
  let label = 'neutral';
  if (result.score > 0) label = 'positive';
  if (result.score < 0) label = 'negative';
  return {
    score: result.score,
    comparative: Number(result.comparative.toFixed(3)),
    label,
    positiveWords: result.positive,
    negativeWords: result.negative
  };
}

// Summary for the product page: % positive / neutral / negative
function summarize(reviews) {
  const total = reviews.length;
  const count = { positive: 0, neutral: 0, negative: 0 };
  reviews.forEach(r => { count[r.sentiment_label]++; });
  const pct = k => (total ? Math.round((count[k] / total) * 100) : 0);
  let verdict = 'No reviews yet';
  if (total) {
    if (pct('positive') >= 70) verdict = 'Customers love this product';
    else if (pct('positive') >= 50) verdict = 'Mostly positive feedback';
    else if (pct('negative') >= 50) verdict = 'Many customers are unhappy';
    else verdict = 'Mixed feedback';
  }
  return { total, count, positive: pct('positive'), neutral: pct('neutral'), negative: pct('negative'), verdict };
}

module.exports = { analyze, summarize };

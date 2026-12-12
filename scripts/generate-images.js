// scripts/generate-images.js
// Generates 3 SVG images (front / side / detail) for every seeded product,
// so the project works offline without downloading images.
const fs = require('fs');
const path = require('path');

const products = [
  ['🎧', '#6366f1', '#a855f7'], ['⌚', '#0ea5e9', '#6366f1'], ['🔊', '#f97316', '#ef4444'],
  ['⌨️', '#334155', '#64748b'], ['🖱️', '#14b8a6', '#0ea5e9'], ['📷', '#1e293b', '#475569'],
  ['👕', '#22c55e', '#14b8a6'], ['👖', '#2563eb', '#1e40af'], ['👟', '#f43f5e', '#fb923c'],
  ['🧥', '#7c3aed', '#2563eb'], ['☕', '#92400e', '#d97706'], ['🍳', '#475569', '#0f172a'],
  ['🍟', '#f59e0b', '#ef4444'], ['🕯️', '#c084fc', '#f472b6'], ['🧘', '#10b981', '#84cc16'],
  ['🏋️', '#374151', '#ef4444'], ['⚽', '#16a34a', '#15803d'], ['🥤', '#06b6d4', '#3b82f6'],
  ['📘', '#1d4ed8', '#0ea5e9'], ['📗', '#059669', '#a3e635'], ['📙', '#ea580c', '#facc15'],
  ['🧴', '#f472b6', '#fb7185'], ['🌹', '#9f1239', '#f59e0b'], ['💨', '#64748b', '#38bdf8']
];

const variants = [
  { size: 220, rotate: 0, y: 260 },   // front
  { size: 180, rotate: -14, y: 250 }, // side
  { size: 300, rotate: 8, y: 300 }    // close-up detail
];

const outDir = path.join(__dirname, '..', 'public', 'images', 'products');
fs.mkdirSync(outDir, { recursive: true });

products.forEach(([emoji, c1, c2], i) => {
  variants.forEach((v, j) => {
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="600" viewBox="0 0 600 600">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/>
    </linearGradient>
    <radialGradient id="r" cx="0.5" cy="0.45" r="0.5">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.35"/><stop offset="1" stop-color="#ffffff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="600" height="600" fill="url(#g)"/>
  <circle cx="300" cy="280" r="${200 + j * 30}" fill="url(#r)"/>
  <ellipse cx="300" cy="470" rx="${150 - j * 10}" ry="18" fill="#000" opacity="0.18"/>
  <text x="300" y="${v.y}" font-size="${v.size}" text-anchor="middle" dominant-baseline="middle"
        transform="rotate(${v.rotate} 300 280)">${emoji}</text>
</svg>`;
    fs.writeFileSync(path.join(outDir, `p${i + 1}_${j + 1}.svg`), svg);
  });
});
console.log(`Generated ${products.length * variants.length} product images in ${outDir}`);

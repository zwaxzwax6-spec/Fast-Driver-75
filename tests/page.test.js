// Les montants du bagage et de la nuit de la page : ceux de la grille en production (assets/grille.js, /api/grille).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

test('chaque montant du bagage et de la nuit de la page est relié à la grille ([data-grille])', () => {
  const relies = html.match(/<span data-grille="(bagage|nuit)">[^<]*<\/span>/g) || [];
  assert.equal(relies.filter(s => s.includes('"bagage"')).length, 3);   // libellé du calculateur, tarifs, FAQ
  assert.equal(relies.filter(s => s.includes('"nuit"')).length, 3);     // tarifs, FAQ (combien, la nuit)
  // hors de ces emplacements, plus aucun « 5 € » ni « 10 € » isolé
  const reste = html.replace(/<span data-grille="(bagage|nuit)">[^<]*<\/span>/g, '');
  assert.doesNotMatch(reste, /(^|[^\d,])(5|10)&nbsp;&euro;/);
  assert.match(html, /<script src="\/assets\/grille\.js" defer><\/script>/);
  assert.ok(html.indexOf('/assets/pricing.js') < html.indexOf('/assets/grille.js'), 'pricing.js avant grille.js');
});

test('le calculateur ne garde aucun montant de bagage ou de nuit', () => {
  const js = fs.readFileSync(path.join(ROOT, 'assets/booking.js'), 'utf8') + fs.readFileSync(path.join(ROOT, 'assets/pricing.js'), 'utf8');
  assert.doesNotMatch(js, /BAGAGE_EUR|BAGAGE_CENTS|NIGHT_CENTS/);
  assert.match(fs.readFileSync(path.join(ROOT, 'assets/booking.js'), 'utf8'), /supplements: r\.supplements/);
});

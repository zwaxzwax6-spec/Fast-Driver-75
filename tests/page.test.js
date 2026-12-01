// Les montants de la page : ceux de la grille en production (assets/grille.js, /api/grille).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const SPAN = /<span data-grille="([a-z-]+)">([^<]*)<\/span>/g;

test('chaque montant affiché de la page est relié à la grille ([data-grille])', () => {
  const compte = {};
  for (const [, cle] of html.matchAll(SPAN)) compte[cle] = (compte[cle] || 0) + 1;
  assert.deepEqual(compte, {
    bagage: 3,            // libellé du calculateur, tarifs, FAQ
    nuit: 3,              // tarifs, FAQ (combien, la nuit)
    forfait: 4,           // tarifs, services, FAQ (×2)
    'km-course': 2,       // tarifs, FAQ
    'km-court-colis': 2,  // tarifs, FAQ
    'km-colis': 3,        // tarifs, services, FAQ
    'ex-course': 1, 'ex-colis': 1
  });
  // hors de ces emplacements, plus aucun montant dans le corps de la page (la description du <head> reste en dur)
  const corps = html.slice(html.indexOf('<body')).replace(SPAN, '');
  assert.doesNotMatch(corps, /&euro;|€/);
  assert.match(html, /<script src="\/assets\/grille\.js" defer><\/script>/);
  assert.ok(html.indexOf('/assets/pricing.js') < html.indexOf('/assets/grille.js'), 'pricing.js avant grille.js');
});

test('le texte de départ du HTML : la grille du 01/12/2026', () => {
  const depart = {};
  for (const [, cle, txt] of html.matchAll(SPAN)) (depart[cle] = depart[cle] || new Set()).add(txt);
  const attendu = { bagage: '5', nuit: '10', forfait: '30', 'km-course': '2', 'km-court-colis': '2,70', 'km-colis': '1,80', 'ex-course': '40', 'ex-colis': '27' };
  for (const [cle, v] of Object.entries(attendu)) assert.deepEqual([...depart[cle]], [v + '&nbsp;&euro;'], cle);
});

test('assets/grille.js : une grille changée (forfait 32 €, 2,20 €/km, colis 2,90 € et 1,90 €) — tous les montants de la page suivent', async () => {
  const P = require('../assets/pricing.js');
  const els = [...html.matchAll(SPAN)].map(([, cle, txt]) => ({ cle, textContent: txt, getAttribute: () => cle }));
  const grille = { ok: true, bagageCentimes: 700, nuitCentimes: 1200, forfaitCourseCentimes: 3200, kmCourseCentimes: 220, kmCourtColisCentimes: 290, kmColisCentimes: 190, seuilDixiemesKm: 100 };
  const window = { FDPricing: P, fetch: async () => ({ ok: true, json: async () => grille }) };
  const document = { querySelector: () => els[0], querySelectorAll: () => els };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'assets/grille.js'), 'utf8'), { window, document, fetch: window.fetch });
  await new Promise(r => setTimeout(r, 10));
  const vu = {};
  for (const e of els) vu[e.cle] = e.textContent;
  assert.deepEqual(vu, { bagage: '7 €', nuit: '12 €', forfait: '32 €', 'km-course': '2,20 €', 'km-court-colis': '2,90 €', 'km-colis': '1,90 €', 'ex-course': '43 €', 'ex-colis': '28,50 €' });
});
test('le calculateur ne garde aucun montant de bagage ou de nuit', () => {
  const js = fs.readFileSync(path.join(ROOT, 'assets/booking.js'), 'utf8') + fs.readFileSync(path.join(ROOT, 'assets/pricing.js'), 'utf8');
  assert.doesNotMatch(js, /BAGAGE_EUR|BAGAGE_CENTS|NIGHT_CENTS/);
  assert.match(fs.readFileSync(path.join(ROOT, 'assets/booking.js'), 'utf8'), /supplements: r\.supplements/);
});

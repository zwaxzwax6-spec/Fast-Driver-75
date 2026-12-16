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

/* ---------- Les heures de la page : les horaires de service du gérant (/api/grille, assets/grille.js) ---------- */
const P = require('../assets/pricing.js');
const recrut = fs.readFileSync(path.join(ROOT, 'recrutement.html'), 'utf8');
const HSPAN = /<(span|b) data-horaires="([a-z-]+)">([^<]*)<\/\1>/g;
const texte = (s) => s.replace(/<[^>]+>/g, '').replace(/&ndash;/g, '–').replace(/&agrave;/g, 'à').replace(/&eacute;/g, 'é').replace(/&nbsp;/g, ' ').replace(/&euro;/g, '€').replace(/&middot;/g, '·').replace(/&amp;/g, '&').replace(/&Icirc;/g, 'Î').replace(/&copy;/g, '©');

test('chaque heure de service ou de nuit de la page est reliée aux horaires ([data-horaires]), texte de départ 08:00–00:00', () => {
  const compte = {};
  for (const [, , cle, txt] of html.matchAll(HSPAN)) {
    compte[cle] = (compte[cle] || 0) + 1;
    assert.equal(texte(txt), P.textesHoraires(P.HORAIRES_DEFAUT)[cle], cle);   // le texte de départ = celui des horaires 08:00–00:00
  }
  assert.deepEqual(compte, { service: 2, 'nuit-court': 1, nuit: 2, 'de-a': 1 });   // hero + pied ; tarifs ; FAQ (combien, la nuit) ; FAQ
  assert.deepEqual([...recrut.matchAll(HSPAN)].map(m => m[2]), ['service']);
  // hors de ces emplacements, plus aucune heure de service ou de nuit dans le corps de la page
  const corps = texte(html.slice(html.indexOf('<body')).replace(/<script[\s\S]*?<\/script>/g, '').replace(HSPAN, ''));
  assert.doesNotMatch(corps, /\b0?0h|\b8h|minuit/);
  assert.match(recrut, /<script src="\/assets\/pricing\.js" defer><\/script>\n<script src="\/assets\/grille\.js" defer><\/script>/);
});

test('avec 08:00–00:00, les phrases de la page restent exactement celles d’avant', () => {
  const t = texte(html);
  for (const s of ['8h00 – 00h007j/7', 'Nuit 00h–8h +10 € · réservez 24h avant',
    'sur toute la distance. Nuit (00h – 8h) : +10 €, sur réservation 24h à l\'avance. +5 € par bagage.',
    'Nous roulons de 8h00 à minuit, 7j/7. La nuit (00h – 8h), c\'est possible sur réservation 24h à l\'avance, avec un supplément de 10 €.',
    '© 2026 Fast Driver · Paris & Île-de-France · 8h00 – 00h00, 7j/7']) assert.ok(t.includes(s), s);
});

/* Exécute assets/grille.js sur les éléments de la page ; renvoie les textes vus, les mentions de nuit masquées et FDHoraires. */
async function pageAvec(reponse) {
  const els = [];
  for (const [, , cle, txt] of html.matchAll(HSPAN)) els.push({ attr: { 'data-horaires': cle }, textContent: texte(txt), style: { display: '' } });
  const nuits = (html.match(/ data-nuit[ >]/g) || []).map(() => ({ attr: { 'data-nuit': '' }, style: { display: '' } }));
  els.forEach(e => { e.getAttribute = k => e.attr[k]; });
  const evts = [];
  const window = { FDPricing: P, fetch: async () => reponse };
  const document = {
    querySelector: () => els[0],
    querySelectorAll: (q) => q === '[data-horaires]' ? els : q === '[data-nuit]' ? nuits : [],
    dispatchEvent: (e) => evts.push(e.type)
  };
  vm.runInNewContext(fs.readFileSync(path.join(ROOT, 'assets/grille.js'), 'utf8'), { window, document, fetch: window.fetch, CustomEvent: class { constructor(t) { this.type = t; } } });
  await new Promise(r => setTimeout(r, 10));
  const vu = {};
  for (const e of els) (vu[e.attr['data-horaires']] = vu[e.attr['data-horaires']] || new Set()).add(e.textContent);
  return { vu: Object.fromEntries(Object.entries(vu).map(([k, v]) => [k, [...v]])), masquees: nuits.filter(n => n.style.display === 'none').length, nuits: nuits.length, horaires: window.FDHoraires, evts };
}
const repond = (j, ok = true) => ({ ok, json: async () => j });

test('assets/grille.js : horaires 07:00–02:00 — les heures de la page suivent, la nuit reste affichée', async () => {
  const r = await pageAvec(repond({ ok: true, horaires: { debut: '07:00', fin: '02:00' } }));
  assert.deepEqual(r.vu, { service: ['7h00 – 2h00'], 'nuit-court': ['02h–7h'], nuit: ['02h – 7h'], 'de-a': ['de 7h00 à 2h00'] });
  assert.equal(r.nuits, 3);
  assert.equal(r.masquees, 0);
  assert.deepEqual(r.horaires, { debut: '07:00', fin: '02:00' });
  assert.deepEqual(r.evts, ['fd:horaires']);
});

test('assets/grille.js : 24 h sur 24 — « 24h/24 », mentions de nuit masquées ; grille en 503 : les horaires suivent quand même', async () => {
  const r = await pageAvec(repond({ ok: false, error: 'Tarifs indisponibles pour le moment.', horaires: { debut: '00:00', fin: '00:00' } }, false));
  assert.deepEqual(r.vu.service, ['24h/24']);
  assert.deepEqual(r.vu['de-a'], ['24h/24']);
  assert.equal(r.masquees, 3);
});

test('assets/grille.js : sans horaires valables, le texte de départ (08:00–00:00) reste', async () => {
  for (const j of [null, { ok: false }, { ok: true, horaires: { debut: 'x', fin: '00:00' } }]) {
    const r = await pageAvec(repond(j, !!j));
    assert.deepEqual(r.vu, { service: ['8h00 – 00h00'], 'nuit-court': ['00h–8h'], nuit: ['00h – 8h'], 'de-a': ['de 8h00 à minuit'] });
    assert.equal(r.masquees, 0);
    assert.equal(r.horaires, undefined);
  }
});

test('le calculateur suit les horaires (devis, puis grille, sinon 08:00–00:00) pour la nuit, son libellé et son message', () => {
  const js = fs.readFileSync(path.join(ROOT, 'assets/booking.js'), 'utf8');
  assert.match(js, /P\.checkPickup\(el\.date\.value, el\.time\.value, undefined, horaires\(\)\)/);
  assert.match(js, /horaires: horaires\(\), supplements: r\.supplements/);
  assert.match(js, /horaires: r\.json\.horaires/);
  assert.doesNotMatch(js, /PICKUP_MESSAGES/);
});

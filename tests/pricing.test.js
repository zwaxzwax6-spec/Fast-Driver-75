const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../assets/pricing.js');

test('grille du 01/12/2026 : course 30 € jusqu’à 10 km inclus, puis 2 € par km au-delà ; colis inchangé (2,70 € et 1,80 €)', () => {
  assert.equal(P.computePrice({ mode: 'course', km: 3 }).total, 30);
  assert.equal(P.computePrice({ mode: 'course', km: 9.5 }).total, 30);
  assert.equal(P.computePrice({ mode: 'course', km: 10 }).total, 30);
  assert.equal(P.computePrice({ mode: 'course', km: 11 }).total, 32);
  assert.equal(P.computePrice({ mode: 'course', km: 12.4 }).total, 34.8);
  assert.equal(P.computePrice({ mode: 'course', km: 15 }).total, 40);
  assert.equal(P.computePrice({ mode: 'course', km: 16.3 }).total, 42.6);   // Gare de Lyon → Orly 4
  assert.equal(P.computePrice({ mode: 'course', km: 20 }).total, 50);
  assert.equal(P.computePrice({ mode: 'course', km: 50 }).total, 110);
  assert.equal(P.computePrice({ mode: 'colis', km: 5 }).total, 13.5);
  assert.equal(P.computePrice({ mode: 'colis', km: 18 }).total, 32.4);
  assert.equal(P.computePrice({ mode: 'course', km: 15, bagages: 1, night: true }).total, 55);
  assert.equal(P.computePrice({ mode: 'colis', km: 12.3 }).total, 22.14);
});

test('distance arrondie à 0,1 km avant calcul', () => {
  assert.equal(P.roundKm(12.34), 12.3);
  assert.equal(P.roundKm(12.35), 12.4);
  assert.equal(P.computePrice({ mode: 'colis', km: 12.34 }).km, 12.3);
  assert.equal(P.computePrice({ mode: 'colis', km: 12.34 }).total, 22.14);
});

test('lignes de détail', () => {
  const r = P.computePrice({ mode: 'course', km: 15, bagages: 2, night: true });
  assert.deepEqual(r.lines.map(l => l.amount), [30, 10, 5, 5, 10]);
  assert.deepEqual(r.lines.map(l => l.label).slice(0, 2), ['Forfait jusqu’à 10 km', '5,0 km au-delà de 10 km × ' + P.fmtEur(2)]);
  assert.equal(r.total, 60);
  assert.deepEqual(P.computePrice({ mode: 'course', km: 10 }).lines.map(l => l.key), ['base']);
  assert.deepEqual(P.computePrice({ mode: 'colis', km: 18 }).lines.map(l => l.label), ['18,0 km × ' + P.fmtEur(1.8)]);
});

test('bagages ignorés pour les colis, bornés 0..3', () => {
  assert.equal(P.computePrice({ mode: 'colis', km: 5, bagages: 3 }).total, 13.5);
  assert.throws(() => P.computePrice({ mode: 'course', km: 5, bagages: 4 }));
  assert.throws(() => P.computePrice({ mode: 'course', km: -1 }));
  assert.throws(() => P.computePrice({ mode: 'velo', km: 5 }));
});

test('pas d’erreur de flottant', () => {
  assert.equal(P.computePrice({ mode: 'colis', km: 10.1 }).total, 18.18);
  assert.equal(P.computePrice({ mode: 'course', km: 33.3 }).total, 76.6);
});

test('fmtEur', () => {
  assert.equal(P.fmtEur(34.14), '34,14 €');
  assert.equal(P.fmtEur(30), '30,00 €');
});

test('heure de Paris -> UTC, été et hiver', () => {
  assert.equal(P.parisWallToUtc('2026-07-01', '02:00').toISOString(), '2026-07-01T00:00:00.000Z');
  assert.equal(P.parisWallToUtc('2026-12-01', '02:00').toISOString(), '2026-12-01T01:00:00.000Z');
  assert.equal(P.parisWallToUtc('2026-10-25', '12:00').toISOString(), '2026-10-25T11:00:00.000Z');
});

test('C6 règle nuit : 24 h à l’avance', () => {
  const now = new Date('2026-09-30T10:00:00Z'); // 12h00 à Paris
  const soon = P.checkPickup('2026-10-01', '02:00', now); // dans 14 h
  assert.equal(soon.night, true);
  assert.equal(soon.error, 'nuit24h');
  const later = P.checkPickup('2026-10-02', '02:00', now); // dans 38 h
  assert.equal(later.night, true);
  assert.equal(later.error, null);
  const day = P.checkPickup('2026-09-30', '15:00', now);
  assert.equal(day.night, false);
  assert.equal(day.error, null);
  assert.equal(P.checkPickup('2026-09-30', '07:59', now).error, 'passe');
  assert.equal(P.checkPickup('2026-10-05', '07:59', now).night, true);
  assert.equal(P.checkPickup('2026-10-05', '08:00', now).night, false);
  assert.equal(P.checkPickup('2026-10-05', '00:00', now).night, true);
  assert.equal(P.checkPickup('bad', '25:00', now).error, 'invalide');
});

test('codes postaux IDF', () => {
  for (const cp of ['75001', '77000', '78000', '91000', '92100', '93200', '94000', '95000']) assert.ok(P.isIdfPostcode(cp));
  for (const cp of ['59000', '60000', '7500', '', null, '2A004']) assert.ok(!P.isIdfPostcode(cp));
});

test('todayParis / nowParisHm partagés navigateur + serveur', () => {
  const at = new Date('2026-10-10T22:30:00Z'); // 00h30 le 11 à Paris
  assert.equal(P.todayParis(at), '2026-10-11');
  assert.equal(P.nowParisHm(at), '00:30');
});

test('le trajet de l’appli (distance et prix du km de sa grille) + bagages et nuit du site', () => {
  const trajet = { cents: 3540, lignes: [{ key: 'km', label: '17,7 km × 2,00 €', amount: 35.4 }] };
  const p = P.priceWithTrajet({ mode: 'course', km: 17.7, bagages: 1, night: true }, trajet);
  assert.deepEqual(p.lines.map(l => [l.key, l.amount]), [['km', 35.4], ['bagage', 5], ['nuit', 10]]);
  assert.equal(p.total, 50.4);
  // une grille changée par le gérant : le trajet de l'appli fait foi, pas la grille embarquée du site
  const p2 = P.priceWithTrajet({ mode: 'course', km: 17.7 }, { cents: 3894, lignes: [{ key: 'km', label: '17,7 km × 2,20 €', amount: 38.94 }] });
  assert.equal(p2.total, 38.94);
  assert.equal(P.priceWithTrajet({ mode: 'colis', km: 5 }, null).total, 13.5);   // sans trajet du serveur : la grille du site
});

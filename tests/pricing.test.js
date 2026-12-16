const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../assets/pricing.js');
const SUP = { bagageCentimes: 500, nuitCentimes: 1000 };   // la grille en production du 01/12/2026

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
  assert.equal(P.computePrice({ mode: 'course', km: 15, bagages: 1, night: true, supplements: SUP }).total, 55);
  assert.equal(P.computePrice({ mode: 'colis', km: 12.3 }).total, 22.14);
});

test('distance arrondie à 0,1 km avant calcul', () => {
  assert.equal(P.roundKm(12.34), 12.3);
  assert.equal(P.roundKm(12.35), 12.4);
  assert.equal(P.computePrice({ mode: 'colis', km: 12.34 }).km, 12.3);
  assert.equal(P.computePrice({ mode: 'colis', km: 12.34 }).total, 22.14);
});

test('lignes de détail', () => {
  const r = P.computePrice({ mode: 'course', km: 15, bagages: 2, night: true, supplements: SUP });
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
  const p = P.priceWithTrajet({ mode: 'course', km: 17.7, bagages: 1, night: true, supplements: SUP }, trajet);
  assert.deepEqual(p.lines.map(l => [l.key, l.amount]), [['km', 35.4], ['bagage', 5], ['nuit', 10]]);
  assert.equal(p.total, 50.4);
  // une grille changée par le gérant : le trajet de l'appli fait foi, pas la grille embarquée du site
  const p2 = P.priceWithTrajet({ mode: 'course', km: 17.7 }, { cents: 3894, lignes: [{ key: 'km', label: '17,7 km × 2,20 €', amount: 38.94 }] });
  assert.equal(p2.total, 38.94);
  assert.equal(P.priceWithTrajet({ mode: 'colis', km: 5 }, null).total, 13.5);   // sans trajet du serveur : la grille du site
});

test('le bagage et la nuit viennent de la grille en production : jamais un montant du site', () => {
  // une grille changée par le gérant (bagage 7,50 €, nuit 12 €) : le prix suit
  const g = { bagageCentimes: 750, nuitCentimes: 1200 };
  const p = P.computePrice({ mode: 'course', km: 16.3, bagages: 2, night: true, supplements: g });
  assert.deepEqual(p.lines.map(l => [l.key, l.amount]), [['base', 30], ['km', 12.6], ['bagage', 7.5], ['bagage', 7.5], ['nuit', 12]]);
  assert.equal(p.total, 69.6);
  // Gare de Lyon → Orly 4 (16,3 km), 1 bagage, 1 h du matin, grille du 01/12/2026 : 57,60 €
  const trajet = { cents: 4260, lignes: [{ key: 'base', label: 'Forfait', amount: 30 }, { key: 'km', label: '6,3 km', amount: 12.6 }] };
  assert.equal(P.priceWithTrajet({ mode: 'course', km: 16.3, bagages: 1, night: true, supplements: SUP }, trajet).total, 57.6);
  // sans grille : un bagage ou la nuit est refusé ; sans supplément, le prix du trajet seul reste possible
  assert.throws(() => P.computePrice({ mode: 'course', km: 5, bagages: 1 }), /grille absente/);
  assert.throws(() => P.computePrice({ mode: 'course', km: 5, night: true }), /grille absente/);
  assert.throws(() => P.computePrice({ mode: 'course', km: 5, night: true, supplements: { bagageCentimes: 500, nuitCentimes: '1000' } }), /grille absente/);
  assert.throws(() => P.computePrice({ mode: 'course', km: 5, bagages: 1, supplements: { bagageCentimes: -1, nuitCentimes: 1000 } }), /grille absente/);
  assert.equal(P.computePrice({ mode: 'course', km: 5 }).total, 30);
  assert.equal(P.BAGAGE_EUR, undefined);
});

test('fmtSupplement : comme les textes de la page', () => {
  assert.equal(P.fmtSupplement(500), '5\u00a0€');
  assert.equal(P.fmtSupplement(1000), '10\u00a0€');
  assert.equal(P.fmtSupplement(750), '7,50\u00a0€');
  assert.deepEqual(P.supplementsDe({ bagageCentimes: 500, nuitCentimes: 1000, autre: 1 }), SUP);
  assert.equal(P.supplementsDe(null), null);
});

const GRILLE_V3 = { kmCentimes: { colis: 180, course: 200 }, nuitCentimes: 1000, bagageCentimes: 500, seuilDixiemesKm: 100, kmCourtColisCentimes: 270, forfaitCourseCentimes: 3000 };

test('les montants des textes de la page : ceux de la grille en production (exemples de 15 km compris)', () => {
  const m = P.montantsDe(GRILLE_V3);
  assert.deepEqual(m, { bagageCentimes: 500, nuitCentimes: 1000, forfaitCourseCentimes: 3000, kmCourseCentimes: 200, kmCourtColisCentimes: 270, kmColisCentimes: 180, seuilDixiemesKm: 100 });
  const t = P.textesGrille(m);
  assert.deepEqual(Object.fromEntries(Object.entries(t).map(([k, c]) => [k, P.fmtSupplement(c)])), {
    bagage: '5 €', nuit: '10 €', forfait: '30 €', 'km-course': '2 €', 'km-court-colis': '2,70 €', 'km-colis': '1,80 €',
    'ex-course': '40 €', 'ex-colis': '27 €'
  });
  // une grille changée par le gérant (forfait 32 €, 2,20 €/km au-delà) : tous les montants suivent
  const t2 = P.textesGrille(P.montantsDe({ ...GRILLE_V3, forfaitCourseCentimes: 3200, kmCentimes: { colis: 180, course: 220 } }));
  assert.equal(P.fmtSupplement(t2.forfait), '32 €');
  assert.equal(P.fmtSupplement(t2['km-course']), '2,20 €');
  assert.equal(P.fmtSupplement(t2['ex-course']), '43 €');   // 32 € + 5 km × 2,20 €
  // les colis aussi (3 € sous le seuil, 2 € au-delà), et le seuil lu dans la grille : 15 km sous un seuil de 20 km
  const t3 = P.textesGrille(P.montantsDe({ ...GRILLE_V3, kmCourtColisCentimes: 300, kmCentimes: { colis: 200, course: 200 } }));
  assert.deepEqual([t3['km-court-colis'], t3['km-colis'], t3['ex-colis']], [300, 200, 3000]);
  const t4 = P.textesGrille(P.montantsDe({ ...GRILLE_V3, seuilDixiemesKm: 200 }));
  assert.deepEqual([t4['ex-course'], t4['ex-colis']], [3000, 4050]);   // forfait seul ; 15 km × 2,70 €
  const t5 = P.textesGrille(P.montantsDe({ ...GRILLE_V3, seuilDixiemesKm: 150 }));
  assert.deepEqual([t5['ex-course'], t5['ex-colis']], [3000, 2700]);   // 15 km au seuil : forfait seul ; colis au prix d'à partir du seuil
  // une grille incomplète ou d'une autre forme : aucun montant
  for (const g of [null, { bagageCentimes: 500, nuitCentimes: 1000 }, { ...GRILLE_V3, kmCentimes: { course: 200 } }, { ...GRILLE_V3, forfaitCourseCentimes: '30' }, { ...GRILLE_V3, seuilDixiemesKm: 0 }]) {
    assert.equal(P.montantsDe(g), null, JSON.stringify(g));
  }
});

/* ---------- Horaires de service du gérant : la nuit est en dehors (comme horsHoraires de l'appli) ---------- */
const H8 = { debut: '08:00', fin: '00:00' }, H7_2 = { debut: '07:00', fin: '02:00' }, H24 = { debut: '00:00', fin: '00:00' };

test('horaires 08:00–00:00 (ceux d’avant les réglages, et sans horaires lus) : les textes d’aujourd’hui, à l’identique', () => {
  for (const h of [H8, undefined, null, { debut: '8:00', fin: '00:00' }, { debut: '08:00' }]) {
    assert.equal(P.messageNuit(h), 'Les prises en charge entre 00h00 et 07h59 se réservent au moins 24h à l’avance.');
    assert.equal(P.libelleNuit(h), 'Prise en charge de nuit (00h – 8h)');
    assert.equal(P.pickupMessages(h).nuit24h, P.PICKUP_MESSAGES.nuit24h);
  }
  assert.equal(P.PICKUP_MESSAGES.nuit24h, 'Les prises en charge entre 00h00 et 07h59 se réservent au moins 24h à l’avance.');
  assert.deepEqual(P.textesHoraires(H8), { h24: false, service: '8h00 – 00h00', 'de-a': 'de 8h00 à minuit', nuit: '00h – 8h', 'nuit-court': '00h–8h' });
  const night = t => P.horsHoraires(t, H8);
  assert.deepEqual(['00:00', '03:00', '07:59', '08:00', '12:00', '23:59'].map(night), [true, true, true, false, false, false]);
  const p = P.computePrice({ mode: 'course', km: 15, night: true, supplements: SUP, horaires: H8 });
  assert.deepEqual(p.lines.at(-1), { key: 'nuit', label: 'Prise en charge de nuit (00h – 8h)', amount: 10 });
  assert.deepEqual(P.computePrice({ mode: 'course', km: 15, night: true, supplements: SUP }).lines.at(-1).label, 'Prise en charge de nuit (00h – 8h)');
});

test('horaires 07:00–02:00 (fin après minuit) : 01:00 et 01:30 de jour, 02:00 à 06:59 de nuit, 07:00 et 12:00 de jour', () => {
  const now = new Date('2026-09-30T10:00:00Z');   // 30/09 12h00 à Paris
  const pk = (d, t) => P.checkPickup(d, t, now, H7_2);
  assert.deepEqual(['00:00', '01:00', '01:30', '01:59', '02:00', '03:00', '06:59', '07:00', '12:00', '23:59'].map(t => pk('2026-10-05', t).night),
    [false, false, false, false, true, true, true, false, false, false]);
  // 01:00 dans 13 h : de jour, aucune contrainte ; 03:00 dans 15 h : nuit, refusée ; dans 39 h : acceptée
  assert.deepEqual([pk('2026-10-01', '01:00').night, pk('2026-10-01', '01:00').error], [false, null]);
  assert.deepEqual([pk('2026-10-01', '03:00').night, pk('2026-10-01', '03:00').error], [true, 'nuit24h']);
  assert.deepEqual([pk('2026-10-02', '03:00').night, pk('2026-10-02', '03:00').error], [true, null]);
  assert.equal(P.pickupMessages(H7_2).nuit24h, 'Les prises en charge entre 02h00 et 06h59 se réservent au moins 24h à l’avance.');
  assert.equal(P.libelleNuit(H7_2), 'Prise en charge de nuit (02h – 7h)');
  assert.deepEqual(P.textesHoraires(H7_2), { h24: false, service: '7h00 – 2h00', 'de-a': 'de 7h00 à 2h00', nuit: '02h – 7h', 'nuit-court': '02h–7h' });
  const prix = t => P.computePrice({ mode: 'course', km: 16.3, night: pk('2026-10-05', t).night, supplements: SUP, horaires: H7_2 });
  assert.deepEqual([prix('01:00').total, prix('03:00').total, prix('12:00').total], [42.6, 52.6, 42.6]);
  assert.deepEqual(prix('03:00').lines.at(-1), { key: 'nuit', label: 'Prise en charge de nuit (02h – 7h)', amount: 10 });
  // minutes et autres formes
  assert.equal(P.libelleNuit({ debut: '07:30', fin: '23:15' }), 'Prise en charge de nuit (23h15 – 7h30)');
  assert.equal(P.messageNuit({ debut: '07:30', fin: '23:15' }), 'Les prises en charge entre 23h15 et 07h29 se réservent au moins 24h à l’avance.');
  assert.equal(P.horsHoraires('23:15', { debut: '07:30', fin: '23:15' }), true);
  assert.equal(P.horsHoraires('23:14', { debut: '07:30', fin: '23:15' }), false);
});

test('horaires 24 h sur 24 (00:00–00:00) : jamais de nuit, ni supplément, ni délai de 24 h', () => {
  const now = new Date('2026-09-30T10:00:00Z');
  for (let m = 0; m < 1440; m += 15) {
    const t = String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0');
    assert.equal(P.horsHoraires(t, H24), false, t);
    assert.equal(P.horsHoraires(t, { debut: '06:00', fin: '06:00' }), false, t);
  }
  const pk = P.checkPickup('2026-10-01', '03:00', now, H24);   // dans 15 h
  assert.deepEqual([pk.night, pk.error], [false, null]);
  assert.deepEqual(P.computePrice({ mode: 'course', km: 16.3, night: pk.night, supplements: SUP, horaires: H24 }).lines.map(l => l.key), ['base', 'km']);
  assert.deepEqual(P.textesHoraires(H24), { h24: true, service: '24h/24', 'de-a': '24h/24', nuit: '', 'nuit-court': '' });
});

// Le calculateur du site prend l'itinéraire et le prix du trajet de l'appli : la fonction `devis` du serveur de l'appli
// (Supabase), appelée côté serveur avec les adresses choisies. Ici, hors mock : la fonction est simulée par `fetch`.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Readable } = require('stream');

process.chdir(fs.mkdtempSync(path.join(os.tmpdir(), 'fd-devis-')));
delete process.env.MOCK_EXTERNAL;
delete process.env.VERCEL_ENV;
process.env.FD_SUPABASE_URL = 'https://appli.example.supabase.co/';
process.env.FD_SUPABASE_ANON_KEY = 'cle-anon';

const ROOT = path.join(__dirname, '..');
const quote = require(path.join(ROOT, 'api/quote.js'));
const devis = require(path.join(ROOT, 'lib/devis.js'));
const grille = require(path.join(ROOT, 'lib/grille.js'));
const apiGrille = require(path.join(ROOT, 'api/grille.js'));

const GDL = 'Gare de Lyon, 75012 Paris', ORLY4 = 'Aéroport d’Orly – Orly 4, 91550 Paray-Vieille-Poste';
let appels = [], reponse, lecturesGrille = [];
// La grille en production (grilles_tarifs, lecture anon) : la version 3 du 01/12/2026.
let grilleProd = { status: 200, corps: [{ version: 3, grille: { kmCentimes: { colis: 180, course: 200 }, nuitCentimes: 1000, bagageCentimes: 500, seuilDixiemesKm: 100, kmCourtColisCentimes: 270, forfaitCourseCentimes: 3000 } }] };
// Les horaires de service du gérant (reglages, cle = horaires, lecture anon).
let horairesProd = { status: 200, corps: [{ valeur: { debut: '08:00', fin: '00:00' } }] }, lecturesHoraires = [];
const fetchAppli = async (url, init) => {
  if (String(url).includes('/rest/v1/reglages')) {
    lecturesHoraires.push({ url, init });
    if (horairesProd === 'injoignable') throw new TypeError('fetch failed');
    return { ok: horairesProd.status === 200, status: horairesProd.status, json: async () => horairesProd.corps };
  }
  if (String(url).includes('/rest/v1/grilles_tarifs')) {
    lecturesGrille.push({ url, init });
    return { ok: grilleProd.status === 200, status: grilleProd.status, json: async () => grilleProd.corps };
  }
  appels.push({ url, init, corps: JSON.parse(init.body) });
  return { ok: reponse.status === 200, status: reponse.status, json: async () => reponse.corps };
};
global.fetch = fetchAppli;
const devisAppli = (km, cents, label, lignes = [{ key: 'km', label, amount: cents / 100 }]) => ({
  status: 200,
  corps: {
    mode: 'course', distanceKm: km, durationMin: 24, geometry: { type: 'LineString', coordinates: [[2.37, 48.84], [2.36, 48.73]] },
    depart: { libelle: GDL, lon: 2.37, lat: 48.84 }, arrivee: { libelle: ORLY4, lon: 2.36, lat: 48.73 },
    nuit: false, bagage: 'aucun', totalCentimes: cents, trajetCentimes: cents, motos: 1,
    lignes, grilleVersion: 2,
  },
});

function call(handler, body) {
  return new Promise((resolve) => {
    const req = Readable.from([Buffer.from(JSON.stringify(body))]);
    req.method = 'POST';
    req.headers = { host: 'localhost:3000', 'x-forwarded-for': '203.0.113.' + Math.floor(Math.random() * 250) };
    const res = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(s) { resolve({ status: this.statusCode, json: JSON.parse(s) }); } };
    handler(req, res);
  });
}

test('la fonction devis de l’appli : adresses envoyées telles quelles, à une heure de jour, sans bagage', async () => {
  appels = []; reponse = devisAppli(17.7, 3540, '17,7 km × 2,00 €');
  const it = await devis.itineraire('course', GDL, ORLY4);
  assert.equal(appels.length, 1);
  const a = appels[0];
  assert.equal(a.url, 'https://appli.example.supabase.co/functions/v1/devis');
  assert.equal(a.init.method, 'POST');
  assert.equal(a.init.headers.apikey, 'cle-anon');
  assert.equal(a.init.headers.authorization, 'Bearer cle-anon');
  assert.deepEqual([a.corps.mode, a.corps.depart, a.corps.arrivee, a.corps.bagage], ['course', { libelle: GDL }, { libelle: ORLY4 }, 'aucun']);
  assert.equal(a.corps.quand.type, 'plus_tard');
  assert.equal(a.corps.quand.heure, '12:00');
  assert.match(a.corps.quand.date, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(it.distanceKm, 17.7);
  assert.equal(it.durationMin, 24);
  assert.deepEqual(it.trajet, { cents: 3540, lignes: [{ key: 'km', label: '17,7 km × 2,00 €', amount: 35.4 }] });
});

test('quote : la distance et le prix du trajet de l’appli (Gare de Lyon → Orly 4 = 17,7 km = 35,40 €)', async () => {
  reponse = devisAppli(17.7, 3540, '17,7 km × 2,00 €');
  const r = await call(quote, { mode: 'course', from: { lon: 2.37, lat: 48.84, label: GDL }, to: { lon: 2.36, lat: 48.73, label: ORLY4 }, bagages: 0 });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.distanceKm, 17.7);
  assert.equal(r.json.price.total, 35.4);
  assert.deepEqual(r.json.price.lines, [{ key: 'km', label: '17,7 km × 2,00 €', amount: 35.4 }]);
  // les bagages du site s'ajoutent au trajet de l'appli (+5 € chacun)
  const b = await call(quote, { mode: 'course', from: { lon: 2.37, lat: 48.84, label: GDL }, to: { lon: 2.36, lat: 48.73, label: ORLY4 }, bagages: 2 });
  assert.equal(b.json.price.total, 45.4);
  assert.deepEqual(b.json.price.lines.map(l => l.key), ['km', 'bagage', 'bagage']);
});

test('quote : grille du 01/12/2026, le forfait et les km au-delà de l’appli comptés une fois (Gare de Lyon → Orly 4 = 16,3 km = 42,60 €)', async () => {
  const lignes = [{ key: 'base', label: 'Forfait jusqu’à 10\u00a0km', amount: 30 }, { key: 'km', label: '6,3 km au-delà de 10\u00a0km × 2,00\u00a0€', amount: 12.6 }];
  reponse = devisAppli(16.3, 4260, null, lignes);
  const r = await call(quote, { mode: 'course', from: { lon: 2.37, lat: 48.84, label: GDL }, to: { lon: 2.36, lat: 48.73, label: ORLY4 }, bagages: 0 });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  assert.equal(r.json.price.total, 42.6);
  assert.deepEqual(r.json.price.lines, lignes);
  const b = await call(quote, { mode: 'course', from: { lon: 2.37, lat: 48.84, label: GDL }, to: { lon: 2.36, lat: 48.73, label: ORLY4 }, bagages: 1 });
  assert.equal(b.json.price.total, 47.6);
  assert.deepEqual(b.json.price.lines.map(l => l.key), ['base', 'km', 'bagage']);
  // sous 10 km, le forfait seul
  reponse = devisAppli(2.9, 3000, null, [{ key: 'base', label: 'Forfait jusqu’à 10\u00a0km', amount: 30 }]);
  const c = await call(quote, { mode: 'course', from: { lon: 2.37, lat: 48.84, label: GDL }, to: { lon: 2.36, lat: 48.73, label: ORLY4 }, bagages: 0 });
  assert.equal(c.json.price.total, 30);
  assert.deepEqual(c.json.price.lines.map(l => l.key), ['base']);
});

test('quote : sans adresse choisie dans la liste, refusé sans appeler l’appli', async () => {
  appels = [];
  const r = await call(quote, { mode: 'course', from: { lon: 2.37, lat: 48.84 }, to: { lon: 2.36, lat: 48.73, label: ORLY4 } });
  assert.equal(r.status, 400);
  assert.equal(appels.length, 0);
});

test('les refus de l’appli : adresse hors Île-de-France (400), itinéraire indisponible (503), jamais un autre prix', async () => {
  reponse = { status: 400, corps: { erreur: 'Adresse hors Île-de-France', code: 'outside' } };
  await assert.rejects(devis.itineraire('course', 'Lille', ORLY4), e => e instanceof devis.DevisError && e.status === 400 && e.message === 'Adresse hors Île-de-France');
  const r = await call(quote, { mode: 'course', from: { lon: 2.37, lat: 48.84, label: 'Lille' }, to: { lon: 2.36, lat: 48.73, label: ORLY4 } });
  assert.equal(r.status, 400);
  assert.equal(r.json.price, undefined);
  reponse = { status: 503, corps: { erreur: 'Calcul du prix indisponible pour le moment.', code: 'unavailable' } };
  const u = await call(quote, { mode: 'course', from: { lon: 2.37, lat: 48.84, label: GDL }, to: { lon: 2.36, lat: 48.73, label: ORLY4 } });
  assert.equal(u.status, 503);
  assert.equal(u.json.price, undefined);
  global.fetch = async () => { throw new Error('réseau'); };
  await assert.rejects(devis.itineraire('course', GDL, ORLY4), e => e instanceof devis.DevisError && e.status === 503);
});

test('sans adresse du serveur de l’appli (variables absentes) : 503, jamais un prix calculé ailleurs', async () => {
  const url = process.env.FD_SUPABASE_URL;
  process.env.FD_SUPABASE_URL = '';
  try {
    await assert.rejects(devis.itineraire('course', GDL, ORLY4), e => e instanceof devis.DevisError && e.status === 503);
  } finally { process.env.FD_SUPABASE_URL = url; }
});

function get(handler) {
  return new Promise((resolve) => {
    const req = { method: 'GET', headers: { host: 'localhost:3000' } };
    const res = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, end(s) { resolve({ status: this.statusCode, headers: this.headers, json: JSON.parse(s) }); } };
    handler(req, res);
  });
}

test('la grille en production : dernière version de grilles_tarifs, clé anon, gardée une minute', async (t) => {
  global.fetch = fetchAppli;
  grille.oublier(); lecturesGrille = [];
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-01T18:00:00Z') });
  assert.deepEqual(await grille.supplements(), { bagageCentimes: 500, nuitCentimes: 1000 });
  const u = new URL(lecturesGrille[0].url);
  assert.equal(u.origin + u.pathname, 'https://appli.example.supabase.co/rest/v1/grilles_tarifs');
  assert.equal(u.searchParams.get('order'), 'version.desc');
  assert.equal(u.searchParams.get('limit'), '1');
  assert.equal(lecturesGrille[0].init.headers.apikey, 'cle-anon');
  await grille.supplements();
  assert.equal(lecturesGrille.length, 1);
  t.mock.timers.tick(61 * 1000);
  grilleProd = { status: 200, corps: [{ version: 4, grille: { ...grilleProd.corps[0].grille, bagageCentimes: 700, nuitCentimes: 1500 } }] };
  assert.deepEqual(await grille.supplements(), { bagageCentimes: 700, nuitCentimes: 1500 });
  assert.equal(lecturesGrille.length, 2);
  grilleProd = { status: 200, corps: [{ version: 3, grille: { kmCentimes: { colis: 180, course: 200 }, nuitCentimes: 1000, bagageCentimes: 500, seuilDixiemesKm: 100, kmCourtColisCentimes: 270, forfaitCourseCentimes: 3000 } }] };
  grille.oublier();
});

test('quote : le bagage et la nuit de la grille en production (changée par le gérant : le prix suit)', async () => {
  global.fetch = fetchAppli;
  const lignes = [{ key: 'base', label: 'Forfait jusqu’à 10\u00a0km', amount: 30 }, { key: 'km', label: '6,3 km au-delà de 10\u00a0km × 2,00\u00a0€', amount: 12.6 }];
  reponse = devisAppli(16.3, 4260, null, lignes);
  const sauve = grilleProd;
  grilleProd = { status: 200, corps: [{ version: 4, grille: { ...sauve.corps[0].grille, bagageCentimes: 800, nuitCentimes: 1200 } }] };
  grille.oublier();
  try {
    const r = await call(quote, { mode: 'course', from: { lon: 2.37, lat: 48.84, label: GDL }, to: { lon: 2.36, lat: 48.73, label: ORLY4 }, bagages: 1 });
    assert.equal(r.status, 200, JSON.stringify(r.json));
    assert.deepEqual(r.json.supplements, { bagageCentimes: 800, nuitCentimes: 1200 });
    assert.equal(r.json.price.total, 50.6);
    // la nuit, ajoutée par la page avec les suppléments renvoyés : 42,60 + 8 + 12
    const P = require(path.join(ROOT, 'assets/pricing.js'));
    assert.equal(P.priceWithTrajet({ mode: 'course', km: 16.3, bagages: 1, night: true, supplements: r.json.supplements }, r.json.trajet).total, 62.6);
  } finally { grilleProd = sauve; grille.oublier(); }
});

test('grille illisible ou injoignable : quote 503, jamais un autre prix ; /api/grille 503', async () => {
  global.fetch = fetchAppli;
  reponse = devisAppli(16.3, 4260, null, [{ key: 'base', label: 'Forfait', amount: 30 }, { key: 'km', label: 'km', amount: 12.6 }]);
  const sauve = grilleProd;
  try {
    for (const g of [{ status: 500, corps: { message: 'x' } }, { status: 200, corps: [] }, { status: 200, corps: [{ version: 9, grille: { bagageCentimes: 'cinq' } }] }]) {
      grilleProd = g; grille.oublier();
      const r = await call(quote, { mode: 'course', from: { lon: 2.37, lat: 48.84, label: GDL }, to: { lon: 2.36, lat: 48.73, label: ORLY4 }, bagages: 1 });
      assert.equal(r.status, 503, JSON.stringify(r.json));
      assert.equal(r.json.price, undefined);
      const a = await get(apiGrille);
      assert.equal(a.status, 503);
      assert.equal(a.headers['cache-control'], 'no-store');
    }
  } finally { grilleProd = sauve; grille.oublier(); }
});

test('/api/grille : tous les montants de la grille, mis en cache une minute par le CDN', async () => {
  global.fetch = fetchAppli;
  grille.oublier();
  const a = await get(apiGrille);
  assert.equal(a.status, 200);
  assert.deepEqual(a.json, { ok: true, bagageCentimes: 500, nuitCentimes: 1000, forfaitCourseCentimes: 3000, kmCourseCentimes: 200, kmCourtColisCentimes: 270, kmColisCentimes: 180, seuilDixiemesKm: 100, horaires: { debut: '08:00', fin: '00:00' } });
  assert.match(a.headers['cache-control'], /s-maxage=60/);
});

test('le devis de l’appli annonce une autre version de la grille : les suppléments relus aussitôt (jamais deux versions mêlées)', async (t) => {
  global.fetch = fetchAppli;
  grille.oublier(); lecturesGrille = [];
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-01T18:00:00Z') });
  const lignes = [{ key: 'base', label: 'Forfait', amount: 30 }, { key: 'km', label: 'km', amount: 12.6 }];
  reponse = devisAppli(16.3, 4260, null, lignes);
  reponse.corps.grilleVersion = 3;
  const corps = { mode: 'course', from: { lon: 2.37, lat: 48.84, label: GDL }, to: { lon: 2.36, lat: 48.73, label: ORLY4 }, bagages: 1 };
  assert.equal((await call(quote, corps)).json.price.total, 47.6);
  assert.equal(lecturesGrille.length, 1);
  assert.equal((await call(quote, corps)).json.price.total, 47.6);
  assert.equal(lecturesGrille.length, 1);   // même version : la grille gardée
  // le gérant passe le bagage à 9 € (version 4) : dans la minute, le devis suivant prend déjà 9 €
  const sauve = grilleProd;
  grilleProd = { status: 200, corps: [{ version: 4, grille: { ...sauve.corps[0].grille, bagageCentimes: 900 } }] };
  reponse.corps.grilleVersion = 4;
  try {
    const r = await call(quote, corps);
    assert.equal(r.json.price.total, 51.6);
    assert.deepEqual(r.json.supplements, { bagageCentimes: 900, nuitCentimes: 1000 });
  } finally { grilleProd = sauve; grille.oublier(); }
});

test('une grille que l’appli accepte mais dont les textes de la page ne sauraient rien faire : le calcul passe, /api/grille 503 (textes de départ)', async () => {
  global.fetch = fetchAppli;
  const sauve = grilleProd;
  try {
    // une forme d'avant (retour en arrière par une nouvelle version), puis un seuil à 0
    for (const g of [{ kmCourtCentimes: { course: 300, colis: 270 }, kmCentimes: { course: 200, colis: 180 }, seuilDixiemesKm: 100, bagageCentimes: 500, nuitCentimes: 1000 },
                     { ...sauve.corps[0].grille, seuilDixiemesKm: 0 }]) {
      grilleProd = { status: 200, corps: [{ version: 5, grille: g }] }; grille.oublier();
      assert.deepEqual(await grille.supplements(), { bagageCentimes: 500, nuitCentimes: 1000 }, JSON.stringify(g));
      const a = await get(apiGrille);
      assert.equal(a.status, 503);
    }
  } finally { grilleProd = sauve; grille.oublier(); }
});

test('horaires du gérant : reglages (cle = horaires) lus avec la clé anon, gardés une minute ; renvoyés par /api/grille et quote', async (t) => {
  global.fetch = fetchAppli;
  grille.oublier(); lecturesHoraires = [];
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-16T18:00:00Z') });
  const sauve = horairesProd;
  try {
    horairesProd = { status: 200, corps: [{ valeur: { debut: '07:00', fin: '02:00' } }] };
    assert.deepEqual(await grille.horaires(), { debut: '07:00', fin: '02:00' });
    assert.equal(lecturesHoraires.length, 1);
    assert.equal(lecturesHoraires[0].url, 'https://appli.example.supabase.co/rest/v1/reglages?select=valeur&cle=eq.horaires');
    assert.equal(lecturesHoraires[0].init.headers.apikey, 'cle-anon');
    assert.equal(lecturesHoraires[0].init.headers.authorization, 'Bearer cle-anon');
    // gardés une minute
    horairesProd = { status: 200, corps: [{ valeur: { debut: '00:00', fin: '00:00' } }] };
    assert.deepEqual(await grille.horaires(), { debut: '07:00', fin: '02:00' });
    assert.equal(lecturesHoraires.length, 1);
    t.mock.timers.tick(60 * 1000);
    assert.deepEqual(await grille.horaires(), { debut: '00:00', fin: '00:00' });
    assert.equal(lecturesHoraires.length, 2);
    // /api/grille et quote : les horaires lus
    const a = await get(apiGrille);
    assert.equal(a.status, 200);
    assert.deepEqual(a.json.horaires, { debut: '00:00', fin: '00:00' });
    reponse = devisAppli(16.3, 4260, null, [{ key: 'base', label: 'Forfait', amount: 30 }, { key: 'km', label: 'km', amount: 12.6 }]);
    const q = await call(quote, { mode: 'course', from: { lon: 2.37, lat: 48.84, label: GDL }, to: { lon: 2.36, lat: 48.73, label: ORLY4 } });
    assert.equal(q.status, 200);
    assert.deepEqual(q.json.horaires, { debut: '00:00', fin: '00:00' });
  } finally { horairesProd = sauve; grille.oublier(); }
});

test('horaires illisibles ou injoignables : 08:00–00:00 (les horaires d’avant), jamais un devis bloqué', async () => {
  global.fetch = fetchAppli;
  const sauve = horairesProd;
  try {
    for (const h of ['injoignable', { status: 500, corps: { message: 'x' } }, { status: 200, corps: [] }, { status: 200, corps: [{ valeur: null }] },
                     { status: 200, corps: [{ valeur: { debut: '7h', fin: '02:00' } }] }, { status: 200, corps: [{ valeur: { debut: '07:00', fin: '24:00' } }] }]) {
      horairesProd = h; grille.oublier();
      assert.deepEqual(await grille.horaires(), { debut: '08:00', fin: '00:00' }, JSON.stringify(h));
      reponse = devisAppli(16.3, 4260, null, [{ key: 'base', label: 'Forfait', amount: 30 }, { key: 'km', label: 'km', amount: 12.6 }]);
      const q = await call(quote, { mode: 'course', from: { lon: 2.37, lat: 48.84, label: GDL }, to: { lon: 2.36, lat: 48.73, label: ORLY4 } });
      assert.equal(q.status, 200, JSON.stringify(h));
      assert.deepEqual(q.json.horaires, { debut: '08:00', fin: '00:00' });
    }
    // grille indisponible : /api/grille 503, mais avec les horaires (la nuit de la page reste juste)
    horairesProd = { status: 200, corps: [{ valeur: { debut: '07:00', fin: '02:00' } }] };
    const g = grilleProd;
    grilleProd = { status: 500, corps: { message: 'x' } }; grille.oublier();
    const a = await get(apiGrille);
    assert.equal(a.status, 503);
    assert.deepEqual(a.json.horaires, { debut: '07:00', fin: '02:00' });
    grilleProd = g;
  } finally { horairesProd = sauve; grille.oublier(); }
});

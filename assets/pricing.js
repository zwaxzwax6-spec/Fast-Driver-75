/* Fast Driver 75 — grille tarifaire et règles horaires.
   Fichier partagé : chargé tel quel par le navigateur (window.FDPricing)
   et par les fonctions serveur (require). Le serveur fait toujours foi. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FDPricing = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var TZ = 'Europe/Paris';
  // Grille du 01/12/2026 : course au forfait jusqu'à 10 km inclus, puis le prix du km au-delà des 10 km ;
  // colis au prix du km sur toute la distance (2,70 € sous 10 km, 1,80 € à partir de 10 km).
  var SEUIL_TENTHS = 100;         // 10,0 km
  var FORFAIT_COURSE_CENTS = 3000;                    // course jusqu'à 10 km inclus
  var RATE_COURT_COLIS_CENTS = 270;                   // colis : €/km sous 10 km
  var RATE_CENTS = { course: 200, colis: 180 };       // course : €/km au-delà de 10 km ; colis : €/km à partir de 10 km
  // Le bagage (par bagage, dès le 1er) et la nuit : ceux de la grille en production (lib/grille.js, /api/grille), jamais ici.
  var MAX_BAGAGES = 3;
  var NIGHT_NOTICE_MS = 24 * 3600 * 1000;
  var IDF = ['75', '77', '78', '91', '92', '93', '94', '95'];

  function toTenths(km) { return Math.round(Number((km * 10).toFixed(6))); }
  function roundKm(km) { return toTenths(km) / 10; }

  function fmtEur(amount) {
    return amount.toFixed(2).replace('.', ',') + ' €';
  }
  function fmtKm(km) { return roundKm(km).toFixed(1).replace('.', ','); }

  /* Les suppléments de la grille en production : { bagageCentimes, nuitCentimes } (centimes entiers), ou null si invalides. */
  function supplementsDe(g) {
    var ok = function (n) { return typeof n === 'number' && n % 1 === 0 && n >= 0 && n <= 100000; };
    return g && ok(g.bagageCentimes) && ok(g.nuitCentimes) ? { bagageCentimes: g.bagageCentimes, nuitCentimes: g.nuitCentimes } : null;
  }

  /* Tous les montants de la grille en production (forme du 01/12/2026), pour les textes de la page, ou null si invalides. */
  function montantsDe(g) {
    var sup = supplementsDe(g), km = g && g.kmCentimes;
    var ok = function (n) { return typeof n === 'number' && n % 1 === 0 && n > 0 && n <= 100000; };
    if (!sup || !km || !ok(g.forfaitCourseCentimes) || !ok(km.course) || !ok(g.kmCourtColisCentimes) || !ok(km.colis) || !ok(g.seuilDixiemesKm)) return null;
    return {
      bagageCentimes: sup.bagageCentimes, nuitCentimes: sup.nuitCentimes,
      forfaitCourseCentimes: g.forfaitCourseCentimes, kmCourseCentimes: km.course,
      kmCourtColisCentimes: g.kmCourtColisCentimes, kmColisCentimes: km.colis, seuilDixiemesKm: g.seuilDixiemesKm
    };
  }

  /* Les montants des textes de la page ([data-grille]), en centimes, dont les exemples de 15 km. */
  function textesGrille(m) {
    var t = 150, s = m.seuilDixiemesKm;
    return {
      bagage: m.bagageCentimes, nuit: m.nuitCentimes, forfait: m.forfaitCourseCentimes,
      'km-course': m.kmCourseCentimes, 'km-court-colis': m.kmCourtColisCentimes, 'km-colis': m.kmColisCentimes,
      'ex-course': Math.round(m.forfaitCourseCentimes + Math.max(0, t - s) * m.kmCourseCentimes / 10),
      'ex-colis': Math.round(t * (t < s ? m.kmCourtColisCentimes : m.kmColisCentimes) / 10)
    };
  }

  /* « 5 € », « 7,50 € » (espace insécable), comme les textes de la page. */
  function fmtSupplement(cents) {
    return (cents % 100 ? (cents / 100).toFixed(2).replace('.', ',') : String(cents / 100)) + '\u00a0€';
  }

  /* opts.supplements : ceux de la grille en production, exigés dès qu'il y a un bagage ou la nuit. */
  function computePrice(opts) {
    var mode = opts.mode, km = Number(opts.km);
    if (!RATE_CENTS[mode]) throw new Error('mode invalide');
    if (!isFinite(km) || km < 0) throw new Error('distance invalide');
    var bagages = mode === 'course' ? Number(opts.bagages || 0) : 0;
    if (!(bagages >= 0 && bagages <= MAX_BAGAGES && bagages % 1 === 0)) throw new Error('bagages invalides');

    var sup = supplementsDe(opts.supplements);
    if ((bagages || opts.night) && !sup) throw new Error('grille absente');

    var t = toTenths(km);
    var lines;
    if (mode === 'course') {
      lines = [{ key: 'base', label: 'Forfait jusqu’à 10 km', cents: FORFAIT_COURSE_CENTS }];
      if (t > SEUIL_TENTHS) lines.push({ key: 'km', label: fmtKm((t - SEUIL_TENTHS) / 10) + ' km au-delà de 10 km × ' + fmtEur(RATE_CENTS.course / 100), cents: (t - SEUIL_TENTHS) * RATE_CENTS.course / 10 });
    } else {
      var rate = t < SEUIL_TENTHS ? RATE_COURT_COLIS_CENTS : RATE_CENTS.colis;   // sur toute la distance
      lines = [{ key: 'km', label: fmtKm(t / 10) + ' km × ' + fmtEur(rate / 100), cents: t * rate / 10 }];
    }
    for (var i = 0; i < bagages; i++) {
      lines.push({ key: 'bagage', label: 'Bagage ' + (i + 1), cents: sup.bagageCentimes });
    }
    if (opts.night) lines.push({ key: 'nuit', label: 'Prise en charge de nuit (00h – 8h)', cents: sup.nuitCentimes });

    var total = 0;
    lines = lines.map(function (l) {
      var c = Math.round(l.cents);
      total += c;
      return { key: l.key, label: l.label, amount: c / 100 };
    });
    return { mode: mode, km: t / 10, bagages: bagages, night: !!opts.night, lines: lines, total: total / 100 };
  }

  /* Le prix avec le trajet de l'appli (fonction `devis` de son serveur : sa distance et le prix du km de la grille en vigueur),
     plus les bagages et la nuit du site. Sans trajet du serveur : la grille embarquée. */
  function priceWithTrajet(opts, trajet) {
    var p = computePrice(opts);
    if (!trajet) return p;
    var sup = p.lines.filter(function (l) { return l.key === 'bagage' || l.key === 'nuit'; });   // le trajet (forfait, km) vient du serveur
    var cents = sup.reduce(function (s, l) { return s + Math.round(l.amount * 100); }, trajet.cents);
    p.lines = trajet.lignes.map(function (l) { return { key: l.key, label: l.label, amount: l.amount }; }).concat(sup);
    p.total = cents / 100;
    return p;
  }

  var fmt = null;
  function parisParts(ms) {
    fmt = fmt || new Intl.DateTimeFormat('en-GB', {
      timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    });
    var p = {};
    fmt.formatToParts(new Date(ms)).forEach(function (x) { p[x.type] = Number(x.value); });
    return p;
  }
  function pad(n) { return (n < 10 ? '0' : '') + n; }

  /* Décalage (ms) de Europe/Paris par rapport à UTC à l'instant donné. */
  function parisOffset(ms) {
    var p = parisParts(ms);
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
  }

  /* Date du jour (AAAA-MM-JJ) et heure (HH:MM) à Paris. */
  function todayParis(now) {
    var p = parisParts((now || new Date()).getTime());
    return p.year + '-' + pad(p.month) + '-' + pad(p.day);
  }
  function nowParisHm(now) {
    var p = parisParts((now || new Date()).getTime());
    return pad(p.hour) + ':' + pad(p.minute);
  }

  var DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
  var TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

  /* Heure « murale » de Paris (date AAAA-MM-JJ, heure HH:MM) -> Date (instant UTC). */
  function parisWallToUtc(date, time) {
    var d = DATE_RE.exec(date || ''), t = TIME_RE.exec(time || '');
    if (!d || !t) return null;
    var guess = Date.UTC(+d[1], +d[2] - 1, +d[3], +t[1], +t[2]);
    var check = new Date(guess);
    if (check.getUTCMonth() !== +d[2] - 1 || check.getUTCDate() !== +d[3]) return null;
    var ms = guess - parisOffset(guess);
    ms = guess - parisOffset(ms);
    return new Date(ms);
  }

  /* Vérifie une prise en charge : nuit (00h00–07h59) et délai de 24 h. */
  function checkPickup(date, time, now) {
    var at = parisWallToUtc(date, time);
    if (!at) return { night: false, error: 'invalide', at: null };
    var hour = Number(time.slice(0, 2));
    var night = hour < 8;
    var nowMs = (now || new Date()).getTime();
    var error = null;
    if (at.getTime() <= nowMs) error = 'passe';
    else if (night && at.getTime() - nowMs < NIGHT_NOTICE_MS) error = 'nuit24h';
    return { night: night, error: error, at: at };
  }

  var PICKUP_MESSAGES = {
    invalide: 'Choisissez une date et une heure valides.',
    passe: 'Cette date est déjà passée : choisissez une heure à venir.',
    nuit24h: 'Les prises en charge entre 00h00 et 07h59 se réservent au moins 24h à l’avance.'
  };

  function isIdfPostcode(cp) {
    return typeof cp === 'string' && /^\d{5}$/.test(cp) && IDF.indexOf(cp.slice(0, 2)) !== -1;
  }

  return {
    TZ: TZ,
    MAX_BAGAGES: MAX_BAGAGES,
    supplementsDe: supplementsDe,
    montantsDe: montantsDe,
    textesGrille: textesGrille,
    fmtSupplement: fmtSupplement,
    computePrice: computePrice,
    priceWithTrajet: priceWithTrajet,
    roundKm: roundKm,
    fmtEur: fmtEur,
    fmtKm: fmtKm,
    parisWallToUtc: parisWallToUtc,
    checkPickup: checkPickup,
    PICKUP_MESSAGES: PICKUP_MESSAGES,
    isIdfPostcode: isIdfPostcode,
    todayParis: todayParis,
    nowParisHm: nowParisHm
  };
});

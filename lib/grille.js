'use strict';

/* Les montants de la grille en production (le bagage et la nuit du calcul, tous ceux des textes de la page) : la dernière version de `grilles_tarifs` du serveur de l'appli (Supabase),
   lue avec la clé anon (lecture publique), comme le prix du trajet (lib/devis.js). Gardée une minute par instance, et relue
   dès que le devis de l'appli annonce une autre version (le trajet et les suppléments d'une même version).
   Sans réponse valable : une erreur, jamais un autre prix. */
var P = require('../assets/pricing.js');
var envMod = require('./env');

var TIMEOUT_MS = 10000;
var DUREE_MS = 60 * 1000;
var INDISPONIBLE = 'Calcul du prix indisponible pour le moment.';

function GrilleError(message, code) { this.status = 503; this.message = message; this.code = code; }

var cache = null;   // { at, version, supplements, montants }

async function lire() {
  if (envMod.isMock()) return lue(null, require('./fixtures/grille.json'));   // mode local : la grille des tests
  var url = envMod.env('FD_SUPABASE_URL', ''), cle = envMod.env('FD_SUPABASE_ANON_KEY', '');
  if (!url || !cle) throw new GrilleError(INDISPONIBLE, 'config');
  var r, j;
  try {
    r = await fetch(url.replace(/\/+$/, '') + '/rest/v1/grilles_tarifs?select=version,grille&order=version.desc&limit=1', {
      headers: { apikey: cle, authorization: 'Bearer ' + cle, accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    j = await r.json().catch(function () { return null; });
  } catch (e) {
    console.error('[grille] serveur de l’appli injoignable', e && e.message);
    throw new GrilleError(INDISPONIBLE, 'unavailable');
  }
  var lu = r.status === 200 && Array.isArray(j) && j[0] ? lue(j[0].version, j[0].grille) : null;
  if (!lu) {
    console.error('[grille] réponse inattendue', r.status);
    throw new GrilleError(INDISPONIBLE, 'grille');
  }
  return lu;
}

/* Le calcul n'a besoin que du bagage et de la nuit : une grille que l'appli accepte (forme d'avant, seuil à 0…)
   ne bloque pas les devis ; seuls les textes de la page (montants, null) gardent alors leur texte de départ. */
function lue(version, g) {
  var sup = P.supplementsDe(g);
  return sup ? { version: version, supplements: sup, montants: P.montantsDe(g) } : null;
}

async function lecture(version) {
  var autre = version != null && cache && cache.version !== version;
  if (cache && !autre && Date.now() - cache.at < DUREE_MS) return cache;
  cache = await lire();
  cache.at = Date.now();
  return cache;
}

/* { bagageCentimes, nuitCentimes } ; `version` : celle du devis de l'appli, si connue. */
async function supplements(version) {
  return (await lecture(version)).supplements;
}

/* Tous les montants des textes de la page (P.montantsDe). */
async function montants() {
  var m = (await lecture()).montants;
  if (!m) throw new GrilleError(INDISPONIBLE, 'textes');
  return m;
}

/* Les horaires de service du gérant (réglage `horaires` du serveur de l'appli : { debut, fin } en HH:MM, fin après minuit
   ou 24 h sur 24 possibles), lus comme la grille (clé anon, une minute par instance, fixture en mode mock). La nuit est en dehors.
   Sans réponse valable : les horaires d'avant les réglages (08:00–00:00), jamais une erreur — le devis n'est jamais bloqué. */
var cacheHoraires = null;   // { at, horaires }

async function lireHoraires() {
  if (envMod.isMock()) return P.horairesDe(require('./fixtures/horaires.json'));
  var url = envMod.env('FD_SUPABASE_URL', ''), cle = envMod.env('FD_SUPABASE_ANON_KEY', '');
  if (!url || !cle) return null;
  try {
    var r = await fetch(url.replace(/\/+$/, '') + '/rest/v1/reglages?select=valeur&cle=eq.horaires', {
      headers: { apikey: cle, authorization: 'Bearer ' + cle, accept: 'application/json' },
      signal: AbortSignal.timeout(TIMEOUT_MS)
    });
    var j = await r.json().catch(function () { return null; });
    var h = r.status === 200 && Array.isArray(j) && j[0] ? P.horairesDe(j[0].valeur) : null;
    if (!h) console.error('[grille] horaires : réponse inattendue', r.status);
    return h;
  } catch (e) {
    console.error('[grille] horaires : serveur de l’appli injoignable', e && e.message);
    return null;
  }
}

/* { debut, fin } : toujours une valeur. */
async function horaires() {
  if (!cacheHoraires || Date.now() - cacheHoraires.at >= DUREE_MS) {
    var h = await lireHoraires();
    cacheHoraires = { at: Date.now(), horaires: h || { debut: P.HORAIRES_DEFAUT.debut, fin: P.HORAIRES_DEFAUT.fin } };
  }
  return cacheHoraires.horaires;
}

function oublier() { cache = null; cacheHoraires = null; }   // tests

module.exports = { montants: montants, supplements: supplements, horaires: horaires, oublier: oublier, GrilleError: GrilleError };

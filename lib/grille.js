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

var cache = null;   // { at, version, valeur }

async function lire() {
  if (envMod.isMock()) return { version: null, valeur: P.montantsDe(require('./fixtures/grille.json')) };   // mode local : la grille des tests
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
  var m = r.status === 200 && Array.isArray(j) && j[0] ? P.montantsDe(j[0].grille) : null;
  if (!m) {
    console.error('[grille] réponse inattendue', r.status);
    throw new GrilleError(INDISPONIBLE, 'grille');
  }
  return { version: j[0].version, valeur: m };
}

/* Tous les montants (P.montantsDe) ; `version` : celle du devis de l'appli, si connue. */
async function montants(version) {
  var autre = version != null && cache && cache.version !== version;
  if (cache && !autre && Date.now() - cache.at < DUREE_MS) return cache.valeur;
  var lu = await lire();
  cache = { at: Date.now(), version: lu.version, valeur: lu.valeur };
  return lu.valeur;
}

/* { bagageCentimes, nuitCentimes } */
async function supplements(version) {
  return P.supplementsDe(await montants(version));
}

function oublier() { cache = null; }   // tests

module.exports = { montants: montants, supplements: supplements, oublier: oublier, GrilleError: GrilleError };

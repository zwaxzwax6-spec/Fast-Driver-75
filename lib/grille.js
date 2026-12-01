'use strict';

/* Le bagage et la nuit de la grille en production : la dernière version de `grilles_tarifs` du serveur de l'appli (Supabase),
   lue avec la clé anon (lecture publique), comme le prix du trajet (lib/devis.js). Gardée une minute par instance.
   Sans réponse valable : une erreur, jamais un autre prix. */
var P = require('../assets/pricing.js');
var envMod = require('./env');

var TIMEOUT_MS = 10000;
var DUREE_MS = 60 * 1000;
var INDISPONIBLE = 'Calcul du prix indisponible pour le moment.';

function GrilleError(message, code) { this.status = 503; this.message = message; this.code = code; }

var cache = null;   // { at, valeur }

async function lire() {
  if (envMod.isMock()) return P.supplementsDe(require('./fixtures/grille.json'));   // mode local : la grille des tests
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
  var sup = r.status === 200 && Array.isArray(j) && j[0] ? P.supplementsDe(j[0].grille) : null;
  if (!sup) {
    console.error('[grille] réponse inattendue', r.status);
    throw new GrilleError(INDISPONIBLE, 'grille');
  }
  return sup;
}

/* { bagageCentimes, nuitCentimes } */
async function supplements() {
  if (cache && Date.now() - cache.at < DUREE_MS) return cache.valeur;
  var valeur = await lire();
  cache = { at: Date.now(), valeur: valeur };
  return valeur;
}

function oublier() { cache = null; }   // tests

module.exports = { supplements: supplements, oublier: oublier, GrilleError: GrilleError };

'use strict';

var http = require('../lib/http');
var grille = require('../lib/grille');

/* GET : les montants de la grille en production et les horaires de service, pour les textes de la page et le calculateur (assets/grille.js). */
module.exports = async function (req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET');
    return http.send(res, 405, { ok: false, error: 'Méthode non autorisée.' });
  }
  // Les horaires de service (jamais d'erreur : 08:00–00:00 sans réponse valable), renvoyés même sans montants.
  var m, h = await grille.horaires();
  try {
    m = await grille.montants();
  } catch (e) {
    if (!(e instanceof grille.GrilleError)) console.error('[api/grille]', e && e.stack || e);
    return http.send(res, 503, { ok: false, error: 'Tarifs indisponibles pour le moment.', horaires: h });
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=60');
  res.end(JSON.stringify(Object.assign({ ok: true }, m, { horaires: h })));
};

'use strict';

var http = require('../lib/http');
var grille = require('../lib/grille');

/* GET : le bagage et la nuit de la grille en production, pour les textes de la page (assets/grille.js). */
module.exports = async function (req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET');
    return http.send(res, 405, { ok: false, error: 'Méthode non autorisée.' });
  }
  var sup;
  try {
    sup = await grille.supplements();
  } catch (e) {
    if (!(e instanceof grille.GrilleError)) console.error('[api/grille]', e && e.stack || e);
    return http.send(res, 503, { ok: false, error: 'Tarifs indisponibles pour le moment.' });
  }
  res.statusCode = 200;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=300');
  res.end(JSON.stringify({ ok: true, bagageCentimes: sup.bagageCentimes, nuitCentimes: sup.nuitCentimes }));
};

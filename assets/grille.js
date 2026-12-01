/* Les montants des textes de la page ([data-grille] : forfait, prix du km, exemples, bagage, nuit) : ceux de la grille
   en production (/api/grille). Le HTML garde les montants du 01/12/2026, affichés seulement sans JavaScript ou si la grille ne répond pas. */
(function () {
  'use strict';
  var P = window.FDPricing;
  if (!P || !window.fetch || !document.querySelector('[data-grille]')) return;
  fetch('/api/grille', { headers: { accept: 'application/json' } })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (j) {
      var m = j && P.montantsDe({
        bagageCentimes: j.bagageCentimes, nuitCentimes: j.nuitCentimes, forfaitCourseCentimes: j.forfaitCourseCentimes,
        kmCentimes: { course: j.kmCourseCentimes, colis: j.kmColisCentimes }, kmCourtColisCentimes: j.kmCourtColisCentimes, seuilDixiemesKm: j.seuilDixiemesKm
      });
      if (!m) return;
      var cents = P.textesGrille(m);
      document.querySelectorAll('[data-grille]').forEach(function (el) {
        var c = cents[el.getAttribute('data-grille')];
        if (c !== undefined) el.textContent = P.fmtSupplement(c);
      });
    })
    .catch(function () {});
})();

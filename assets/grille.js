/* Les textes du bagage et de la nuit ([data-grille]) : les montants de la grille en production (/api/grille).
   Le HTML garde les montants du 01/12/2026, affichés seulement sans JavaScript ou si la grille ne répond pas. */
(function () {
  'use strict';
  var P = window.FDPricing;
  if (!P || !window.fetch || !document.querySelector('[data-grille]')) return;
  fetch('/api/grille', { headers: { accept: 'application/json' } })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (j) {
      var sup = j && P.supplementsDe(j);
      if (!sup) return;
      var cents = { bagage: sup.bagageCentimes, nuit: sup.nuitCentimes };
      document.querySelectorAll('[data-grille]').forEach(function (el) {
        var c = cents[el.getAttribute('data-grille')];
        if (c !== undefined) el.textContent = P.fmtSupplement(c);
      });
    })
    .catch(function () {});
})();

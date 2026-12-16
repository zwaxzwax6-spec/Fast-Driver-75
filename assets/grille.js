/* Les montants des textes de la page ([data-grille] : forfait, prix du km, exemples, bagage, nuit) : ceux de la grille
   en production (/api/grille). Le HTML garde les montants du 01/12/2026, affichés seulement sans JavaScript ou si la grille ne répond pas.
   Les heures des textes ([data-horaires] : horaires de service, heures de nuit) : les horaires de service du gérant, renvoyés
   avec la grille ; en 24 h sur 24, les mentions de nuit ([data-nuit]) sont masquées. Le HTML garde les horaires 08:00–00:00.
   Les horaires lus sont aussi posés pour le calculateur (window.FDHoraires, événement « fd:horaires »). */
(function () {
  'use strict';
  var P = window.FDPricing;
  if (!P || !window.fetch || !document.querySelector('[data-grille], [data-horaires], [data-nuit], #calc-form')) return;
  fetch('/api/grille', { headers: { accept: 'application/json' } })
    .then(function (r) { return r.json().catch(function () { return null; }).then(function (j) { return { ok: r.ok, j: j }; }); })
    .then(function (x) {
      var j = x.j;
      var h = j && P.horairesDe(j.horaires);
      if (h) {
        var t = P.textesHoraires(h);
        document.querySelectorAll('[data-horaires]').forEach(function (el) {
          var v = t[el.getAttribute('data-horaires')];
          if (typeof v === 'string' && v) el.textContent = v;
        });
        document.querySelectorAll('[data-nuit]').forEach(function (el) { el.style.display = t.h24 ? 'none' : ''; });
        window.FDHoraires = h;
        if (typeof CustomEvent === 'function') document.dispatchEvent(new CustomEvent('fd:horaires'));
      }
      var m = x.ok && j && P.montantsDe({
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

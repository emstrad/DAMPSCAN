/* A survey company's own panels (BH Damp Survey first, the owner, 20 Dec 2026, and each company after it in
   lib/survey-brands.js): its own Growth, Last week and SEO, and Payouts where it pays out through Stripe. The company's
   money, tax and bank check are Damp Surveying Limited's, on ATi and DampScan's. Runs before company-tabs.js. */
(function (global) {
  'use strict';
  var A = global.DSAREA, S = global.DSSURVEY;
  if (!A || !S || !S.own(A.area)) return;
  var KEEP = ['tab-growth', 'tab-week', 'tab-seo'];
  document.querySelectorAll('main > [id^="tab-"]').forEach(function (p) { if (KEEP.indexOf(p.id) === -1) p.remove(); });
  /* Payouts (company-payouts.js): what went to each person through Stripe, and what is left to pay by hand. */
  if (!S.businesses[A.area].payouts) return;
  var p = document.createElement('div'), week = document.getElementById('tab-week'); p.id = 'tab-payouts'; p.hidden = true; week.parentNode.insertBefore(p, week.nextSibling);
})(window);

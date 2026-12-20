/* BH Damp Survey's Company tab (the owner, 20 Dec 2026): its own Growth and Week, and its Website,
   Insights and Records. The company's money, tax and bank check are Damp Surveying Limited's, on
   ATi and DampScan's Company. Runs before the tabs are drawn as a switch. */
(function (global) {
  'use strict';
  var A = global.DSAREA;
  if (!A || A.area !== 'bh') return;
  var KEEP = ['growth', 'week'];
  document.querySelectorAll('.co-tabs [data-tab]').forEach(function (b) {
    if (KEEP.indexOf(b.dataset.tab) !== -1) return;
    var panel = document.getElementById('tab-' + b.dataset.tab);
    if (panel) panel.remove();
    b.remove();
  });
  document.querySelectorAll('.co-tabs a[href*="area=damp"]').forEach(function (a) { a.href = a.href.replace('area=damp', 'area=bh'); });
})(window);

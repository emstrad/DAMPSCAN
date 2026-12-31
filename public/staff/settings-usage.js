/* "Most used pages (last 30 days)" on Settings, for an admin: which staff
   screens people actually open, from the page-view count shell.js sends.
   Anyone else is refused by the route, and the panel stays hidden. */
(function (global) {
  'use strict';

  var U = global.DSUI;
  var AREA = function (a) { return a === 'roofing' ? 'Verge Roofing' : a === 'ac' ? 'CoolRight' : global.DSSURVEY.businessName(a) || a; };
  var PAGE = { 'calendar.html': 'Today', 'dashboard.html': 'Leads', 'prices.html': 'Prices', 'jobs.html': 'Prices (old)', 'company.html': 'Company', 'schedule.html': 'Booking', 'surveys.html': 'Board', 'reports.html': 'Reports', 'clients.html': 'Clients', 'pipeline.html': 'Pipeline', 'roofing.html': 'Verge pipeline', 'week.html': 'Week board',
    'quoted.html': 'Quotes and jobs', 'insights.html': 'Insights', 'bank.html': 'Money', 'settings.html': 'Settings', 'due.html': 'Due (old)', 'todo.html': 'What\u2019s next' };

  U.get('/api/admin/usage?days=30').then(function (d) {
    var box = document.getElementById('p-usage');
    if (!box || !d || !d.ok) return;
    box.hidden = false; if (location.hash === '#p-usage') box.open = true;
    U.table(document.getElementById('usage'), [
      { label: 'Page', get: function (r) { return PAGE[r.page] || r.page; } },
      { label: 'Company', get: function (r) { return r.area ? AREA(r.area) : 'All'; } },
      { label: 'Views', numeric: true, get: function (r) { return U.num(r.views); } },
      { label: 'People', numeric: true, get: function (r) { return U.num(r.people); } },
      { label: 'Last', get: function (r) { return U.when(r.lastAt); } }
    ], d.pages || [], { empty: 'No staff pages opened yet.' });
  }).catch(function () { /* not an admin: the panel stays hidden */ });
})(window);

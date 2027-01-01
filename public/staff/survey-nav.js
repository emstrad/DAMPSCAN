/* The survey companies' menu (the owner, 31 Dec 2026: "we've got so many tabs now"): one row of seven tabs, and the
   parts of the one you are in on a switch beneath. Each part is a page, or a panel of company.html by its #name.
   Loaded before area.js, which asks it for a company's pages and draws it. A company with its own books (BH) has the
   same menu without the dashboard and the assistants, which are ATi and DampScan's. */
(function (global) {
  'use strict';
  /* label, page, #panel, who (view=x last, for a page with two lists): 'owner' whoever owns that business, 'manage' whoever manages a brand of it. */
  var MAIN = [
    ['Dashboard', [['Dashboard', 'company.html', 'overview', 'owner']]],
    ['Customers', [['Next', 'todo.html'], ['Board', 'surveys.html'], ['Reports', 'reports.html'], ['Texts', 'texts.html', '', 'manage'], ['Everyone', 'clients.html']]],
    ['Diary', [['Booking', 'schedule.html', '', 'manage'], ['Day plan', 'day.html'], ['Hours', 'hours.html']]],
    ['Money', [['Pay', 'company.html', 'pay', 'owner'], ['In and out', 'company.html', 'money', 'owner'], ['Bank check', 'company.html', 'bank', 'owner'], ['Accountant', 'company.html', 'accountant', 'owner'], ['Prices', 'prices.html', '', 'manage']]],
    ['Growth', [['Plan', 'company.html', 'growth', 'owner'], ['Last week', 'company.html', 'week', 'owner'], ['Website', 'dashboard.html'], ['SEO', 'company.html', 'seo', 'owner'], ['Agents', 'agents.html'], ['Records', 'records.html']]],
    ['Assistants', [['Replies', 'company.html', 'replies', 'owner'], ['Checks', 'company.html', 'checks', 'owner'], ['What they did', 'company.html', 'did', 'owner'], ['Run sheet', 'run-sheet.html', '', 'owner']]],
    ['Team', [['Surveyors', 'recruits.html', '', 'manage', 'view=team'], ['Applicants', 'recruits.html', '', 'manage', 'view=applicants'], ['Leaderboard', 'company.html', 'leaderboard', 'owner']]]
  ];
  /* Panels only ATi and DampScan have; a company that pays through Stripe has Payouts in their place. */
  var ONLY_MAIN = ['overview', 'pay', 'money', 'bank', 'accountant', 'replies', 'checks', 'did', 'leaderboard'];
  var may = null;

  function groups(own, pays) {
    if (!own) return MAIN;
    return MAIN.map(function (g) {
      var parts = g[1].filter(function (s) { return ONLY_MAIN.indexOf(s[2]) === -1 && s[1] !== 'run-sheet.html'; });
      if (g[0] === 'Money' && pays) parts = [['Payouts', 'company.html', 'payouts', 'owner']].concat(parts);
      return [g[0], parts];
    }).filter(function (g) { return g[1].length; });
  }
  function files(own) { var f = ['lab.html']; groups(own, true).forEach(function (g) { g[1].forEach(function (s) { if (f.indexOf(s[1]) === -1) f.push(s[1]); }); }); return f; }

  /* o: { area, own, pays, page, name, owner, manage, known }. Until it is known who this is, everything shows, as before. */
  function draw(o) {
    may = o; document.documentElement.classList.add('has-menu');
    var header = document.querySelector('header.top'), main = document.querySelector('main'); if (!header) return;
    var old = document.querySelector('nav.section-tabs'), sub = document.querySelector('nav.sub-tabs'); if (old) old.remove(); if (sub) sub.remove();
    var list = groups(o.own, o.pays).map(function (g) { return [g[0], g[1].filter(function (s) { return !o.known || !s[3] || (s[3] === 'owner' ? o.owner : o.manage); })]; }).filter(function (g) { return g[1].length; });
    var at = here(list), bar = nav('section-tabs', o.name + ' sections');
    list.forEach(function (g) { bar.appendChild(link(g[0], g[1][0], 'section-tab', at && at.group === g)); });
    header.parentNode.insertBefore(bar, header.nextSibling); show(bar);
    if (!at || at.group[1].length < 2 || !main) return;
    sub = nav('sub-tabs', at.group[0]);
    at.group[1].forEach(function (s) { sub.appendChild(link(s[0], s, 'sub-tab', at.part === s)); });
    main.insertBefore(sub, main.firstChild); show(sub);
  }
  function nav(cls, label) { var n = document.createElement('nav'); n.className = cls; n.setAttribute('aria-label', label); return n; }
  function panel() { var h = global.location.hash.slice(1); return global.DSCOPANEL || (document.getElementById('tab-' + h) ? h : may.own ? 'growth' : 'overview'); }
  function here(list) {
    var found = null;
    list.forEach(function (g) { g[1].forEach(function (s) { if (!found && s[1] === may.page && (!s[2] || s[2] === panel()) && (!s[4] || s[4] === 'view=' + (new URLSearchParams(global.location.search).get('view') || 'applicants'))) found = { group: g, part: s }; }); });
    return found;
  }
  function link(text, s, cls, on) {
    var a = document.createElement('a'); a.className = cls; a.textContent = text;
    a.href = '/staff/' + s[1] + '?area=' + may.area + (s[4] ? '&' + s[4] : '') + (s[2] && s[2] !== 'overview' ? '#' + s[2] : ''); if (on) a.setAttribute('aria-current', 'page');
    /* Already on that page: only the panel changes. */
    a.addEventListener('click', function (e) { if (s[1] !== may.page || !s[2] || !global.DSCOSHOW || e.metaKey || e.ctrlKey) return; e.preventDefault(); global.DSCOSHOW(s[2]); var m = document.querySelector('body > main'); if (m) m.scrollTop = 0; });
    return a;
  }
  /* On a phone a row scrolls: bring the one you are on into view. */
  function show(row) { var c = row.querySelector('[aria-current]'); if (c && c.offsetLeft + c.offsetWidth > row.clientWidth) row.scrollLeft = c.offsetLeft - 24; }
  global.DSNAV = { files: files, draw: draw, redraw: function () { if (may) draw(may); } };
})(window);

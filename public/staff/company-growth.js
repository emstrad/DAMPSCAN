/* Growth, Plan (the owners' plan, 15 Nov 2026; one story in the dashboard's look, 31 Dec 2026): what Google Ads costs
   against what it brings, the funnel month by month and every source over
   the company year. Figures from lib/company-growth.js; ad spend is what is
   logged on Money (Add cost, Google Ads). */
(function (global) {
  'use strict';
  var U = global.DSUI, node = U.node;
  var money = function (p) { if (p === null || p === undefined) return 'none yet'; var n = Number(p) || 0; return '£' + Math.round(n / 100).toLocaleString('en-GB'); };
  var mon = function (ym) { return new Date(ym + '-15T12:00:00Z').toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }); };
  var pc = function (a, b) { return b ? Math.round(100 * a / b) + '%' : 'none'; };
  var loaded = false;

  (global.DSCOTABS = global.DSCOTABS || {}).growth = function () { if (!loaded) load(); };

  /* Paid customers sent back to Google Ads (lib/ads-conversions.js): when Google last came for each
     brand's file, how many are in it, and the address to give it once. Owners only, like the page. */
  var BRAND = global.DSSURVEY.map('short');
  function feedFold(feeds) {
    var d = document.createElement('details'); d.className = 'pay-surveys';
    var seen = feeds.filter(function (f) { return f.lastFetched; });
    var s = document.createElement('summary'); s.className = 'c-row';
    var l = node('span', 'c-l'); l.appendChild(node('b', null, 'Bookings and payments sent to Google Ads'));
    l.appendChild(node('small', null, seen.length ? 'Google reads it daily' : 'Not set up in Google Ads yet'));
    var r = node('span', 'c-r'); r.appendChild(node('span', 'c-tag ' + (seen.length ? 'is-good' : 'is-warn'), seen.length ? 'On' : 'To set up')); r.appendChild(node('span', 'c-chev', '›'));
    s.appendChild(l); s.appendChild(r); d.appendChild(s);
    var body = node('div', 'ag-body');
    feeds.forEach(function (f) {
      body.appendChild(node('span', 'c-label', BRAND[f.site] || f.site));
      body.appendChild(node('small', 'c-sub', (f.lastFetched ? 'Last read ' + new Date(f.lastFetched).toLocaleString('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Not read yet') + ', ' + f.paid + ' paid in the last 90 days, from visitors who accepted cookies'));
      if (!f.url) { body.appendChild(node('small', 'c-sub', 'Needs SESSION_SECRET in Vercel.')); return; }
      body.appendChild(node('small', 'ag-link', f.url));
      var c = node('button', 'btn', 'Copy address'); c.type = 'button';
      c.addEventListener('click', function () { if (navigator.clipboard) navigator.clipboard.writeText(f.url).then(function () { c.textContent = 'Copied'; }); });
      body.appendChild(c);
    });
    var how = node('ol', 'ag-steps');
    ['Google Ads: Goals, Conversions, New, Import, Other data sources, Track conversions from clicks. Make two, Booked survey and Paid job, value: use different values.',
      'Goals, Uploads, Schedules, New, HTTPS: paste the address, daily.'].forEach(function (t) { how.appendChild(node('li', null, t)); });
    body.appendChild(how);
    d.appendChild(body);
    return d;
  }

  function problemsFold(p) {
    var total = p.counts.reduce(function (t, c) { return t + c.n; }, 0);
    var f = document.createElement('details'); f.className = 'pay-surveys';
    var s = document.createElement('summary'); s.className = 'c-row';
    var l = node('span', 'c-l'); l.appendChild(node('b', null, 'Problems on the website'));
    l.appendChild(node('small', null, total ? p.counts.filter(function (c) { return c.n; }).map(function (c) { return c.n + ' ' + c.name.toLowerCase(); }).join(' · ') : 'None in ' + p.days + ' days'));
    var r = node('span', 'c-r'); r.appendChild(node('span', 'c-tag ' + (total ? 'is-warn' : 'is-good'), total ? String(total) : 'None')); r.appendChild(node('span', 'c-chev', '›'));
    s.appendChild(l); s.appendChild(r); f.appendChild(s);
    var list = node('div', 'ag-body');
    p.latest.forEach(function (e) {
      var when = new Date(e.at).toLocaleString('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
      var row = node('div', 'pr-row');
      row.appendChild(node('b', null, e.name + (e.step ? ', step ' + e.step : '') + (e.field ? ': ' + e.field : '')));
      row.appendChild(node('small', 'c-sub', [when, BRAND[e.site] || null, e.device, e.path].filter(Boolean).join(' · ')));
      if (e.message) row.appendChild(node('small', 'c-sub', e.message));
      list.appendChild(row);
    });
    f.appendChild(list);
    return f;
  }

  var tile = function (into, label, value, sub, cls) { var t = node('div', 'mn-tile' + (cls ? ' ' + cls : '')); t.appendChild(node('small', null, label)); t.appendChild(node('b', null, value)); if (sub) t.appendChild(node('span', null, sub)); into.appendChild(t); };
  function line(into, words, figure, share, cls) {
    var r = node('div', 'mn-cost' + (cls ? ' ' + cls : '')), bar = node('div', 'mn-bar mn-bar--thin'), fill = node('i');
    r.appendChild(node('span', null, words)); r.appendChild(node('b', null, figure)); fill.style.width = Math.round(100 * share) + '%'; bar.appendChild(fill); r.appendChild(bar); into.appendChild(r);
  }

  /* Google Ads, with the period picked: this month, last month, the year. */
  function ads(box, d) {
    var body = node('div'), bar = node('div'); box.appendChild(bar); box.appendChild(body);
    var show = function (key) {
      var a = d.googleAds[key], t = node('div', 'mn-tiles'); body.textContent = ''; bar.textContent = '';
      bar.appendChild(global.DSTILES.choose([['month', 'This month'], ['last', 'Last month'], ['year', 'This year']], key, show, 'Period'));
      tile(t, 'Spent', money(a.spend));
      tile(t, 'Enquiries', String(a.enquiries), a.perEnquiry !== null ? money(a.perEnquiry) + ' each' : '');
      tile(t, 'Booked', String(a.booked), a.perBooked !== null ? money(a.perBooked) + ' each' : '');
      tile(t, 'Paid', money(a.money), a.back !== null ? '\u00a3' + a.back.toFixed(2) + ' back per \u00a31' : '', a.back !== null && a.back < 1 ? 'is-bad' : '');
      body.appendChild(t);
      if (a.spend || key !== 'last') return;
      /* The box to log it, on the right month. */
      var end = new Date(); end.setUTCDate(0); var name = end.toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' });
      var b = node('button', 'btn btn--primary', 'Log what ' + name + ' cost'); b.type = 'button';
      b.addEventListener('click', function () { global.DSDO.ads({ sub: name, day: end.toISOString().slice(0, 10), done: load }); }); body.appendChild(b);
    };
    show('last'); box.appendChild(feedFold(d.adsFeed || []));
  }

  /* How many came, asked, booked and paid, a month to a row. */
  function months(box, d) {
    var table = node('div', 'gr-table'), head = node('div', 'gr-row gr-head');
    ['', 'Visitors', 'Enquiries', 'Booked', 'Paid', 'Money'].forEach(function (h) { head.appendChild(node('span', null, h)); });
    table.appendChild(head);
    d.months.forEach(function (m) {
      var r = node('div', 'gr-row');
      [mon(m.month), String(m.visitors), String(m.enquiries), m.booked + ' (' + pc(m.booked, m.enquiries) + ')', String(m.paid), money(m.money)].forEach(function (c) { r.appendChild(node('span', null, c)); });
      table.appendChild(r);
    });
    box.appendChild(table);
  }

  /* The booking form step by step: who reached each step and how many left there. The four-step form: sent goes with the
     survey step, and an agent or outside our area has no time step. */
  function steps(box, form) {
    var NAMES = { 1: 'Opened the form', 2: 'Details done', 3: 'Survey chosen, sent', 4: 'Time picked' };
    var rungs = form.steps.filter(function (x) { return NAMES[x.step]; }).map(function (x) { return [NAMES[x.step], x.n]; });
    var opened = (form.steps[0] || {}).n || 0, b = form.before || {};
    if (b.opened) box.appendChild(node('p', 'mn-say', 'Opened to sent: ' + pc(form.sent, opened) + ' now, ' + pc(b.sent, b.opened) + ' on the old form (' + b.sent + ' of ' + b.opened + ').'));
    if (!rungs.length) { box.appendChild(node('p', 'mn-say', 'None yet.')); return; }
    var top = rungs[0][1] || 1;
    rungs.forEach(function (r, i) {
      var nextN = i + 1 < rungs.length ? rungs[i + 1][1] : null, left = nextN === null ? 0 : Math.max(0, r[1] - nextN);
      line(box, r[0] + ': ' + r[1] + (left ? ', ' + left + ' left here (' + pc(left, r[1]) + ')' : ''), pc(r[1], top), r[1] / top, left && r[1] && left / r[1] >= 0.4 ? 'is-bad' : '');
    });
  }

  function sources(box, list) {
    if (!list.length) box.appendChild(node('p', 'mn-say', 'None yet.'));
    var max = Math.max.apply(null, list.map(function (x) { return x.enquiries; }).concat([1]));
    list.forEach(function (x) { line(box, x.name + ': ' + x.enquiries + ' enquir' + (x.enquiries === 1 ? 'y' : 'ies') + ', ' + x.booked + ' booked', money(x.money), x.enquiries / max); });
  }

  /* One story (the owner, 31 Dec 2026): are we growing, what to do next, then what is behind it, a tile each. */
  async function load() {
    var box = document.getElementById('tab-growth'), T = global.DSTILES, d;
    try { d = await U.get('/api/admin/pay?view=growth'); } catch (e) { box.textContent = 'Growth is for the owners.'; return; }
    loaded = true; box.textContent = '';
    var p = d.plan, now = d.months[0] && d.months[0].month === new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' }).slice(0, 7) ? d.months[0] : d.months[d.months.length - 1], form = d.form || { steps: [], sent: 0 }, opened = (form.steps[0] || {}).n || 0;
    var problems = d.problems ? d.problems.counts.reduce(function (t, c) { return t + c.n; }, 0) : 0, best = d.sources[0], last = d.googleAds.last, big = [];
    if (p) {
      big.push({ label: 'Surveys a week', figure: String(p.avg), sub: p.next ? p.gap + ' to go to ' + p.next.target + ' a week' : 'Every milestone reached', bar: p.next ? 100 * p.avg / p.next.target : 100 });
      big.push({ label: 'Next surveyor', figure: p.hire.now ? 'Hire now' : 'Not yet', sub: p.hire.now ? p.hire.say : 'Room for ' + p.capacity + ' a week', tone: p.hire.now ? 'todo' : '', href: p.hire.now ? '/staff/recruits.html' : null });
    }
    if (now) big.push({ key: 'months', label: 'Booked in ' + new Date(now.month + '-15T12:00:00Z').toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' }), figure: String(now.booked), sub: 'Of ' + now.enquiries + ' enquir' + (now.enquiries === 1 ? 'y' : 'ies') + ', ' + now.visitors + ' visitors', fill: function (b) { months(b, d); } });
    T.draw(box, big);
    /* The plan: the weeks against the next milestone, and each surveyor's load. */
    if (global.DSPLAN) global.DSPLAN(box, p);
    var small = [{ key: 'sources', label: 'Best source this year', figure: best ? best.name : 'None yet', sub: best ? best.booked + ' booked, ' + money(best.money) : '', fill: function (b) { sources(b, d.sources); } }];
    /* BH runs no Ads (yet). */
    if (!(global.DSAREA && global.DSSURVEY.own(global.DSAREA.area))) small.push({ key: 'ads', label: 'Google Ads last month', figure: last.spend ? money(last.spend) : 'Not logged', sub: last.spend ? last.booked + ' booked, ' + money(last.money) + ' paid' : last.enquiries + ' enquiries came from it', tone: last.spend ? '' : 'todo', fill: function (b) { ads(b, d); } });
    small.push({ key: 'form', label: 'Booking form, 30 days', figure: opened ? pc(form.sent, opened) : 'None yet', sub: opened ? form.sent + ' sent of ' + opened + ' opened' : '', fill: function (b) { steps(b, form); } });
    if (d.problems) small.push({ key: 'problems', label: 'Website problems', figure: problems ? String(problems) : 'None', sub: 'Last ' + d.problems.days + ' days', tone: problems ? 'todo' : 'good', fill: function (b) { var f = problemsFold(d.problems); f.open = true; b.appendChild(f); } });
    /* Estate agents' figures and statements, one brand at a time (company-agents.js). */
    if (global.DSAGENTS) small.push({ key: 'agents', label: 'Estate agents', figure: 'Who sent whom', sub: 'And the month\u2019s statement', fill: function (b) { global.DSAGENTS.mount(b); } });
    T.draw(box, null, small);
    var more = node('div'); box.appendChild(more); global.DSYEAR.load(more);
  }
})(window);

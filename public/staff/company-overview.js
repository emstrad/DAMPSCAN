/* Company opens on the dashboard (the owner, 31 Dec 2026): three big pictures (surveys a week against the target,
   money in, the week ahead), then every other part of the business as a row with how it stands and what needs to
   happen, each opening its own page. No list at the top (the owner). Figures from lib/company-dashboard.js. */
(function (global) {
  'use strict';
  var U = global.DSUI, node = U.node;
  /* The three pictures, then the rest in three panels. */
  var HERO = ['growth', 'money', 'diary'], PANELS = [['The work', ['customers', 'emails', 'reports']], ['The company', ['pay', 'paperwork', 'week']], ['Keeping it going', ['team', 'websites', 'runs']]];
  var money = function (p) { var n = Number(p) || 0; return (n < 0 ? '\u2212' : '') + '\u00a3' + Math.round(Math.abs(n) / 100).toLocaleString('en-GB'); };
  var mon = function (ym) { return new Date(ym + '-15T12:00:00Z').toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }); };
  var day = function (d) { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); };
  /* One plain line drawing per card. */
  var ICON = {
    customers: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14.6c2.1.8 3.5 2.7 3.5 5.4', emails: 'M3 6h18v12H3zM3.5 6.5 12 13l8.5-6.5',
    diary: 'M4 6h16v14H4zM4 10h16M8 3.5v4M16 3.5v4', reports: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6', money: 'M16.5 7.5C16 5.8 14.6 5 13 5c-2.200 0-3.800 1.500-3.800 4 0 3 1.500 4.500 0 9.500h8M7 13h7', pay: 'M3 7h18v11H3zM3 11h18M7 15h4',
    week: 'M5 20V12M10 20V6M15 20v-9M20 20V4',
    growth: 'M4 19 10 12l4 4 6-9M20 7h-5M20 7v5', websites: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18', team: 'M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4.500 3.500-7 8-7s8 2.500 8 7',
    paperwork: 'M5 4h14v17H5zM9 2.500h6v3H9zM8.500 13l2.500 2.500 4.500-5', runs: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3.500 2'
  };
  function icon(key) {
    var ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), p = document.createElementNS(ns, 'path');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', ICON[key] || ICON.runs); s.appendChild(p); return s;
  }
  (global.DSCOTABS = global.DSCOTABS || {}).overview = load;

  /* A link that opens a Company tab in place, or its own page. */
  function link(cls, t) {
    var a = node('a', cls); a.href = t.href;
    a.addEventListener('click', function (e) {
      var tab = t.tab || (/company\.html.*#(\w+)$/.exec(t.href) || [])[1];
      if (!tab || !global.DSCOSHOW || e.metaKey || e.ctrlKey) return;
      e.preventDefault(); global.DSCOSHOW(tab); global.scrollTo(0, 0); var b = document.querySelector('body > main'); if (b) b.scrollTop = 0;
      if (t.who && global.DSCOPAY) global.DSCOPAY.open(t.who);
    });
    return a;
  }
  /* What needs to happen, as its own tap. */
  function step(t) {
    var a = link('cd-step' + (t.bad ? ' is-bad' : ''), t);
    a.appendChild(node('span', null, t.text)); if (t.figure) a.appendChild(node('b', null, t.figure)); a.appendChild(node('span', 'c-chev', '\u203a'));
    return a;
  }
  function svg(tag, at) { var n = document.createElementNS('http://www.w3.org/2000/svg', tag); Object.keys(at).forEach(function (k) { n.setAttribute(k, at[k]); }); return n; }
  function ring(at, of) {
    var w = node('span', 'cd-ring'), r = 52, round = 2 * Math.PI * r, s = svg('svg', { viewBox: '0 0 120 120', 'aria-hidden': 'true' });
    s.appendChild(svg('circle', { cx: 60, cy: 60, r: r, class: 'cd-track' }));
    if (at > 0) s.appendChild(svg('circle', { cx: 60, cy: 60, r: r, class: 'cd-arc', 'stroke-dasharray': round * Math.min(1, at / of) + ' ' + round, transform: 'rotate(-90 60 60)' }));
    w.appendChild(s); var m = node('span', 'cd-ring-n'); m.appendChild(node('strong', null, String(at))); m.appendChild(node('small', null, 'of ' + of)); w.appendChild(m);
    return w;
  }
  function bars(list) {
    var w = node('span', 'cd-bars'), max = Math.max.apply(null, list.map(function (b) { return b.n; }).concat([1])); w.setAttribute('aria-hidden', 'true');
    list.forEach(function (b) {
      var c = node('span', b.now ? 'is-now' : ''), box = node('span', 'cd-bar'), i = node('i');
      box.appendChild(node('em', null, b.n ? String(b.n) : '')); i.style.height = b.n ? Math.max(12, Math.round(72 * b.n / max)) + 'px' : '3px'; box.appendChild(i);
      c.appendChild(box); c.appendChild(node('small', null, b.label)); w.appendChild(c);
    });
    return w;
  }
  /* This month beside last, as two lengths. */
  function lengths(list) {
    var w = node('span', 'cd-lens'), max = Math.max.apply(null, list.map(function (b) { return b.n; }).concat([1]));
    list.forEach(function (b) { var r = node('span', b.now ? 'is-now' : ''), t = node('span', 'cd-len'), i = node('i'); i.style.width = Math.max(1, Math.round(100 * b.n / max)) + '%'; t.appendChild(i); r.appendChild(node('small', null, b.name)); r.appendChild(t); r.appendChild(node('b', null, money(b.n * 100))); w.appendChild(r); });
    return w;
  }

  function hero(c) {
    var box = node('section', 'cd-hero is-' + c.key + (c.todo.length ? ' has-steps' : '')), a = link('cd-hero-a', c), top = node('span', 'cd-top');
    top.appendChild(icon(c.key)); top.appendChild(node('b', null, c.title)); top.appendChild(node('span', 'c-chev', '\u203a')); a.appendChild(top);
    var body = node('span', 'cd-hero-b'), f = node('span', 'cd-fig');
    if (c.figure == null) { f.appendChild(node('strong', null, '\u2013')); f.appendChild(node('span', null, c.sub)); body.appendChild(f); }
    else if (c.goal) { body.appendChild(ring(c.goal.at, c.goal.of)); f.appendChild(node('b', null, c.sub.charAt(0).toUpperCase() + c.sub.slice(1))); f.appendChild(node('span', null, c.note)); body.appendChild(f); }
    else {
      f.appendChild(node('strong', null, String(c.figure))); f.appendChild(node('span', null, c.sub)); body.appendChild(f);
      if (c.bars && c.bars.length > 1) body.appendChild(c.key === 'money' ? lengths(c.bars.slice(-3)) : bars(c.bars));
    }
    a.appendChild(body);
    if (!c.goal && c.key !== 'money' && c.note) a.appendChild(node('span', 'cd-note', c.note));
    box.appendChild(a);
    if (c.todo.length) { var st = node('div', 'cd-steps'); c.todo.forEach(function (t) { st.appendChild(step(t)); }); box.appendChild(st); }
    return box;
  }

  /* A row opens its page; one with more than one thing to do opens to show them first. */
  function row(c) {
    var n = c.todo.length, bad = c.todo.some(function (t) { return t.bad; }), many = n > 1, r = many ? node('summary', 'cd-row') : link('cd-row', n ? { href: c.todo[0].href || c.href, tab: c.todo[0].tab, who: c.todo[0].who } : c);
    r.className += c.figure == null ? '' : bad ? ' is-bad' : n ? ' is-todo' : ' is-good';
    var ic = node('span', 'cd-ic'); ic.appendChild(icon(c.key)); r.appendChild(ic);
    var l = node('span', 'cd-row-l'); l.appendChild(node('b', null, c.title));
    l.appendChild(node('small', null, n ? (many ? n + ' things to do' : c.todo[0].text) : c.figure == null ? c.sub : c.note || c.sub)); r.appendChild(l);
    var f = node('span', 'cd-row-r'); f.appendChild(node('strong', null, c.figure == null ? '\u2013' : String(c.figure))); f.appendChild(node('small', null, c.unit || '')); r.appendChild(f); r.appendChild(node('span', 'c-chev', '\u203a'));
    if (!many) return r;
    var d = node('details', 'cd-many'); d.appendChild(r); var st = node('div', 'cd-steps'); c.todo.forEach(function (t) { st.appendChild(step(t)); }); st.appendChild(step({ text: 'Open ' + c.title, href: c.href })); d.appendChild(st);
    return d;
  }

  function year(y) {
    var d = node('details', 'pay-surveys'), s = node('summary', 'c-row'), l = node('span', 'c-l'), r = node('span', 'c-r'), p = y.projection, m = y.month;
    l.appendChild(node('b', null, 'The company year')); l.appendChild(node('small', null, 'Heading for ' + money(p.projIn) + ' by ' + day(p.yearTo))); r.appendChild(node('span', 'c-chev', '\u203a')); s.appendChild(l); s.appendChild(r); d.appendChild(s);
    var tile = function (into, label, value, sub, cls) { var t = node('div', 'mn-tile' + (cls || '')); t.appendChild(node('small', null, label)); t.appendChild(node('b', null, value)); if (sub) t.appendChild(node('span', null, sub)); into.appendChild(t); };
    var was = function (v) { return m.lastBefore ? 'company started ' + day(y.start) : m.lastName + ' ' + v; };
    var a = node('div', 'mn-tiles'); a.style.marginTop = '12px';
    tile(a, 'Surveys paid, ' + m.name, String(m.surveys), was(m.lastSurveys));
    tile(a, 'Profit, ' + m.name, money(m.profit), was(money(m.lastProfit)), m.profit < 0 ? ' is-bad' : '');
    tile(a, 'Enquiries, ' + m.name, String(m.enquiries), m.booked + ' booked; ' + m.lastName + ' ' + m.lastEnquiries);
    tile(a, 'Booked ahead', String(y.ahead.surveys), money(y.ahead.pence) + ' of surveys');
    tile(a, 'Money in so far', money(p.yearIn), 'since ' + day(p.yearFrom));
    tile(a, 'Heading for', money(p.projIn), 'at ' + money(p.pace) + ' a month');
    tile(a, 'Profit heading for', money(p.projProfit)); tile(a, 'Corp tax on that', money(p.projTax));
    d.appendChild(a);
    y.months.forEach(function (x) { var c = node('div', 'mn-cost'); c.appendChild(node('span', null, mon(x.month) + ', ' + x.surveys + ' survey' + (x.surveys === 1 ? '' : 's'))); c.appendChild(node('b', null, money(x.in))); d.appendChild(c); });
    return d;
  }

  async function load() {
    var box = document.getElementById('tab-overview'), d;
    if (!box.childNodes.length) box.appendChild(node('p', 'state', 'Loading\u2026'));
    try { d = await U.get('/api/admin/pay?view=dashboard'); } catch (e) { box.textContent = 'The dashboard is for the owners.'; return; }
    box.textContent = '';
    var by = {}; d.cards.forEach(function (c) { by[c.key] = c; });
    var need = d.cards.filter(function (c) { return c.todo.length; }).length, h = Number(new Date().toLocaleString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hour12: false }));
    var head = node('div', 'cd-head'), hl = node('div');
    hl.appendChild(node('h2', null, h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'));
    hl.appendChild(node('p', null, new Date(d.today + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })));
    head.appendChild(hl); head.appendChild(node('span', 'cd-sum ' + (need ? 'is-todo' : 'is-good'), need ? need + ' of ' + d.cards.length + ' need you' : 'All good'));
    box.appendChild(head);
    var top = node('div', 'cd-heroes'); HERO.forEach(function (k) { if (by[k]) top.appendChild(hero(by[k])); }); box.appendChild(top);
    var pans = node('div', 'cd-panels');
    PANELS.forEach(function (p) { var s = node('section', 'cd-panel'); s.appendChild(node('h3', null, p[0])); p[1].forEach(function (k) { if (by[k]) s.appendChild(row(by[k])); }); pans.appendChild(s); });
    box.appendChild(pans);
    box.appendChild(year(d.year));
  }
})(window);

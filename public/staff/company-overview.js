/* Company opens on the dashboard (the owner, 31 Dec 2026): three big pictures (surveys a week against the target,
   money in, the week ahead), then every other part of the business as a row with how it stands and what needs to
   happen. Every tile is the same size whatever is in it, and opens to a full pop-up holding the rest, or straight to
   its page when there is no more to say (the owner). Figures from lib/company-dashboard.js. */
(function (global) {
  'use strict';
  var U = global.DSUI, node = U.node;
  /* The three pictures, then the rest in three panels. */
  var HERO = ['growth', 'money', 'diary'], PANELS = [['The work', ['customers', 'emails', 'reports']], ['The company', ['pay', 'paperwork', 'week']], ['Keeping it going', ['team', 'websites', 'runs']]];
  var money = function (p) { var n = Number(p) || 0; return (n < 0 ? '\u2212' : '') + '\u00a3' + Math.round(Math.abs(n) / 100).toLocaleString('en-GB'); };
  var mon = function (ym) { return new Date(ym + '-15T12:00:00Z').toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' }); };
  var day = function (d) { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }); };
  /* The page behind each tile, by its own name. */
  var WHERE = { customers: 'Customers', emails: 'Customers', pay: 'Pay', paperwork: 'Accountant', team: 'Team', websites: 'SEO', runs: 'the run sheet' };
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
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', ICON[{ decide: 'customers', replies: 'emails' }[key] || key] || ICON.runs); s.appendChild(p); return s;
  }
  (global.DSCOTABS = global.DSCOTABS || {}).overview = load;

  /* A link that opens a Company tab in place, or its own page. */
  function link(cls, t) {
    var a = node('a', cls); a.href = t.href;
    a.addEventListener('click', function (e) {
      var tab = t.tab || (/company\.html.*#(\w+)$/.exec(t.href) || [])[1];
      if (!tab || !global.DSCOSHOW || e.metaKey || e.ctrlKey) return;
      e.preventDefault(); shut(function () {
        global.DSCOSHOW(tab); global.scrollTo(0, 0); var b = document.querySelector('body > main'); if (b) b.scrollTop = 0;
        if (t.who && global.DSCOPAY) global.DSCOPAY.open(t.who); if (t.tile) global.DSTILES.open(t.tile);
      });
    });
    return a;
  }
  /* What needs to happen, as its own tap. */
  function step(t) {
    if (t.listed) { var h = node('div', 'cd-listed' + (t.bad ? ' is-bad' : '')), hl = node('span', null, t.text); if (t.sub) hl.appendChild(node('small', null, t.sub)); h.appendChild(hl); if (t.figure) h.appendChild(node('b', null, t.figure)); return h; }
    /* A job opens the exact box, over the dashboard: a payment or salary, the ads spend, the replies. */
    var run = t.open ? function () { pop(cards[t.open], a); } : t.do ? function () { global.DSDO[t.do](t); } : t.who && global.DSCOPAY ? function () { global.DSCOPAY.open(t.who, t.how ? { how: t.how, day: t.day } : null); } : null;
    var a = run ? node('button', 'cd-step' + (t.bad ? ' is-bad' : '')) : link('cd-step' + (t.bad ? ' is-bad' : ''), t);
    if (run) { a.type = 'button'; a.addEventListener('click', run); }
    var l = node('span', null, t.text); if (t.sub) l.appendChild(node('small', null, t.sub)); a.appendChild(l); if (t.figure) a.appendChild(node('b', null, t.figure)); a.appendChild(node('span', 'c-chev', '\u203a'));
    return a;
  }
  /* Someone waiting: tap them for their card, tap Call to ring them there and then. */
  function person(p) {
    var w = node('div', 'cd-person'), a = p.open ? node('button', 'cd-person-l') : node('a', 'cd-person-l');
    /* A name opens that person, over the dashboard. */
    if (p.open) { a.type = 'button'; a.addEventListener('click', function () { if (p.open.kind === 'job') global.DSPOP.open(p.open.id, { onChange: load }); else { a.setAttribute('aria-busy', 'true'); global.DSLEADPOP.open(p.open.id, { onChange: load }).then(function () { a.removeAttribute('aria-busy'); }); } }); } else a.href = p.href;
    var top = node('b', null, p.who); if (p.claim) top.appendChild(node('span', 'c-tag is-info', p.claim + ' has this')); if (p.flag) top.appendChild(node('span', 'c-tag is-warn', p.flag)); a.appendChild(top); if (p.what) a.appendChild(node('small', null, p.what)); w.appendChild(a);
    if (p.phone && !p.claim) { var t = node('a', 'cd-call', 'Call'); t.href = 'tel:' + String(p.phone).replace(/[^\d+]/g, ''); t.setAttribute('aria-label', 'Call ' + p.who); w.appendChild(t); }
    else a.appendChild(node('span', 'c-chev', '\u203a'));
    return w;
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

  /* The picture for a card: its ring, its two months, or its week. */
  function picture(c) {
    var body = node('span', 'cd-hero-b'), f = node('span', 'cd-fig');
    if (c.figure == null) { f.appendChild(node('strong', null, '\u2013')); f.appendChild(node('span', null, c.sub)); body.appendChild(f); return body; }
    if (c.goal) { body.appendChild(ring(c.goal.at, c.goal.of)); f.appendChild(node('b', null, c.sub.charAt(0).toUpperCase() + c.sub.slice(1))); f.appendChild(node('span', null, c.note)); body.appendChild(f); return body; }
    f.appendChild(node('strong', null, String(c.figure))); f.appendChild(node('span', null, c.sub)); body.appendChild(f);
    if (c.bars && c.bars.length > 1) body.appendChild(c.key === 'money' ? lengths(c.bars.slice(-3)) : bars(c.bars));
    return body;
  }

  /* One pop-up for every tile, growing out of the one tapped. */
  var dlg = null, now = null, cards = {};
  function shut(then) {
    if (!dlg || !dlg.open) { then(); return; }
    /* Closing hands back the history entry the pop-up held (ui.js); a tab opened before that would lose its address. */
    var done = false, go = function () { if (done) return; done = true; global.removeEventListener('popstate', go); then(); };
    global.addEventListener('popstate', go); setTimeout(go, 400); dlg.close();
  }
  function fill() {
    var c = cards[now], at = dlg.scrollTop; if (!c) return;
    /* Reading a reply is never redrawn by the minute's refresh; it keeps itself up to date. */
    if (now === 'replies' && dlg.dataset.room === 'replies') return; dlg.dataset.room = now;
    var said = JSON.stringify(c); if (dlg.dataset.said === said) return; dlg.dataset.said = said;
    dlg.textContent = ''; dlg.className = 'cd-pop is-' + c.key; dlg.setAttribute('aria-label', c.title);
    var top = node('div', 'cd-pop-top'), x = node('button', 'cd-pop-x', '\u00d7'); x.type = 'button'; x.setAttribute('aria-label', 'Close'); x.addEventListener('click', function () { dlg.close(); });
    top.appendChild(icon(c.key)); top.appendChild(node('h2', null, c.title)); top.appendChild(x); dlg.appendChild(top);
    if (c.key === 'replies') { global.DSCHARVIS.fill(dlg, load); return; }
    if (c.key === 'decide') { global.DSDECIDE.fill(dlg, c.list, load); dlg.scrollTop = at; return; }
    dlg.appendChild(picture(c)); if (c.note && c.key !== 'diary') dlg.appendChild(node('p', 'cd-note', c.note));
    if (c.todo.length) { var st = node('div', 'cd-steps'); c.todo.slice().sort(function (a, b) { return Number(Boolean(a.listed)) - Number(Boolean(b.listed)); }).forEach(function (t) { st.appendChild(step(t)); }); dlg.appendChild(st); }
    var who = c.people || [];
    if (who.length) { var pl = node('div', 'cd-steps'); who.forEach(function (p) { pl.appendChild(person(p)); }); dlg.appendChild(pl); }
    var foot = link('cd-pop-go', { href: c.href }); foot.textContent = 'Open ' + (WHERE[c.key] || c.title);
    if (who.some(function (p) { return p.open && p.open.kind === 'lead'; })) global.DSLEADPOP.warm(); dlg.appendChild(foot);
    dlg.scrollTop = at;
  }
  function pop(c, from) {
    if (!c) return;
    if (!dlg) { dlg = node('dialog', 'cd-pop'); dlg.id = 'cd-pop'; document.body.appendChild(dlg); dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); }); dlg.addEventListener('close', function () { now = null; dlg.dataset.room = ''; }); }
    now = c.key; dlg.dataset.said = dlg.dataset.typed = dlg.dataset.agreed = ''; fill(); if (!dlg.open) dlg.showModal(); dlg.scrollTop = 0;
    var a = from.getBoundingClientRect(), b = dlg.getBoundingClientRect(); dlg.style.transformOrigin = Math.round(a.left + a.width / 2 - b.left) + 'px ' + Math.round(a.top + a.height / 2 - b.top) + 'px';
  }
  /* A tile opens up when there is more behind it than it can show; otherwise it goes straight to its page. */
  function tap(cls, c) {
    if (!(c.todo.length || (c.people || []).length || c.bars)) return link(cls, c);
    var b = node('button', cls); b.type = 'button'; b.dataset.key = c.key; b.setAttribute('aria-haspopup', 'dialog'); b.addEventListener('click', function () { pop(cards[c.key] || c, b); }); return b;
  }

  function hero(c) {
    var a = tap('cd-hero is-' + c.key, c), top = node('span', 'cd-top'), n = c.todo.length;
    top.appendChild(icon(c.key)); top.appendChild(node('b', null, c.title)); top.appendChild(node('span', 'c-chev', '\u203a')); a.appendChild(top); a.appendChild(picture(c));
    a.appendChild(node('span', 'cd-foot' + (n ? ' is-todo' : ''), n > 1 ? n + ' things to do' : n ? c.todo[0].text : c.goal ? 'Open the plan' : c.figure == null ? '' : c.note));
    return a;
  }

  function row(c) {
    var n = c.todo.length, bad = c.todo.some(function (t) { return t.bad; }), r = tap('cd-row', c);
    r.className += c.figure == null ? '' : bad ? ' is-bad' : n ? ' is-todo' : ' is-good';
    var ic = node('span', 'cd-ic'); ic.appendChild(icon(c.key)); r.appendChild(ic);
    var l = node('span', 'cd-row-l'); l.appendChild(node('b', null, c.title));
    l.appendChild(node('small', null, n ? (n > 1 ? n + ' things to do' : c.todo[0].text) : c.figure == null ? c.sub : c.note || c.sub)); r.appendChild(l);
    var f = node('span', 'cd-row-r'); f.appendChild(node('strong', null, c.figure == null ? '\u2013' : String(c.figure))); f.appendChild(node('small', null, c.unit || '')); r.appendChild(f); r.appendChild(node('span', 'c-chev', '\u203a'));
    return r;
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

  /* Kept while the page is open: the last figures, so what moved can be seen to move. */
  var go = new URLSearchParams(global.location.search).get('open'), seen = {}, shown = null, asking = false, still = global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function count(el, key, first) {
    var to = Number(String(el.textContent).replace(/[^\d.]/g, '')), was = first ? 0 : seen[key]; seen[key] = to;
    if (still || !isFinite(to) || !/\d/.test(el.textContent) || was === undefined || was === to) return;
    var text = el.textContent, pre = text.charAt(0) === '\u00a3' ? '\u00a3' : '', dp = /\.\d/.test(text) ? 1 : 0, from = performance.now();
    if (!first) { el.classList.add('cd-moved'); setTimeout(function () { el.classList.remove('cd-moved'); }, 1600); }
    (function tick(t) {
      var k = Math.min(1, Math.max(0, t - from) / 650), e = 1 - Math.pow(1 - k, 3), v = was + (to - was) * e;
      el.textContent = k < 1 ? pre + v.toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp }) : text;
      if (k < 1 && el.isConnected) requestAnimationFrame(tick);
    })(from);
  }

  function draw(box, d) {
    var first = !shown; shown = d;
    var wide = box.querySelector('details[open]'), on = document.activeElement && box.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    box.textContent = ''; box.classList.toggle('cd-first', first && !still);
    var by = cards = {}; d.cards.forEach(function (c) { by[c.key] = c; });
    var need = d.cards.filter(function (c) { return c.todo.length; }).length, lost = d.cards.filter(function (c) { return c.figure == null; }).length, h = Number(new Date().toLocaleString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hour12: false }));
    var head = node('div', 'cd-head'), hl = node('div');
    hl.appendChild(node('h2', null, h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'));
    hl.appendChild(node('p', null, new Date(d.today + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })));
    head.appendChild(hl); head.appendChild(node('span', 'cd-sum ' + (need || lost ? 'is-todo' : 'is-good'), need ? need + ' of ' + d.cards.length + ' need you' : lost ? lost + ' not read' : 'All good'));
    box.appendChild(head);
    var strips = node('div', 'cd-strips'); box.appendChild(strips);
    var strip = function (key, title, n, some, none, warn) {
      var w = node('button', 'cd-night cd-' + key + (warn && n ? ' is-todo' : '')); w.type = 'button'; w.dataset.key = key; w.setAttribute('aria-haspopup', 'dialog'); w.addEventListener('click', function () { pop(cards[key], w); });
      w.appendChild(node('b', null, title)); var ms = node('span'); if (n) ms.appendChild(node('strong', null, String(n))); ms.appendChild(document.createTextNode(n ? ' ' + some : none)); w.appendChild(ms); w.appendChild(node('span', 'c-chev', '\u203a')); strips.appendChild(w);
    };
    if (d.replies) { by.replies = { key: 'replies', title: 'Charvis\u2019s replies', todo: [] }; strip('replies', by.replies.title, d.replies.n, d.replies.live ? 'waiting for your yes' : 'to mark', d.replies.live ? 'Live, nothing waiting' : 'Practising, nothing to mark', true); }
    if (d.decide) {
      by.decide = { key: 'decide', title: 'For Scott and Tom', list: d.decide, todo: [] };
      strip('decide', by.decide.title, d.decide.open.length, 'to decide', 'Nothing to decide');
    }
    if (d.night) {
      var n = node('button', 'cd-night'); n.type = 'button'; n.setAttribute('aria-haspopup', 'dialog'); n.addEventListener('click', function () { global.DSTILES.pop({ key: 'night', label: 'Last 24 hours', fill: function (b) { night(b, d); } }); }); n.appendChild(node('b', null, 'Last 24 hours'));
      if (!d.night.length) n.appendChild(node('span', null, 'Nothing new'));
      d.night.forEach(function (l) { var sp = node('span'); sp.appendChild(node('strong', null, String(l.n))); sp.appendChild(document.createTextNode(' ' + ({ enquiries: l.n === 1 ? 'enquiry' : 'enquiries', paid: 'paid in', booked: 'booked', reported: l.n === 1 ? 'report sent' : 'reports sent', emails: l.n === 1 ? 'email filed' : 'emails filed', texts: l.n === 1 ? 'text sent' : 'texts sent' })[l.key])); n.appendChild(sp); });
      n.appendChild(node('span', 'c-chev', '\u203a')); strips.appendChild(n);
    }
    var note = node('p', 'cd-stale'); note.id = 'cd-stale'; note.setAttribute('role', 'status'); note.hidden = true; box.appendChild(note);
    var top = node('div', 'cd-heroes'); HERO.forEach(function (k) { if (by[k]) top.appendChild(hero(by[k])); }); box.appendChild(top);
    var pans = node('div', 'cd-panels');
    PANELS.forEach(function (p) { var s = node('section', 'cd-panel'); s.appendChild(node('h3', null, p[0])); p[1].forEach(function (k) { if (by[k]) s.appendChild(row(by[k])); }); pans.appendChild(s); });
    box.appendChild(pans);
    if (d.year) { var y = year(d.year); y.open = Boolean(wide); box.appendChild(y); }
    box.querySelectorAll('.cd-fig strong, .cd-ring-n strong, .cd-row-r strong').forEach(function (el, i) { count(el, i, first); });
    if (dlg && dlg.open) fill(); else if (on) { var f = box.querySelector('[data-key="' + on + '"]'); if (f) f.focus({ preventScroll: true }); }
  }

  /* What came in, then every check that ran (lib/overnight.js). */
  function night(b, d) {
    var T = global.DSTILES;
    if (!d.night.length) b.appendChild(node('p', 'mn-say', 'Nothing new.'));
    T.rows(b, d.night.map(function (l) { return T.row(l.said, null, null, l.key === 'paid' ? function () { T.close(); setTimeout(function () { global.DSCOSHOW('money'); T.open('payments'); }, 60); } : null); }));
    b.appendChild(node('h3', 'pay-h', 'Checks'));
    T.rows(b, d.checks.map(function (c) { var r = T.row(c.name, c.said); r.querySelector('.c-r').appendChild(node('span', 'c-tag ' + (c.state === 'warn' ? 'is-warn' : 'is-good'), c.state === 'warn' ? 'Look' : 'Fine')); return r; }));
  }

  /* A figure that cannot be fetched again keeps the last one and says when it is from; it never blanks the page. */
  async function load() {
    var box = document.getElementById('tab-overview'), d;
    if (asking) return;
    if (!box.childNodes.length) { var w = node('div', 'cd-wait'); w.setAttribute('role', 'status'); w.setAttribute('aria-label', 'Loading'); for (var i = 0; i < 6; i += 1) w.appendChild(node('i')); box.appendChild(w); }
    asking = true;
    try { d = await U.get('/api/admin/pay?view=dashboard'); } catch (e) {
      asking = false;
      if (shown) { var s = document.getElementById('cd-stale'); if (s) { s.hidden = false; s.textContent = 'Could not refresh. These are from ' + new Date(shown.at).toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' }) + '.'; } return; }
      box.textContent = ''; var f = node('div', 'cd-fail'); f.appendChild(node('p', null, /forbidden|owners|403/i.test(e.message || '') ? 'The dashboard is for the owners.' : 'Could not load the dashboard.'));
      var again = node('button', 'c-ok', 'Try again'); again.type = 'button'; again.addEventListener('click', load); f.appendChild(again); box.appendChild(f); return;
    }
    asking = false; draw(box, d);
    /* ?open=replies, as an alert or a message links it. */
    if (go) { var q = new URLSearchParams(global.location.search); q.delete('open'); global.history.replaceState(null, '', global.location.pathname + '?' + q + global.location.hash); }
    if (go && cards[go] && box.querySelector('[data-key="' + go + '"]')) { pop(cards[go], box.querySelector('[data-key="' + go + '"]')); } go = null;
  }
  /* Fresh each minute while it is looked at, and the moment you come back to it; never while a finger is on it. */
  function fresh() { var box = document.getElementById('tab-overview'); if (shown && box && !box.hidden && !document.hidden && !document.querySelector('#tab-overview :active, #cd-pop :active') && !(dlg && dlg.open && dlg.dataset.typed)) load(); }
  setInterval(fresh, 60000);
  /* Something done in a pop-up of its own shows on the tiles as it closes. */
  document.addEventListener('close', function (e) { if (e.target !== dlg && e.target.nodeName === 'DIALOG') setTimeout(fresh, 60); }, true);
  document.addEventListener('visibilitychange', fresh);
  global.addEventListener('online', fresh);
})(window);

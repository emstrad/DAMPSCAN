/* A customer's own page before they book (/b/<token>, lib/book-page.js): what their report found, the survey for it with
   its price, and our real free times. One tap on a time and one to book. Only what we do not hold is asked. The link may
   be passed on, so nothing here shows who they are. The brand comes from the server, so this shared file names none. */
(function () {
  'use strict';
  var P = window.PT, I = P.I, h = P.h, t = P.t, btn = P.btn;
  var token = (/^\/b\/([A-Za-z0-9_-]+)$/.exec(location.pathname) || [])[1] || new URLSearchParams(location.search).get('t') || '';
  var main = document.getElementById('main'), page, pick, asked = 0;
  var say = function (d, o) { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', Object.assign({ timeZone: 'UTC' }, o)); };
  var long = function (d) { return say(d, { weekday: 'long', day: 'numeric', month: 'long' }); }, short = function (d) { return say(d, { weekday: 'short', day: 'numeric', month: 'short' }); };
  var clock = function (x) { var n = Number(x.slice(0, 2)), m = x.slice(3); return (n % 12 || 12) + (m === '00' ? '' : ':' + m) + (n < 12 ? 'am' : 'pm'); };
  var pounds = function (n) { return '\u00a3' + (n % 1 ? n.toFixed(2) : n); };

  function post(body) {
    body.doc = 'book'; body.t = token;
    return fetch('/api/quote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).then(function (r) { return r.json().catch(function () { return {}; }); });
  }
  function brandBar(brand) {
    var top = h('div', 'pt-top'), logo = h('span', 'pt-logo'), mk = brand.mark || {};
    if (mk.img) { var im = t('img'); im.src = mk.img; im.alt = mk.alt || brand.name; logo.appendChild(im); }
    else { var w = h('span', 'pt-word'), b = t('b', null, (mk.word || [brand.name])[0]); if (mk.word && mk.word[1]) b.appendChild(t('span', null, mk.word[1])); w.appendChild(b); if (mk.tag) w.appendChild(t('small', null, mk.tag)); logo.appendChild(w); }
    top.appendChild(logo); top.appendChild(h('span', 'pt-private', I.lock + '<span>Private to you</span>'));
    var head = document.getElementById('head'); head.textContent = ''; head.appendChild(top);
  }
  function hello(title, small) { main.textContent = ''; var x = h('div', 'pt-hello'); if (small) x.appendChild(t('small', null, small)); x.appendChild(t('h1', 'pt-title', title)); main.appendChild(x); }
  function foot() { var f = h('p', 'ag-foot', 'Questions? '), a = t('a', null, 'Call ' + page.brand.phoneLabel); a.href = 'tel:' + page.brand.phone; f.appendChild(a); main.appendChild(f); }
  function card(title) { var c = h('section', 'pt-card'); if (title) c.appendChild(t('h2', null, title)); main.appendChild(c); return c; }
  function ends(title, when, words, link) {
    hello(title, page.line1 ? 'Damp survey at ' + page.line1 : null);
    var c = card(); if (when) c.appendChild(t('p', 'tn-when', long(when.date) + (when.time ? ' at ' + clock(when.time) : '')));
    words.forEach(function (w) { c.appendChild(t('p', null, w)); });
    if (link) { var a = h('a', 'pt-btn', '<span class="in"></span>'); a.firstChild.textContent = link.text; a.href = link.href; c.appendChild(a); }
    foot(); scrollTo(0, 0);
  }

  /* What they pay with what is ticked now: the server prices it again before anything is booked. */
  function total() {
    var z = page.options.sizes.filter(function (s) { return s.key === pick.size; })[0];
    return z.damp + (pick.service === 'timber' ? z.timber : 0) + page.extras.reduce(function (n, x) { return n + (pick.extras.indexOf(x.key) !== -1 ? x.price : 0); }, 0);
  }
  var changed = function () { return pick.service !== page.survey.service || pick.size !== page.survey.size; };
  /* A fuller survey than we recommend is theirs to book; anything else they change is checked with them first. */
  var odd = function () { return changed() && !(page.more || []).some(function (m) { return m.service === pick.service && m.size === pick.size; }); };
  var books = function () { return page.books && !odd() && pick.access !== 'agent'; };

  function findings() {
    var list = page.findings; if (!list.length) return;
    var c = card('What your report found'), ul = h('ul', 'bk-list'); c.appendChild(ul);
    function row(f) {
      var li = h('li'); var low = f.what.charAt(0).toLowerCase() + f.what.slice(1);
      li.appendChild(t('b', null, (f.open ? 'Not ruled out: ' : '') + (f.place ? (f.open ? f.place.charAt(0).toLowerCase() + f.place.slice(1) : f.place) + (f.open ? ', ' : ': ') + low : f.open ? low : f.what)));
      li.appendChild(t('span', 'bk-tag', 'Page ' + f.page)); li.appendChild(t('p', null, f.check)); ul.appendChild(li);
    }
    list.slice(0, 4).forEach(row);
    if (list.length > 4) { var more = btn('pt-chip', '<span>Show ' + (list.length - 4) + ' more</span>', function () { more.remove(); list.slice(4).forEach(row); }); c.appendChild(more); }
  }

  /* What only they can say, a tap or two, with every price it could be beside it. */
  function questions() {
    var said = { rooms: [], beds: 0 }, service = page.service === 'timber' ? 'Damp and timber survey' : 'Damp survey', need = { rooms: page.asks.indexOf('rooms') !== -1, beds: page.asks.indexOf('bedrooms') !== -1 };
    var c = card(need.rooms && need.beds ? 'Two quick questions' : 'One quick question'), ALL = page.rooms[page.rooms.length - 1];
    var chips = function (title, list, tap) { c.appendChild(t('div', 'pt-label', title)); var g = h('div', 'bk-chips'); list.forEach(function (x) { var b = btn('bk-chip', null, function () { tap(x, g); light(); }); b.textContent = x; b.setAttribute('aria-pressed', 'false'); g.appendChild(b); }); c.appendChild(g); };
    var press = function (g, on) { [].forEach.call(g.children, function (b) { b.setAttribute('aria-pressed', String(on(b.textContent))); }); };
    if (need.rooms) chips('Which rooms have damp or mould?', page.rooms, function (x, g) {
      var i = said.rooms.indexOf(x); if (x === ALL) said.rooms = i === -1 ? [ALL] : []; else { said.rooms = said.rooms.filter(function (r) { return r !== ALL; }); if (i === -1) said.rooms.push(x); else said.rooms.splice(said.rooms.indexOf(x), 1); }
      press(g, function (w) { return said.rooms.indexOf(w) !== -1; });
    });
    if (need.beds) chips('How many bedrooms?', ['1', '2', '3', '4', '5', '6 or more'], function (x, g) { said.beds = parseInt(x, 10); press(g, function (w) { return w === x; }); });
    c.appendChild(t('div', 'pt-label', service + ', fixed price'));
    var ul = h('ul', 'bk-prices'); page.prices.forEach(function (p) { var li = h('li'); li.appendChild(t('span', null, p.when.charAt(0).toUpperCase() + p.when.slice(1))); li.appendChild(t('b', null, pounds(p.price))); ul.appendChild(li); }); c.appendChild(ul);
    var form = h('form', 'bk-form'), go = h('button', 'pt-btn', '<span class="in">See free times</span>'); go.type = 'submit'; form.appendChild(go); c.appendChild(form);
    function light() { form.querySelectorAll('.bk-err').forEach(function (e) { e.remove(); }); }
    form.addEventListener('submit', function (e) { e.preventDefault(); busy(go, true); post({ op: 'answer', rooms: said.rooms, beds: said.beds }).then(function (r) { busy(go, false); if (r.ok) return load(true).then(function () { scrollTo(0, 0); }); if (r.fields) wrong(form, r.fields); else settle(r); }, function () { busy(go, false); P.toast('No connection. Try again.'); }); });
  }

  function survey(redraw) {
    var c = card(), s = page.survey, z = page.options.sizes.filter(function (x) { return x.key === pick.size; })[0];
    c.appendChild(t('div', 'pt-label', changed() || s.own ? 'The survey you chose' : 'The survey for your home'));
    c.appendChild(t('h2', null, z.name + (pick.service === 'timber' ? ' damp and timber survey' : ' damp survey')));
    var pr = h('div', 'bk-price'); pr.appendChild(t('b', null, pounds(z.damp + (pick.service === 'timber' ? z.timber : 0)))); pr.appendChild(t('span', null, 'fixed price')); c.appendChild(pr);
    if (!changed() && s.why.length) { var w = h('div', 'bk-why'); s.why.forEach(function (x) { w.appendChild(t('span', 'bk-tag', x)); }); c.appendChild(w); }
    var ul = h('ul', 'bk-ticks');
    [changed() ? z.scope : s.info, 'Your written report within 24 hours of the visit', 'Independent: we don\u2019t sell the repair work'].forEach(function (x) { var li = h('li', null, I.check); li.appendChild(t('span', null, x)); ul.appendChild(li); });
    c.appendChild(ul);
    var area = h('div'); c.appendChild(area);
    var ch = btn('pt-chip', '<span>Change survey</span>', function () {
      ch.hidden = true;
      window.PTSURVEY.draw(area, Object.assign({ extras: [], keep: 'Keep this survey' }, page.options), pick, function (x) { if (x) { pick.service = x.service; pick.size = x.size; } redraw(); });
    });
    c.appendChild(ch);
  }

  function extras(redraw) {
    if (!page.extras.length) return;
    var c = card('Add to the same visit'), first = page.extras.filter(function (x) { return x.suggested || x.on; }), rest = page.extras.filter(function (x) { return !x.suggested && !x.on; });
    function row(into, x) {
      var on = pick.extras.indexOf(x.key) !== -1, b = btn(null, '<b></b><small></small><span class="pt-svc-price"></span>', function () { var i = pick.extras.indexOf(x.key); if (i === -1) pick.extras.push(x.key); else pick.extras.splice(i, 1); redraw(); });
      b.children[0].textContent = x.name; b.children[1].textContent = (x.suggested ? 'Worth it from what your report says. ' : '') + x.info; b.children[2].textContent = '+' + pounds(x.price); b.setAttribute('aria-pressed', String(on)); into.appendChild(b);
    }
    var box = h('div', 'pt-svc'); first.forEach(function (x) { row(box, x); }); if (first.length) c.appendChild(box);
    if (rest.length) P.fold(c, first.length ? 'Other checks' : 'Optional checks', function (inner) { var g = h('div', 'pt-svc'); rest.forEach(function (x) { row(g, x); }); inner.appendChild(g); }, rest.some(function (x) { return pick.extras.indexOf(x.key) !== -1; }));
  }

  function field(form, id, label, o) {
    var l = t('label', null, label), i = t('input'); i.id = 'bk-' + id; i.name = id; i.autocomplete = o.auto || 'off'; i.type = o.type || 'text'; if (o.mode) i.inputMode = o.mode; i.maxLength = o.max || 120; i.value = pick[id] || '';
    i.addEventListener('input', function () { pick[id] = i.value; i.removeAttribute('aria-invalid'); var e = form.querySelector('[data-for="' + id + '"]'); if (e) e.remove(); }); l.appendChild(i); form.appendChild(l); return i;
  }
  function wrong(form, fields) {
    form.querySelectorAll('.bk-err').forEach(function (e) { e.remove(); }); var seen = null;
    Object.keys(fields || {}).forEach(function (k) { var i = form.querySelector('#bk-' + k), e = t('p', 'bk-err', fields[k]); e.dataset.for = k; if (i) { i.setAttribute('aria-invalid', 'true'); i.parentNode.after(e); seen = seen || i; } else form.appendChild(e); });
    if (seen) seen.focus();
  }
  function busy(b, on) { b.classList.toggle('busy', on); b.disabled = on; }

  function where(c, redraw) {
    c.appendChild(t('p', null, 'Where is it? Our times depend on the drive.'));
    var f = h('form', 'bk-form'); field(f, 'address', 'First line of the address', {}); field(f, 'postcode', 'Postcode', { max: 10 });
    var go = h('button', 'pt-btn', '<span class="in">See free times</span>'); go.type = 'submit'; f.appendChild(go); c.appendChild(f);
    f.addEventListener('submit', function (e) { e.preventDefault(); busy(go, true); post({ op: 'where', address: pick.address, postcode: pick.postcode }).then(function (r) { busy(go, false); if (r.ok) { page.needs.where = false; redraw(); } else if (r.fields) wrong(f, r.fields); else settle(r); }, function () { busy(go, false); P.toast('No connection. Try again.'); }); });
  }

  function lastThings(form) {
    if (page.needs.phone) field(form, 'phone', 'Your mobile', { type: 'tel', auto: 'tel', max: 16 });
    if (!page.needs.access) return;
    form.appendChild(t('div', 'pt-label', 'Who will let us in?'));
    var g = h('div', 'pt-svc'), who = h('div', 'bk-form'); form.appendChild(g); form.appendChild(who);
    function draw() { who.textContent = ''; if (pick.access === 'agent') { field(who, 'agent', 'Estate agent\u2019s name', {}); field(who, 'agentPhone', 'Their number, if you have it', { type: 'tel', max: 16 }); } }
    [['customer', 'I will'], ['agent', 'The estate agent'], ['other', 'The seller or tenant']].forEach(function (x) {
      var b = btn(null, '<b>' + x[1] + '</b>', function () { pick.access = x[0]; g.querySelectorAll('button').forEach(function (y) { y.setAttribute('aria-pressed', String(y === b)); }); draw(); label(); });
      b.setAttribute('aria-pressed', String(pick.access === x[0])); g.appendChild(b);
    });
    draw();
  }
  var label = function () {};

  function confirm(box, slot, redraw) {
    box.textContent = ''; var go = h('div', 'bk-go'), form = h('form', 'bk-form'), b = h('button', 'pt-btn', '<span class="in"></span>'), hint = t('p', 'pt-hint'); b.type = 'submit';
    lastThings(form); form.appendChild(b); form.appendChild(hint); go.appendChild(form); box.appendChild(go);
    label = function () {
      b.firstChild.textContent = (books() ? 'Book ' : 'Ask for ') + short(slot.date) + ' at ' + clock(slot.time);
      hint.textContent = pounds(total()) + ' in total. ' + (books() ? 'You pay the ' + pounds(total() / 2) + ' deposit next. Move it or cancel free up to 48 hours before.' : (odd() ? 'You changed the survey, so we\u2019ll check it with you first. ' : pick.access === 'agent' || page.agent ? 'We\u2019ll agree it with the estate agent first. ' : 'We\u2019ll confirm it with you first. ') + 'Nothing to pay now.');
    };
    label();
    form.addEventListener('submit', function (e) {
      e.preventDefault(); busy(b, true);
      post({ op: 'pick', survey: { service: pick.service, size: pick.size, extras: pick.extras }, date: slot.date, time: slot.time, ticket: slot.ticket, phone: pick.phone, access: pick.access, agent: pick.agent, agentPhone: pick.agentPhone }).then(function (r) {
        busy(b, false);
        if (r.fields) return wrong(form, r.fields);
        if (r.error === 'taken') { P.toast('That time has just gone. Pick another.'); pick.slot = null; return redraw(); }
        if (!r.ok) return settle(r);
        if (r.booked) ends('You\u2019re booked', slot, r.page ? ['Pay the deposit to secure it. Your own page has everything else: moving it, messaging us and your report.'] : ['We\u2019ve texted you your own page, to pay the deposit and see everything about your survey.'], r.page ? { text: 'Pay the ' + pounds(total() / 2) + ' deposit', href: r.page } : null);
        else ends('We\u2019ve held that time', slot, [r.agent ? 'We\u2019ll agree it with the estate agent, then confirm it with you.' : 'We\u2019ll be in touch to confirm it.', 'Nothing is booked or paid yet.']);
      }, function () { busy(b, false); P.toast('No connection. Try again.'); });
    });
  }

  function times(redraw) {
    var c = card('Pick a time'), mine = asked += 1;
    if (page.needs.where) return where(c, redraw);
    var area = h('div', 'pt-movearea'), box = h('div'); area.appendChild(h('div', 'pt-ring pt-ring--sm')); c.appendChild(area); c.appendChild(box);
    var leave = function () { return btn('pt-btn ghost', '<span class="in">None of these? Ask us to find one</span>', function () { post({ op: 'leave' }).then(function (r) { if (r.ok) ends('Leave it with us', null, ['We\u2019ll find you a time and be in touch.']); else settle(r); }, function () { P.toast('No connection. Try again.'); }); }); };
    post({ op: 'times', days: 28, survey: { service: pick.service, size: pick.size, extras: pick.extras } }).then(function (r) {
      if (mine !== asked) return; area.textContent = '';
      if (!r.ok) return settle(r);
      if (!r.days.length) { area.appendChild(t('p', null, 'No free times near you just now.')); area.appendChild(leave()); return; }
      var days = h('div', 'pt-days'), slots = h('div', 'pt-times'), was = pick.slot;
      var press = function (wrap, b) { [].forEach.call(wrap.children, function (x) { x.setAttribute('aria-pressed', String(x === b)); }); };
      function show(d) {
        slots.textContent = ''; box.textContent = '';
        d.times.forEach(function (x) { var b = btn(null, null, function () { press(slots, b); pick.slot = { date: x.date, time: x.time }; confirm(box, x, redraw); }); b.textContent = clock(x.time); b.setAttribute('aria-pressed', 'false'); slots.appendChild(b); if (was && was.date === x.date && was.time === x.time) { press(slots, b); confirm(box, x, redraw); } });
      }
      r.days.forEach(function (d, i) {
        var b = btn(null, null, function () { press(days, b); show(d); });
        b.appendChild(t('small', null, say(d.date, { weekday: 'short' }))); b.appendChild(t('b', null, say(d.date, { day: 'numeric' }))); b.appendChild(t('small', null, say(d.date, { month: 'short' })));
        b.setAttribute('aria-label', long(d.date)); days.appendChild(b); var on = was ? was.date === d.date : i === 0; if (on) { press(days, b); show(d); }
      });
      if (!days.querySelector('[aria-pressed="true"]')) { press(days, days.firstChild); show(r.days[0]); }
      area.appendChild(days); area.appendChild(slots); c.appendChild(leave());
    }, function () { if (mine !== asked) return; area.textContent = ''; area.appendChild(t('p', null, 'No connection.')); area.appendChild(btn('pt-btn ghost', '<span class="in">Try again</span>', redraw)); });
  }

  /* Something changed since the page was drawn: booked, held or closed. */
  function settle(r) { if (r && r.error === 'already') return ends('You already have a survey', null, [r.said ? 'It is booked for ' + r.said + '.' : 'We have it on our books.', 'We texted you your own page for it.']); load(true); }

  function draw() {
    var y = scrollY, redraw = function () { main.classList.add('bk-still'); draw(); };
    hello(page.findings.length ? 'What we\u2019d check for you' : 'Your survey', page.line1 ? 'Damp survey at ' + page.line1 : null);
    findings(); survey(redraw); extras(redraw); times(redraw); foot(); scrollTo(0, y);
  }
  function load(quiet) {
    return fetch('/api/quote?doc=book&t=' + encodeURIComponent(token) + (quiet ? '&quiet=1' : ''), { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
      if (!j.ok) { main.textContent = ''; main.appendChild(t('h1', 'pt-title', 'This link doesn\u2019t work')); main.appendChild(t('p', null, 'Check it is the whole link from our email, or reply to that email.')); return; }
      page = j.page; document.documentElement.dataset.site = page.code; brandBar(page.brand);
      if (page.state === 'booked') return ends('You\u2019re booked', page.when, ['We texted you your own page: pay, move it or message us there.']);
      if (page.state === 'held') return ends('We\u2019re holding this time', page.when, ['We\u2019ll be in touch to confirm it. Nothing is booked or paid yet.']);
      if (page.state === 'finished') return ends('This page has finished', null, ['Call us if you still need a survey.']);
      if (page.state === 'asking') { hello('Your price and free times', page.line1 ? 'Damp survey at ' + page.line1 : null); questions(); findings(); foot(); return; }
      if (page.state === 'checking') return ends('We\u2019re checking one thing', null, ['We\u2019ll be in touch with your survey and price.']);
      pick = pick || { service: page.survey.service, size: page.survey.size, extras: page.extras.filter(function (x) { return x.on; }).map(function (x) { return x.key; }), slot: null };
      draw();
    }).catch(function () { P.toast('No connection. Try again.'); });
  }
  /* look=1: one of us seeing it from their card, never counted as them opening it. */
  load(new URLSearchParams(location.search).get('look') === '1');
})();

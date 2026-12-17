/* A tenant's own link (/t/<token>, lib/tenant-link.js): the agent sends it so
   the tenant picks a time for the survey. Picking a time and nothing else: the
   first line of the address and our free times, never the report, the money or
   who the customer is. The brand's name, mark and palette come from the server,
   so this shared file names neither brand. */
(function () {
  'use strict';
  var P = window.PT, I = P.I, h = P.h, t = P.t, btn = P.btn;
  var token = (/^\/t\/([A-Za-z0-9_-]+)$/.exec(location.pathname) || [])[1] || new URLSearchParams(location.search).get('t') || '';
  var main = document.getElementById('main');
  var day = function (d) { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }); };
  var page;

  function post(body) {
    body.doc = 'tenant'; body.t = token;
    return fetch('/api/quote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().catch(function () { return {}; }); });
  }

  function brandBar(brand) {
    var top = h('div', 'pt-top'), logo = h('span', 'pt-logo'), mk = brand.mark || {};
    if (mk.img) { var im = t('img'); im.src = mk.img; im.alt = mk.alt || brand.name; logo.appendChild(im); }
    else { var w = h('span', 'pt-word'), b = t('b', null, (mk.word || [brand.name])[0]); if (mk.word && mk.word[1]) b.appendChild(t('span', null, mk.word[1])); w.appendChild(b); if (mk.tag) w.appendChild(t('small', null, mk.tag)); logo.appendChild(w); }
    top.appendChild(logo); top.appendChild(h('span', 'pt-private', I.lock + '<span>Private to you</span>'));
    var head = document.getElementById('head'); head.textContent = ''; head.appendChild(top);
  }

  function frame(title) {
    main.textContent = '';
    var hello = h('div', 'pt-hello'); hello.appendChild(t('small', null, 'Damp survey at ' + page.line1));
    hello.appendChild(t('h1', 'pt-title', title)); main.appendChild(hello);
  }
  function foot() {
    var f = h('p', 'ag-foot'); f.appendChild(document.createTextNode('Questions? '));
    var tel = t('a', null, 'Call ' + page.brand.phoneLabel); tel.href = 'tel:' + page.brand.phone; f.appendChild(tel); main.appendChild(f);
  }

  function settled(when) {
    frame(when.booked ? 'You\u2019re booked' : 'Time asked for');
    main.appendChild(t('p', 'tn-when', day(when.date) + (when.time ? ' at ' + when.time : '')));
    main.appendChild(t('p', null, when.booked ? 'Thank you. Our surveyor will see you then.' : 'Thank you. We\u2019ll confirm it with your agent.'));
    foot();
  }

  function times() {
    frame('Pick a time');
    var area = h('div', 'pt-movearea'); area.appendChild(t('p', null, 'Finding times...')); main.appendChild(area); foot();
    post({ op: 'times', days: 56 }).then(function (r) {
      area.textContent = '';
      var list = (r.days || []).filter(function (d) { return d.times && d.times.length; });
      if (!r.ok || !list.length) { area.appendChild(t('p', null, 'No free times showing. Please call us and we\u2019ll find one.')); return; }
      var days = h('div', 'pt-days'), slots = h('div', 'pt-times');
      function show(d) {
        slots.textContent = '';
        d.times.forEach(function (x) {
          var b = btn(null, null, function () {
            b.setAttribute('aria-pressed', 'true'); b.disabled = true;
            post({ op: 'pick', date: x.date, time: x.time, ticket: x.ticket }).then(function (p) {
              if (p.ok) settled({ date: x.date, time: x.time, booked: p.booked });
              else { P.toast('That time has just gone. Pick another.'); times(); }
            });
          });
          b.textContent = x.time; slots.appendChild(b);
        });
      }
      list.forEach(function (d, i) {
        var b = btn(null, null, function () { days.querySelectorAll('button').forEach(function (y) { y.setAttribute('aria-pressed', String(y === b)); }); show(d); });
        var dt = new Date(d.date + 'T12:00:00Z');
        b.appendChild(t('small', null, dt.toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }))); b.appendChild(t('b', null, String(dt.getUTCDate())));
        b.setAttribute('aria-label', day(d.date)); b.setAttribute('aria-pressed', String(i === 0)); days.appendChild(b);
      });
      area.appendChild(days); area.appendChild(slots); show(list[0]);
    });
  }

  fetch('/api/quote?doc=tenant&t=' + encodeURIComponent(token), { cache: 'no-store' })
    .then(function (r) { return r.json(); })
    .then(function (j) {
      if (!j.ok) { main.textContent = ''; main.appendChild(t('h1', 'pt-title', 'This link has finished')); main.appendChild(t('p', null, 'Ask your agent if you still need a time.')); return; }
      page = j.page; document.documentElement.dataset.site = page.code; brandBar(page.brand);
      if (page.when) settled(page.when); else times();
    }, function () { P.toast('No connection. Try again.'); });
})();

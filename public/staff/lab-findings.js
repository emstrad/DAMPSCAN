/* The Lab's report findings trial (lib/findings.js; the owner, 8 Dec 2026, made plain
   16 Dec 2026: "so I can actually see what goes on"): the switch that lets ChatGPT
   save a report's findings, where the trial stands (reports on cards, findings saved,
   still to read), the reports waiting with the words to say to ChatGPT, each survey
   caught so far as the house picture a customer's page would show (floors stacked,
   rooms coloured dry, watch or damp), and main causes by postcode district with what
   a postcode page would say once three surveys sit there. Staff only; nothing here
   reaches a customer or the websites. */
(function (global) {
  'use strict';
  var U = global.DSUI;
  var ORDER = ['loft', 'second', 'first', 'ground', 'basement', 'cellar'];
  var rank = function (f) { var i = ORDER.indexOf(String(f || 'ground').toLowerCase().replace(/ floor$/, '')); return i === -1 ? 3 : i; };
  var SAY = { dry: 'Dry', watch: 'Watch', damp: 'Damp' };
  var BRAND = global.DSSURVEY.map('short');
  var day = function (d) { return d ? new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : 'No date'; };
  var who = function (s) { return (s.name || 'No name') + (s.postcode ? ', ' + s.postcode : ''); };

  function house(s) {
    var box = U.node('div', 'lf-house');
    var floors = {};
    (s.rooms || []).forEach(function (r) { var k = r.floor || 'Ground'; (floors[k] = floors[k] || []).push(r); });
    Object.keys(floors).sort(function (a, b) { return rank(a) - rank(b); }).forEach(function (f) {
      var row = U.node('div', 'lf-floor');
      row.appendChild(U.node('span', 'lf-floor-name', f));
      var rooms = U.node('div', 'lf-rooms');
      floors[f].forEach(function (r) {
        var b = U.node('details', 'lf-room is-' + (r.band || 'none'));
        b.appendChild(U.node('summary', null, r.name + (r.readingPct != null ? ' ' + r.readingPct + '%' : '')));
        b.appendChild(U.node('p', null, SAY[r.band] || 'No reading'));
        [['Found', r.finding], ['Fix', r.fix], ['Cost', r.costBand]].forEach(function (x) { if (x[1]) b.appendChild(U.node('p', null, x[0] + ': ' + x[1])); });
        rooms.appendChild(b);
      });
      row.appendChild(rooms); box.appendChild(row);
    });
    return box;
  }

  function tally(el, t) {
    el.textContent = '';
    [[t.reports, 'Reports on cards'], [t.saved, 'Findings saved'], [t.waiting, 'Still to read']].forEach(function (x) {
      var d = U.node('div'); d.appendChild(U.node('b', null, String(x[0]))); d.appendChild(U.node('small', null, x[1])); el.appendChild(d);
    });
  }

  async function load(sec) {
    var list = sec.querySelector('#fd-list'), wait = sec.querySelector('#fd-waiting'), tb = sec.querySelector('#fd-areas');
    [list, wait, tb].forEach(function (x) { x.textContent = ''; });
    var data;
    try { data = await U.get('/api/admin/hours?view=findings'); } catch (e) { list.appendChild(U.node('p', 'panel-note', 'The Lab is for the owners.')); return; }
    var box = sec.querySelector('#sw-findings'); box.checked = data.on; box.disabled = false;
    sec.querySelector('#fd-note').textContent = data.on ? 'On: after attaching a report, ChatGPT reads its findings back and saves them on your yes.' : 'Off: nothing is saved.';
    tally(sec.querySelector('#fd-tally'), data.tally);

    if (!data.waiting.length) wait.appendChild(U.node('p', 'panel-note', 'Nothing waiting.'));
    data.waiting.forEach(function (w) {
      var r = U.node('div', 'fd-row');
      r.appendChild(U.node('b', null, who(w)));
      r.appendChild(U.node('p', 'panel-note', [BRAND[w.site], day(w.day)].filter(Boolean).join(' · ')));
      r.appendChild(U.node('p', 'fd-say', 'Say to ChatGPT: "Save the findings from ' + (w.name || 'their') + '\'s report' + (w.postcode ? ', ' + w.postcode : '') + '"'));
      wait.appendChild(r);
    });

    if (!data.surveys.length) list.appendChild(U.node('p', 'panel-note', 'None saved yet.'));
    data.surveys.forEach(function (s) {
      var card = U.node('div', 'lf-find');
      var head = U.node('div', 'fd-head');
      head.appendChild(U.node('b', null, who(s)));
      head.appendChild(U.node('span', 'c-tag', s.mainCause || 'No cause'));
      card.appendChild(head);
      card.appendChild(U.node('p', 'panel-note', [BRAND[s.site], day(s.day), s.by ? 'saved by ' + s.by : null].filter(Boolean).join(' · ')));
      if (s.summary) card.appendChild(U.node('p', null, s.summary));
      if ((s.rooms || []).length) card.appendChild(house(s));
      else card.appendChild(U.node('p', 'panel-note', 'No rooms saved, only the main cause.'));
      list.appendChild(card);
    });

    /* Each area page: its surveys (a district listed by two pages counts for both), and once three, the
       section it would show, approved here before it goes on the page. */
    if (!data.areas.length) { tb.appendChild(U.node('p', 'panel-note', 'None yet.')); return; }
    data.areas.forEach(function (a) {
      var r = U.node('div', 'fd-row fd-area'); r.id = 'area-' + a.slug;
      var head = U.node('div', 'fd-head');
      head.appendChild(U.node('b', null, a.name + ': ' + a.count + ' survey' + (a.count === 1 ? '' : 's')));
      head.appendChild(U.node('span', 'c-tag' + (a.approvedAt ? ' is-good' : a.ready ? ' is-warn' : ''), a.approvedAt ? 'Live on the page' : a.ready ? 'Ready: check and approve' : 'Needs ' + data.minInArea + ', has ' + a.count));
      r.appendChild(head);
      r.appendChild(U.node('p', 'panel-note', [(global.DSSURVEY.short(a.site === 'ati' ? 'ati-london' : a.site) || a.site), a.districts.join(', '), a.causes.map(function (c) { return c.n + ' ' + c.name; }).join(', ')].join(' · ')));
      if (a.ready) {
        r.appendChild(U.node('small', null, a.approvedAt ? 'On the ' + a.name + ' page now:' : 'What the ' + a.name + ' page would show:'));
        var pv = U.node('div', 'fd-line');
        pv.appendChild(U.node('b', null, 'What we\u2019ve found in ' + a.name));
        pv.appendChild(U.node('p', null, 'From the ' + a.count + ' homes we have surveyed in ' + a.name + ', taken from our own written reports. The main cause we found:'));
        a.causes.forEach(function (c) { pv.appendChild(U.node('p', null, c.name.charAt(0).toUpperCase() + c.name.slice(1) + ': ' + c.n + (c.n === 1 ? ' home' : ' homes'))); });
        if (a.rooms.length) pv.appendChild(U.node('p', null, 'Where damp showed up most: ' + a.rooms.map(function (x) { return x.name; }).join(', ') + '.'));
        r.appendChild(pv);
        var act = U.node('div', 'fd-act');
        var go = U.node('button', a.approvedAt ? 'btn btn--ghost btn--sm' : 'btn btn--primary btn--sm', a.approvedAt ? 'Take it off the page' : 'Approve for the page'); go.type = 'button';
        go.addEventListener('click', async function () {
          if (a.approvedAt && !global.confirm('Take ' + a.name + '\'s findings off its area page?')) return;
          go.disabled = true;
          var res = await U.send('/api/admin/hours', { op: 'area', slug: a.slug, approve: !a.approvedAt });
          if (!res.ok) { go.disabled = false; go.textContent = 'That did not save'; return; }
          load(sec);
        });
        act.appendChild(go); r.appendChild(act);
      }
      tb.appendChild(r);
    });
    /* Opened from the alert: straight to that area. */
    if (location.hash.indexOf('#area-') === 0) { var t = document.getElementById(location.hash.slice(1)); if (t) { var f = t.closest('details'); if (f) f.open = true; t.scrollIntoView({ block: 'center' }); } }
  }

  function start() {
    var sec = document.getElementById('h-findings'); if (!sec) return;
    sec = sec.parentNode;
    var box = sec.querySelector('#sw-findings');
    box.addEventListener('change', async function () {
      box.disabled = true;
      var res = await U.send('/api/admin/hours', { op: 'flag', key: 'report_findings', enabled: box.checked });
      if (!res.ok) { box.checked = !box.checked; sec.querySelector('#fd-note').textContent = 'That did not save.'; box.disabled = false; return; }
      load(sec);
    });
    sec.querySelector('#fd-refresh').addEventListener('click', function () { load(sec); });
    load(sec);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(window);

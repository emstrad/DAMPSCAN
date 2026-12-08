/* The Lab's report findings trial (lib/findings.js; the owner, 8 Dec 2026): the switch
   that lets ChatGPT save a report's findings, each survey caught so far drawn as the
   house picture a customer's page would show (floors stacked, rooms coloured dry,
   watch or damp, no floor plan needed), and main causes by postcode district, the
   figures the postcode damp check would use. Staff only; nothing reaches a customer. */
(function (global) {
  'use strict';
  var U = global.DSUI;
  var ORDER = ['loft', 'second', 'first', 'ground', 'basement', 'cellar'];
  var rank = function (f) { var i = ORDER.indexOf(String(f || 'ground').toLowerCase().replace(/ floor$/, '')); return i === -1 ? 3 : i; };
  var SAY = { dry: 'Dry', watch: 'Watch', damp: 'Damp' };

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
        var sum = U.node('summary', null, r.name + (r.readingPct != null ? ' ' + r.readingPct + '%' : ''));
        b.appendChild(sum);
        [[SAY[r.band] || 'No reading', null], ['Found', r.finding], ['Fix', r.fix], ['Cost', r.costBand]].forEach(function (x) {
          if (x[1] || !x[0].match(/^(Found|Fix|Cost)$/)) b.appendChild(U.node('p', null, x[1] ? x[0] + ': ' + x[1] : x[0]));
        });
        rooms.appendChild(b);
      });
      row.appendChild(rooms); box.appendChild(row);
    });
    return box;
  }

  async function load(sec) {
    var list = sec.querySelector('#fd-list'); list.textContent = '';
    var data;
    try { data = await U.get('/api/admin/hours?view=findings'); } catch (e) { list.appendChild(U.node('p', 'panel-note', 'The Lab is for the owners.')); return; }
    sec.querySelector('#sw-findings').checked = data.on; sec.querySelector('#sw-findings').disabled = false;
    if (!data.surveys.length) list.appendChild(U.node('p', 'panel-note', 'None caught yet.'));
    data.surveys.forEach(function (s) {
      var card = U.node('div', 'lf-find');
      card.appendChild(U.node('b', null, (s.name || 'No name') + (s.postcode ? ', ' + s.postcode : '')));
      card.appendChild(U.node('p', 'panel-note', s.mainCause + (s.summary ? ': ' + s.summary : '') + (s.by ? ' (from ' + s.by + ')' : '')));
      if ((s.rooms || []).length) card.appendChild(house(s));
      list.appendChild(card);
    });
    var tb = sec.querySelector('#fd-districts'); tb.textContent = '';
    if (!data.districts.length) { tb.appendChild(U.node('p', 'panel-note', 'None yet.')); return; }
    data.districts.forEach(function (d) {
      var causes = Object.keys(d.causes).sort(function (a, b) { return d.causes[b] - d.causes[a]; }).map(function (c) { return d.causes[c] + ' ' + c; }).join(', ');
      tb.appendChild(U.node('p', null, d.district + ': ' + d.total + ' survey' + (d.total === 1 ? '' : 's') + ' (' + causes + ')' + (d.shown ? '' : ', hidden until 3')));
    });
  }

  function start() {
    var sec = document.getElementById('h-findings'); if (!sec) return;
    sec = sec.parentNode;
    var box = sec.querySelector('#sw-findings');
    box.addEventListener('change', async function () {
      box.disabled = true;
      var res = await U.send('/api/admin/hours', { op: 'flag', key: 'report_findings', enabled: box.checked });
      if (!res.ok) box.checked = !box.checked;
      sec.querySelector('#fd-note').textContent = res.ok ? (box.checked ? 'On: ChatGPT can save findings after attaching a report.' : 'Off.') : 'That did not save.';
      box.disabled = false;
    });
    sec.querySelector('#fd-refresh').addEventListener('click', function () { load(sec); });
    load(sec);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})(window);

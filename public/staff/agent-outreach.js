/* Outreach on the Agents page (lib/outreach-board.js): a pill on each agent says at a glance who needs a ring. The
   agents who already know us are rung first, then each cold one two days after its first email. Tapping one shows
   every email and call, with Call at the top and one tap for what happened. Partners is the page as it was. */
(function (global) {
  'use strict';
  var U = global.DSUI, node = U.node, box = document.getElementById('ag-outreach'), sw = document.getElementById('ag-switch'), partners = document.getElementById('ag-partners');
  if (!box || !sw) return;
  var AREA = function () { return global.DSSURVEY.here(); }, data = null, q = '', openKey = null;
  /* A refusal comes back as words, not an error: said, never taken as done. */
  var ask = async function (body) { var r = await U.send('/api/admin/agents?area=' + AREA(), body); if (!r.ok) throw new Error((r.data && r.data.message) || 'That didn\u2019t go through. Try again.'); return r.data; };
  var day = function (d) { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }); };
  var when = function (iso) { return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' }); };
  var PILL = { reply: ['Reply waiting', 'is-info'], call: ['Call today', 'is-warn'], partner: ['Partner', 'is-good'], 'new': ['Not emailed yet', ''], quiet: ['Finished', ''], stopped: ['Stopped', ''], knows: ['Knows us', 'is-info'] };
  function pill(p) {
    if (p.key === 'next') return [(p.what === 'call' ? 'Call ' : 'Email ') + day(p.date), ''];
    if (p.key === 'later') return ['Back ' + day(p.date), ''];
    if (p.key === 'call' && p.late) return ['Call: late', 'is-warn'];
    return PILL[p.key];
  }
  var SAID = { no_answer: 'No answer', spoke: 'Spoke', call_back: 'Asked for a call back', yes: 'Said yes', not_now: 'Not now', stop: 'Asked us to stop', interested: 'Interested', meeting: 'Meeting', partner_yes: 'Said yes', wrong_person: 'Wrong person', unsubscribe: 'Asked us to stop', complaint: 'Complained', bounce: 'Didn\u2019t arrive', out_of_office: 'Away', other: 'Replied' };

  function links(r, l) {
    r.textContent = ''; r.appendChild(node('b', null, l.name + ' is a partner'));
    [['Their page', l.theirPage], ['Their booking link', l.bookingLink]].forEach(function (x) { if (!x[1]) return; r.appendChild(node('span', 'c-sub', x[0])); r.appendChild(node('small', 'ag-link', x[1])); var c = node('button', 'btn', 'Copy'); c.type = 'button'; c.addEventListener('click', function () { navigator.clipboard.writeText(x[1]).then(function () { c.textContent = 'Copied'; }, function () { c.textContent = 'Copy failed'; }); }); r.appendChild(c); });
    r.appendChild(node('p', 'c-sub', 'Send their page today.'));
  }
  function call(r, body) {
    var w = node('div', 'ck-body'), note = node('input', 'sv-input'), msg = node('p', 'ck-msg'), date = node('input', 'sv-input'); note.placeholder = 'What was said (optional)'; note.setAttribute('aria-label', 'What was said'); date.type = 'date'; date.setAttribute('aria-label', 'Which day'); msg.setAttribute('role', 'alert');
    var acts = node('div', 'ag-acts'), sure = null, dl = node('label', 'ck-field'); dl.appendChild(node('span', 'c-sub', 'Call back or try again on (optional)')); dl.appendChild(date);
    [['no_answer', 'No answer'], ['spoke', 'Spoke'], ['call_back', 'Call back'], ['yes', 'Said yes'], ['not_now', 'Not now'], ['stop', 'Stop']].forEach(function (o) {
      var b = node('button', 'btn', o[1]); b.type = 'button';
      b.addEventListener('click', async function () {
        /* Stop is for good, so it asks once. */
        if (o[0] === 'stop' && sure !== b) { sure = b; b.textContent = 'Stop for good?'; return; }
        b.disabled = true;
        try { var x = await ask({ op: 'call', key: r.key, outcome: o[0], note: note.value, date: date.value }); if (x.links) links(body, x.links); else { openKey = null; load(); } }
        catch (e) { b.disabled = false; msg.textContent = e.message; }
      });
      acts.appendChild(b);
    });
    w.appendChild(node('span', 'c-label', 'After the call')); w.appendChild(note); w.appendChild(dl); w.appendChild(acts); w.appendChild(msg); return w;
  }

  function row(r) {
    var d = node('details', 'ck-item'), s = node('summary', 'c-row'), l = node('span', 'c-l'), e = node('span', 'c-r'), p = pill(r.pill), last = r.log[0];
    l.appendChild(node('b', null, r.agency));
    l.appendChild(node('small', null, r.known ? r.surveys + ' survey' + (r.surveys === 1 ? '' : 's') + (r.last ? ', last ' + day(r.last) : '') : [[r.name, r.role].filter(Boolean).join(', '), last ? (last.dir === 'call' ? 'Rang ' : last.dir === 'sent' ? 'Emailed ' : 'Replied ') + when(last.at) : r.town].filter(Boolean).join(' \u00b7 ')));
    e.appendChild(node('span', 'c-tag ' + p[1], p[0])); e.appendChild(node('span', 'c-chev', '\u203a')); s.appendChild(l); s.appendChild(e); d.appendChild(s);
    var body = node('div', 'ag-body ck-body'), drawn = false; d.appendChild(body);
    function fill() {
      if (!d.open || drawn) return; drawn = true; openKey = r.key;
      var acts = node('div', 'ag-acts'), cold = !r.known && r.pill.key !== 'partner', may = r.phone && r.tps !== 'listed' && (!cold || r.tps === 'clear') && r.pill.key !== 'stopped';
      if (may) { var c = node('a', 'btn btn--primary', 'Call ' + r.phone); c.href = 'tel:' + String(r.phone).replace(/[^\d+]/g, ''); acts.appendChild(c); }
      if (r.email && r.pill.key !== 'stopped') { var m = node('a', 'btn', 'Email'); m.href = 'mailto:' + r.email; acts.appendChild(m); }
      if (acts.children.length) body.appendChild(acts);
      if (r.line) body.appendChild(node('p', null, r.line));
      if (r.tps === 'listed') body.appendChild(node('p', 'c-sub', 'On the Telephone Preference Service list: email only.'));
      /* A cold number is checked against the lists first: it is the law. */
      else if (cold && r.phone && r.tps !== 'clear' && r.pill.key !== 'stopped') {
        var t = node('div', 'c-next'); t.appendChild(node('b', null, 'Check ' + r.phone + ' first')); t.appendChild(node('span', 'c-sub', 'Is it on the Telephone Preference Service lists (TPS and CTPS)?'));
        var ta = node('div', 'ag-acts'); [['clear', 'Not on them'], ['listed', 'It\u2019s listed']].forEach(function (o) { var b = node('button', 'btn', o[1]); b.type = 'button'; b.addEventListener('click', async function () { await ask({ op: 'tps', key: r.key, tps: o[0] }); load(); }); ta.appendChild(b); });
        var a = node('a', 'btn', 'Open the checker'); a.href = 'https://www.tpsonline.org.uk/'; a.target = '_blank'; a.rel = 'noopener'; ta.appendChild(a); t.appendChild(ta); body.appendChild(t);
      }
      if (['partner', 'stopped', 'new'].indexOf(r.pill.key) === -1) body.appendChild(call(r, body));
      if (r.log.length) {
        body.appendChild(node('span', 'c-label', 'So far'));
        r.log.forEach(function (x) {
          var f = node('details', 'ck-log'), h = node('summary', null, when(x.at) + ': ' + (x.dir === 'sent' ? 'Emailed' + (x.subject ? ', \u201c' + x.subject + '\u201d' : '') : SAID[x.outcome] || 'Note') + (x.by ? ' (' + x.by + ')' : ''));
          f.appendChild(h); f.appendChild(node('p', 'ag-text', x.body || 'No words kept.')); body.appendChild(f);
        });
      }
    }
    d.addEventListener('toggle', fill); d.open = openKey === r.key; fill(); return d;
  }

  function group(title, list, fold) {
    if (!list.length) return;
    var host = box;
    if (fold) { host = node('details', 'ck-done'); host.appendChild(node('summary', 'c-row', title + ' (' + list.length + ')')); box.appendChild(host); } else box.appendChild(node('h2', null, title));
    var rows = node('div', 'c-rows'); list.forEach(function (r) { rows.appendChild(row(r)); }); host.appendChild(rows);
  }
  function draw() {
    box.textContent = '';
    var top = node('p', 'or-top'); top.appendChild(node('b', null, data.ring ? data.ring + ' to ring today' : 'Nobody to ring today'));
    top.appendChild(node('span', 'c-sub', data.paused ? 'Emails paused' + (data.pausedWhy ? ': ' + data.pausedWhy : '') : data.sentToday + ' of ' + data.cap + ' emails sent today')); box.appendChild(top);
    var f = node('input', 'sv-input'); f.type = 'search'; f.placeholder = 'Search outreach'; f.setAttribute('aria-label', 'Search outreach'); f.value = q; box.appendChild(f);
    f.addEventListener('input', function () { q = f.value; draw(); var n = box.querySelector('input'); n.focus(); n.setSelectionRange(q.length, q.length); });
    var hit = function (r) { return !q || [r.agency, r.name, r.email, r.town, r.phone].join(' ').toLowerCase().indexOf(q.trim().toLowerCase()) !== -1; };
    var rows = data.rows.filter(hit), known = data.known.filter(hit), is = function () { var k = [].slice.call(arguments); return function (r) { return k.indexOf(r.pill.key) !== -1; }; };
    group('Needs you now', rows.filter(is('reply', 'call')).concat(known.filter(is('call'))));
    group('Already know us: ring these first', known.filter(is('knows')));
    group('Waiting', rows.filter(is('next', 'later')).concat(known.filter(is('later'))));
    group('Not emailed yet', rows.filter(is('new')), true); group('Partners', rows.filter(is('partner')), true); group('Finished, no reply', rows.filter(is('quiet')), true); group('Stopped', rows.filter(is('stopped')), true);
    if (!rows.length && !known.length) box.appendChild(node('p', 'c-sub', q ? 'Nobody matches.' : 'Nobody yet.'));
  }
  async function load() { try { data = await U.get('/api/admin/agents?view=outreach&area=' + AREA()); } catch (e) { sw.hidden = true; return; } sw.hidden = false; var n = sw.querySelector('[data-v="outreach"] span'); n.textContent = data.ring ? ' ' + data.ring : ''; draw(); }
  function show(v) { sw.querySelectorAll('button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-v') === v)); }); box.hidden = v !== 'outreach'; partners.hidden = v === 'outreach'; }
  sw.addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) { show(b.getAttribute('data-v')); history.replaceState(null, '', location.pathname + location.search + (b.getAttribute('data-v') === 'outreach' ? '#outreach' : '')); } });
  show(location.hash === '#outreach' ? 'outreach' : 'partners'); load();
})(window);

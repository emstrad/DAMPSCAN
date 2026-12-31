/* The Lab: the end-of-form time picker as a customer would see it, from the
   real hours and bookings, and the survey quiz. Owners only. */
(function (global) {
  'use strict';
  var U = global.DSUI;
  var el = function (id) { return document.getElementById(id); };
  var day = function (d) { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }); };
  var short = function (d) { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }); };
  var nice = function (t) { var h = Number(t.slice(0, 2)); return (h % 12 || 12) + (t.slice(3) === '00' ? '' : ':' + t.slice(3)) + (h < 12 ? 'am' : 'pm'); };

  var prices = null;
  function slots(list) {
    var box = el('slots');
    box.textContent = '';
    box.appendChild(U.node('h3', 'quiz-q', 'Thanks, we have your details. Want to pick a time now?'));
    if (!list.length) {
      box.appendChild(U.node('p', 'panel-note', 'No times to offer yet: nobody has set hours on My hours for the next three weeks. The customer would just see "We will call you to arrange a time".'));
      return;
    }
    /* As the customer sees it: the days first, then every free time on the day tapped. */
    var byDay = {};
    list.forEach(function (s) { (byDay[s.date] = byDay[s.date] || []).push(s); });
    var dayRow = U.node('div', 'quiz-options'), times = U.node('div');
    Object.keys(byDay).sort().forEach(function (d) {
      var b = U.node('button', 'quiz-opt', short(d)); b.type = 'button';
      b.addEventListener('click', function () {
        dayRow.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        times.textContent = '';
        times.appendChild(U.node('p', 'lab-day', day(d) + ': pick a time'));
        var row = U.node('div', 'quiz-options');
        byDay[d].forEach(function (s) {
          var t = U.node('button', 'quiz-opt', nice(s.time)); t.type = 'button';
          t.title = 'Would be held for ' + s.surveyor + ' (the customer does not see who)';
          /* Then what the customer sees next, as on the website; nothing is saved. */
          t.addEventListener('click', function () {
            var next = U.node('div', 'bt'); box.textContent = ''; box.appendChild(next);
            box.appendChild(U.node('p', 'panel-note', 'Preview only: on the website this time would now be held 48 hours for ' + s.surveyor + ' and alerted. Nothing has been saved.'));
            global.DSBookPreview.survey(next, prices, day(d) + ' at ' + nice(s.time) + ' is requested. We will be in touch shortly to confirm it.');
          });
          row.appendChild(t);
        });
        times.appendChild(row);
      });
      dayRow.appendChild(b);
    });
    box.appendChild(dayRow);
    box.appendChild(times);
    box.appendChild(U.node('button', 'link-btn', 'No thanks, call me to arrange'));
    box.appendChild(U.node('p', 'panel-note', Object.keys(byDay).length + ' days with free times, ' + list.length + ' times in all. Tap a day to see its times; hover a time to see whose hours it comes from.'));
  }

  async function load() {
    try {
      var pc = el('lab-pc') ? el('lab-pc').value.trim() : '';
      var data = await U.get('/api/admin/hours?view=slots' + (pc ? '&postcode=' + encodeURIComponent(pc) : ''));
      prices = data.prices; surveyPreview();
      el('sw-slots').checked = Boolean(data.live); el('sw-quiz').checked = Boolean(data.quiz); if (el('sw-instant')) el('sw-instant').checked = Boolean(data.instant); if (el('sw-page')) el('sw-page').checked = Boolean(data.page);
      [['slots', data.live], ['quiz', data.quiz], ['instant', data.instant], ['page', data.page]].forEach(function (x) { var t = el('st-' + x[0]); if (t) { t.textContent = x[1] ? 'Live' : 'Off'; t.className = 'c-tag ' + (x[1] ? 'is-good' : 'is-warn'); } });
      el('sw-slots').disabled = el('sw-quiz').disabled = false; if (el('sw-instant')) el('sw-instant').disabled = false; if (el('sw-page')) el('sw-page').disabled = false;
      slots(data.slots);
    } catch (e) { el('slots').textContent = e.message === 'unauthorised' ? '' : 'The Lab is for the owners.'; }
  }

  /* The three booking flows (lab-flows.js), each started fresh from its button. */
  function surveyPreview() {
    if (!prices || !global.DSLabFlows) return;
    var frame = el('quiz');
    var run = function (key) {
      document.querySelectorAll('.lf-pick button').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.flow === key)); });
      global.DSLabFlows.start(frame, key, prices);
    };
    document.querySelectorAll('.lf-pick button').forEach(function (b) { b.onclick = function () { run(b.dataset.flow); }; });
    if (!frame.firstChild) run('C');
  }
  /* The two switches that put the time picker and the survey step on the sites. */
  ['sw-slots', 'sw-quiz', 'sw-instant', 'sw-page'].forEach(function (id) {
    var box = el(id);
    box.addEventListener('change', async function () {
      /* Everything here is live now (the owner, 16 Nov 2026): turning one off asks first, so a stray tap never takes it off the websites. */
      if (!box.checked && !global.confirm('Take this off both websites now?')) { box.checked = true; return; }
      box.disabled = true;
      var res = await U.send('/api/admin/hours', { op: 'flag', key: box.getAttribute('data-key'), enabled: box.checked });
      if (!res.ok) box.checked = !box.checked;
      var tag = el('st-' + id.slice(3)); if (tag && res.ok) { tag.textContent = box.checked ? 'Live' : 'Off'; tag.className = 'c-tag ' + (box.checked ? 'is-good' : 'is-warn'); }
      el('sw-note').textContent = res.ok ? (box.checked ? 'Now live on the websites.' : 'Taken off the websites.') : (res.data && res.data.error) || 'That did not save.';
      box.disabled = false;
    });
  });
  /* The customer portal, before it goes to customers: a fresh link for any survey, opened here. */
  async function portalFind() {
    var box = el('pt-found'); box.textContent = '';
    var q = el('pt-q').value.trim(); if (q.length < 2) return;
    try {
      var data = await U.get('/api/admin/hours?view=portal&q=' + encodeURIComponent(q));
      if (!data.found.length) { box.appendChild(U.node('p', 'panel-note', 'No surveys found.')); return; }
      data.found.forEach(function (j) {
        var b = U.node('button', 'link-btn', j.name + (j.postcode ? ', ' + j.postcode : '') + (j.date ? ', ' + short(j.date) : ''));
        b.type = 'button';
        b.addEventListener('click', async function () {
          var res = await U.send('/api/admin/hours', { op: 'portal', id: j.id });
          if (res.ok) window.open(res.data.url, '_blank', 'noopener'); else b.textContent = (res.data && res.data.error) || 'That did not work.';
        });
        box.appendChild(b);
      });
    } catch (e) { box.textContent = 'The Lab is for the owners.'; }
  }
  el('pt-go').addEventListener('click', portalFind);
  el('pt-q').addEventListener('keydown', function (e) { if (e.key === 'Enter') portalFind(); });

  var r = el('refresh'); if (r) r.addEventListener('click', load);
  if (el('lab-pc-go')) el('lab-pc-go').addEventListener('click', load);
  var o = el('logout'); if (o) o.addEventListener('click', async function () { await fetch('/api/auth/logout', { method: 'POST' }); location.replace('/staff'); });
  load();
})(window);

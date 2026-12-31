/* The Board, a part of Customers (the owner, 31 Dec 2026: the old Surveys board squeezed names to a word a line and said
   what What's next says): every open customer in the stage they are at, one tile each with the one thing worth knowing.
   A tap opens their card, where everything is done. On a phone one stage at a time, on a switch. Stages come from the
   server (lib/surveys.js); a tile still drags to the next stage on a computer, with Undo. */
(function (global) {
  'use strict';
  var U = global.DSUI, S = global.DSSV, node = U.node;
  var COLS = [['enquiry', 'Enquiry'], ['booked', 'Booked'], ['surveyed', 'Surveyed'], ['paid', 'Paid'], ['sent', 'Finished']];
  var MOVE = { booked: 'surveyed', surveyed: 'paid', paid: 'sent' }, BACK = { surveyed: 'booked', paid: 'surveyed', sent: 'paid' };
  var state = { data: null, site: '', surveyor: '', q: '', agentOnly: false, dragging: null, col: 'enquiry' };
  var el = function (id) { return document.getElementById(id); };

  function matches(s) {
    if (state.site && s.site !== state.site) return false;
    if (state.surveyor && s.surveyor !== state.surveyor) return false;
    if (state.agentOnly && !s.awaitingAgent) return false;
    return !state.q || [s.name, s.firstName, s.postcode, s.street, s.phone, s.email, s.agent && s.agent.name].join(' ').toLowerCase().indexOf(state.q) !== -1;
  }
  /* The one thing worth knowing at that stage. */
  function flag(s, col) {
    if (col === 'enquiry') { var d = Math.floor((Date.now() - Date.parse(s.createdAt)) / 86400000); return d < 1 ? ['New today', 'is-info'] : [d + (d === 1 ? ' day' : ' days'), d > 2 ? 'is-warn' : '']; }
    if (s.awaitingAgent) return ['Waiting on the agent', 'is-warn'];
    if (col === 'booked') return s.paid ? ['Paid', 'is-good'] : s.deposit ? ['Deposit in', 'is-good'] : ['No deposit', 'is-warn'];
    if (col === 'sent') return ['Report sent', 'is-good'];
    if (!s.reportSent && s.reportDeadline) {
      var h = Math.round((Date.parse(s.reportDeadline) - Date.now()) / 3600000);
      if (h < 0) return ['Report ' + (h < -48 ? Math.floor(-h / 24) + ' days' : -h + 'h') + ' late', 'is-warn'];
      return ['Report due in ' + h + 'h', 'is-info'];
    }
    return col === 'surveyed' ? ['Not paid', 'is-warn'] : ['Report to send', 'is-info'];
  }
  function tile(s, col) {
    var enquiry = col === 'enquiry', b = node('button', 'bd-tile'); b.type = 'button'; if (!enquiry) b.id = 'job-' + s.id;
    b.appendChild(node('b', null, [s.name || s.firstName || 'No name', String(s.postcode || '').split(' ')[0]].filter(Boolean).join(', ')));
    b.appendChild(node('small', null, enquiry ? (s.issues || []).slice(0, 2).join(', ') || S.BRAND[s.site] : [s.date ? S.shortDate(s.date) + (s.time ? ' ' + s.time : '') : 'No date', S.cap(s.surveyor)].filter(Boolean).join(', ')));
    var f = flag(s, col), t = node('span', 'bd-tags'); t.appendChild(node('span', 'c-tag ' + f[1], f[0])); if (s.todoCount) t.appendChild(node('span', 'c-tag', s.todoCount + (s.todoCount === 1 ? ' to-do' : ' to-dos'))); b.appendChild(t);
    b.addEventListener('click', function () { if (enquiry) global.DSLEADPOP.open(s.leadId, { onChange: load }); else global.DSPOP.open(s.id, { onChange: load }); });
    if (!enquiry) { b.draggable = true; b.addEventListener('dragstart', function (e) { state.dragging = s; e.dataTransfer.setData('text/plain', String(s.id)); }); b.addEventListener('dragend', function () { state.dragging = null; }); }
    return b;
  }

  function draw() {
    var d = state.data, board = el('board'), seg = el('bd-seg'); board.textContent = ''; seg.textContent = '';
    COLS.forEach(function (c) {
      var items = (c[0] === 'enquiry' ? d.enquiries : d.surveys.filter(function (s) { return s.stage === c[0]; })).filter(matches);
      var pick = node('button', null, c[1] + ' '); pick.type = 'button'; pick.appendChild(node('span', null, String(items.length))); pick.setAttribute('aria-pressed', String(state.col === c[0])); pick.addEventListener('click', function () { state.col = c[0]; draw(); }); seg.appendChild(pick);
      var box = node('section', 'bd-col' + (state.col === c[0] ? ' is-on' : '') + (c[0] === 'sent' ? ' is-done' : '')), h = node('h2', null, c[1]); h.appendChild(node('span', null, String(items.length))); box.appendChild(h);
      items.forEach(function (s) { box.appendChild(tile(s, c[0])); });
      if (!items.length) box.appendChild(node('p', 'bd-none', 'Nobody here.'));
      var can = function () { var s = state.dragging; return s && (MOVE[s.stage] === c[0] || BACK[s.stage] === c[0]); };
      box.addEventListener('dragover', function (e) { if (can()) { e.preventDefault(); box.classList.add('is-over'); } }); box.addEventListener('dragleave', function () { box.classList.remove('is-over'); });
      box.addEventListener('drop', async function (e) { e.preventDefault(); box.classList.remove('is-over'); if (!can()) return; try { await S.write({ op: 'move', id: state.dragging.id, to: c[0] }, 'Moved to ' + c[1] + '.', load); } catch (er) { el('state').hidden = false; el('state').textContent = er.message; } load(); });
      board.appendChild(box);
    });
    if (state.col === 'enquiry') global.DSLEADPOP.warm();
  }
  async function load() {
    try { state.data = await U.get('/api/admin/surveys'); el('state').hidden = true; el('content').hidden = false; draw(); } catch (e) { if (e.message !== 'unauthorised') el('state').textContent = 'Could not load the board. Try again.'; }
  }

  document.querySelectorAll('.bd-bar [data-site]').forEach(function (p) {
    p.addEventListener('click', function () { state.site = p.getAttribute('data-site'); document.querySelectorAll('.bd-bar [data-site]').forEach(function (x) { x.setAttribute('aria-pressed', String(x === p)); }); draw(); });
  });
  el('sv-surveyor').addEventListener('change', function () { state.surveyor = this.value; draw(); });
  el('sv-q').addEventListener('input', function () { state.q = this.value.trim().toLowerCase(); draw(); });
  el('sv-agent').addEventListener('change', function () { state.agentOnly = this.checked; draw(); });
  el('sv-new').addEventListener('click', function () { global.DSBOOK.open(null, load); });
  var refresh = el('refresh'); if (refresh) refresh.addEventListener('click', load);
  /* A link to one survey (#job-12: alerts, texts, Search) opens its card. */
  var m = /^#job-(\d+)/.exec(global.location.hash); if (m && global.DSPOP) global.DSPOP.open(Number(m[1]), { onChange: load });
  if (global.location.hash === '#new') global.DSBOOK.open(null, load);
  load();
})(window);

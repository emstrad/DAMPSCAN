/* What's next (the owner, 19 Nov 2026): the To-do page as "what's going on".
   Every open customer once, one next step each, in whose-move order: Your move
   (Needs you now first), Waiting on them, Waiting on agent, Booked, with Gone
   cold folded at the end. Each row says the step, why and since when; what came
   before, their other cards and their to-dos open beneath it. Tapping a row opens their customer card. The same picture
   the server keeps for ChatGPT and Claude (lib/next-up.js, customer_state). */
(function (global) {
  'use strict';
  var U = global.DSUI;
  var el = function (id) { return document.getElementById(id); };
  var NAME = global.DSSURVEY.map('short', { roofing: 'Verge', ac: 'CoolRight' });
  var LANES = { us: ['now', 'us'], them: ['them'], agent: ['agent'], booked: ['booked'] };
  var state = { lane: 'us', data: null, q: '', all: false, open: {} };
  var TOP = 5;
  var pounds = function (p) { return '£' + (p / 100).toFixed(p % 100 ? 2 : 0); };
  var squash = function (s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''); };

  /* "3 days", "5 hours", "just now". */
  function ago(iso) {
    if (!iso) return '';
    var mins = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60000));
    if (mins < 60) return mins < 2 ? 'just now' : mins + ' min';
    var h = Math.round(mins / 60);
    if (h < 24) return h + (h === 1 ? ' hour' : ' hours');
    var d = Math.floor(h / 24);
    return d + (d === 1 ? ' day' : ' days');
  }
  function open(r) {
    if (r.jobId && global.DSPOP) { global.DSPOP.open(r.jobId, { onChange: load }); return; }
    if (r.href) { location.href = r.href; return; }
    /* An enquiry's card opens here too, on its own business's board. */
    if (r.leadId) global.DSLEADPOP.open(r.leadId, { site: r.site, onChange: load });
  }

  /* One line each: who, the one next step, why and how long. Everything else about them opens beneath (the owner,
     31 Dec 2026: "anything previous, folded under that latest"). The name opens their card. */
  function row(r) {
    var li = U.node('li', 'nu-item' + (r.lane === 'now' ? ' is-now' : ''));
    var b = U.node('button', 'c-row nu-row'); b.type = 'button';
    var l = U.node('span', 'c-l');
    l.appendChild(U.node('b', null, (r.name || 'No name') + (r.postcode ? ', ' + r.postcode : '')));
    l.appendChild(U.node('span', 'nu-next', r.next));
    l.appendChild(U.node('small', null, r.owed ? r.why : [r.why, r.since ? ago(r.since) : null].filter(Boolean).join(' \u00b7 ')));
    var right = U.node('span', 'c-r');
    if (r.owedPence) right.appendChild(U.node('span', 'c-tag is-warn', pounds(r.owedPence)));
    if (r.oldMoney) right.appendChild(U.node('span', 'c-tag', 'Old money'));
    var has = global.DSCLAIM.tag(r.claim); if (has) right.appendChild(has);
    if (r.postponed) right.appendChild(U.node('span', 'c-tag', 'Postponed'));
    right.appendChild(U.node('span', 'c-chev', '\u203a'));
    b.appendChild(l); b.appendChild(right);
    b.addEventListener('click', function () { if (r.reply) { readReplies(); return; } open(r); });
    li.appendChild(b);
    /* The brain read something in an email and asks before doing it. */
    if (r.ask) {
      var ask = U.node('div', 'nu-ask');
      var yes = U.node('button', 'c-ok', 'Yes, paid in full'); yes.type = 'button';
      var no = U.node('button', 'c-quiet', 'Not right'); no.type = 'button';
      var answer = async function (y) { yes.disabled = no.disabled = true; try { await U.send('/api/admin/todos', { op: 'ask', id: r.ask.id, yes: y }); } catch (e) { /* shown on reload */ } load(); };
      yes.addEventListener('click', function () { answer(true); }); no.addEventListener('click', function () { answer(false); });
      ask.appendChild(yes); ask.appendChild(no); li.appendChild(ask);
    }
    li.appendChild(under(r));
    return li;
  }

  /* What came before, their other cards, who is on it, their to-dos and a drafted reply, one tap beneath. */
  function under(r) {
    var todos = r.todos || [], also = r.also || [], live = todos.filter(function (t) { return !t.looksDone; }).length;
    var d = U.node('details', 'nu-under'), s = U.node('summary');
    s.appendChild(U.node('span', null, 'Before this'));
    [also.length ? '+' + also.length + (also.length === 1 ? ' other card' : ' other cards') : null, live ? live + (live === 1 ? ' to-do' : ' to-dos') : null, r.draft ? 'Reply drafted' : null].filter(Boolean).forEach(function (t) { s.appendChild(U.node('span', 'c-tag', t)); });
    d.appendChild(s); state.open[r.key] && (d.open = true); d.addEventListener('toggle', function () { state.open[r.key] = d.open; });
    var past = U.node('ul', 'nu-past');
    if (r.then) past.appendChild(U.node('li', null, 'After that: ' + r.then));
    (r.before || []).forEach(function (x) { var i = U.node('li'); i.appendChild(U.node('small', null, new Date(x.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' }))); i.appendChild(U.node('span', null, x.say)); past.appendChild(i); });
    if (!past.children.length) past.appendChild(U.node('li', 'c-sub', 'Nobody in touch yet'));
    d.appendChild(past);
    also.forEach(function (x) {
      var o = U.node('button', 'c-row nu-also'), l = U.node('span', 'c-l'); o.type = 'button';
      l.appendChild(U.node('b', null, (x.kind === 'lead' ? 'Enquiry' : 'Survey') + (x.postcode ? ', ' + x.postcode : ''))); l.appendChild(U.node('small', null, x.next));
      o.appendChild(l); o.appendChild(U.node('span', 'c-chev', '\u203a')); o.addEventListener('click', function () { open(x); }); d.appendChild(o);
    });
    var chips = U.node('div', 'nu-chips');
    chips.appendChild(U.node('span', 'c-sub', NAME[r.site] || ''));
    if (r.phone) { var a = U.node('a', 'chip', 'Call'); a.href = 'tel:' + String(r.phone).replace(/[^\d+]/g, ''); chips.appendChild(a); }
    if (r.email) { var m = U.node('a', 'chip', 'Email'); m.href = 'mailto:' + r.email; chips.appendChild(m); }
    /* Who is on it: one tap, and the other owner's phone hears (claims.js). */
    if ((r.claim || r.lane === 'now' || r.lane === 'us') && (r.jobId || r.leadId)) {
      chips.appendChild(global.DSCLAIM.control({ kind: r.leadId && !r.jobId ? 'lead' : 'job', id: r.jobId || r.leadId, site: r.site, name: r.name }, r.claim, load, { bare: true }));
    }
    d.appendChild(chips);
    /* A reply the assistant drafted after the inbox sweep: read here, approved and sent from the person's own assistant. */
    if (r.draft) {
      var f = U.node('details', 'nu-draft');
      f.appendChild(U.node('summary', null, 'Reply drafted: ' + (r.draft.subject || 'no subject')));
      f.appendChild(U.node('p', 'nu-draft-text', r.draft.text));
      if ((r.draft.siteChecks || []).length) {
        f.appendChild(U.node('b', 'c-label', 'Checks it proposes'));
        var ul = U.node('ul', 'nu-draft-checks');
        r.draft.siteChecks.forEach(function (c) { ul.appendChild(U.node('li', null, c)); });
        f.appendChild(ul);
      }
      d.appendChild(f);
    }
    /* Their to-dos tick off and add right here, as on their card. */
    if (global.DSTODOS && !r.quoted && (r.jobId || r.leadId)) {
      var box = U.node('div', 'nu-todos');
      global.DSTODOS.render(box, r.jobId ? r.jobId : { leadId: r.leadId }, todos, load, { fold: true });
      d.appendChild(box);
    }
    return d;
  }
  function readReplies() { var b = el('nu-replies'); b.hidden = false; b.open = true; b.scrollIntoView({ block: 'start' }); }

  function matches(r) {
    if (!state.q) return true;
    var hay = squash([r.name, r.postcode, r.phone, r.email, r.next].join(' '));
    return state.q.split(/\s+/).map(squash).filter(Boolean).every(function (w) { return hay.indexOf(w) !== -1; });
  }

  function draw() {
    var d = state.data; if (!d) return;
    var c = d.counts || {};
    document.querySelectorAll('#nu-lanes [data-lane]').forEach(function (x) {
      var k = x.getAttribute('data-lane'), n = k === 'us' ? c.us : c[k];
      x.setAttribute('aria-pressed', String(k === state.lane));
      x.querySelector('span').textContent = n ? ' ' + n : '';
    });
    var list = el('nu-list'); list.textContent = '';
    var rows = (d.rows || []).filter(matches);
    var mine = state.q ? rows : rows.filter(function (r) { return LANES[state.lane].indexOf(r.lane) !== -1; });
    var now = mine.filter(function (r) { return r.lane === 'now'; });
    /* An area page's findings ready three days and still not approved (lib/area-findings.js). */
    var areas = state.lane === 'us' && !state.q ? d.areas || [] : [];
    var ring = state.lane === 'us' && !state.q ? d.ring || 0 : 0;
    if ((now.length || areas.length || ring) && !state.q) list.appendChild(U.node('li', 'c-label nu-head', 'Needs you now'));
    /* Tom's calls to estate agents (lib/outreach-board.js), one line. */
    if (ring) {
      var rl = U.node('li', 'nu-item is-now'), ra = U.node('a', 'c-row nu-row'); ra.href = '/staff/agents.html?area=' + global.DSSURVEY.here() + '#outreach';
      var rs = U.node('span', 'c-l'); rs.appendChild(U.node('b', null, ring + ' estate agent' + (ring === 1 ? '' : 's') + ' to ring')); rs.appendChild(U.node('span', 'nu-next', 'Ring them today'));
      ra.appendChild(rs); ra.appendChild(U.node('span', 'c-chev', '\u203a')); rl.appendChild(ra); list.appendChild(rl);
    }
    areas.forEach(function (a) {
      var li = U.node('li', 'nu-item is-now'), link = U.node('a', 'c-row nu-row'); link.href = '/staff/lab.html#area-' + a.slug;
      var l = U.node('span', 'c-l'); l.appendChild(U.node('b', null, a.name + ' area page'));
      l.appendChild(U.node('span', 'nu-next', 'Check and approve what we\u2019ve found'));
      l.appendChild(U.node('small', null, a.count + ' surveys, ready since ' + new Date(a.since).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })));
      link.appendChild(l); link.appendChild(U.node('span', 'c-chev', '\u203a')); li.appendChild(link); list.appendChild(li);
    });
    /* The five that matter most, the rest one tap away (the owner, 31 Dec 2026: "really clean"). */
    var short = state.lane === 'us' && !state.q && !state.all && mine.length > TOP + 1, seen = short ? mine.slice(0, TOP) : mine;
    seen.forEach(function (r, i) {
      if (!state.q && i && r.lane !== 'now' && seen[i - 1].lane === 'now') list.appendChild(U.node('li', 'c-label nu-head', 'Then'));
      list.appendChild(row(r));
    });
    if (short) {
      var ml5 = U.node('li', 'nu-morerow'), more = U.node('button', 'c-quiet nu-more', 'And ' + (mine.length - TOP) + ' more'); more.type = 'button';
      more.addEventListener('click', function () { state.all = true; draw(); }); ml5.appendChild(more); list.appendChild(ml5);
    }
    el('nu-empty').hidden = mine.length > 0 || areas.length > 0 || ring > 0;
    el('nu-empty').textContent = state.q ? 'Nobody matches.' : { us: 'Nothing waiting on you.', them: 'Nobody to wait on.', agent: 'No agents to wait on.', booked: 'Nothing booked ahead.' }[state.lane];
    /* Gone cold, folded at the end of Waiting on them: to try again later. */
    var cold = rows.filter(function (r) { return r.lane === 'cold'; });
    var cf = el('nu-cold'); cf.hidden = state.lane !== 'them' || !cold.length || Boolean(state.q);
    el('nu-cold-n').textContent = String(cold.length);
    var cl = el('nu-cold-list'); cl.textContent = '';
    cold.forEach(function (r) { cl.appendChild(row(r)); });
    /* Missing payments, folded at the end of Your move: settled at what came in, the rest still owed. */
    var miss = rows.filter(function (r) { return r.lane === 'missing'; });
    el('nu-miss').hidden = state.lane !== 'us' || !miss.length || Boolean(state.q);
    el('nu-miss-n').textContent = String(miss.length);
    var ml = el('nu-miss-list'); ml.textContent = '';
    miss.forEach(function (r) { ml.appendChild(row(r)); });
  }

  /* The last 24 hours and every check (lib/overnight.js): one folded line, amber if a check needs a look. */
  function drawDay(o) {
    var box = el('nu-day'); box.hidden = !o; if (!o) return;
    var top = o.lines.filter(function (l) { return l.n; }).slice(0, 3).map(function (l) { return l.said; });
    el('nu-day-sub').textContent = top.length ? top.join(' · ') : 'Quiet';
    var warn = o.checks.filter(function (c) { return c.state === 'warn'; }).length;
    var tag = el('nu-day-tag'); tag.textContent = warn ? warn + (warn === 1 ? ' check' : ' checks') + ' to look at' : 'All sweet';
    tag.className = 'c-tag ' + (warn ? 'is-warn' : 'is-good');
    box.classList.toggle('is-warn', warn > 0);
    var lines = el('nu-day-lines'); lines.textContent = '';
    o.lines.forEach(function (l) { lines.appendChild(U.node('li', l.n ? null : 'is-quiet', l.said)); });
    var checks = el('nu-day-checks'); checks.textContent = '';
    o.checks.forEach(function (c) {
      var li = U.node('li', 'is-' + c.state);
      li.appendChild(U.node('b', null, c.name)); li.appendChild(U.node('small', null, c.said));
      checks.appendChild(li);
    });
  }

  /* Money in, for a business with its own books (ATi and DampScan's is on Money, In and out: money-in.js). */
  function drawMoney(m) {
    var box = el('nu-money'); box.hidden = !m; if (!m) return;
    var gbp = global.DSMONEYIN.gbp, list = el('nu-money-list'); list.textContent = '';
    el('nu-money-sub').textContent = gbp(m.today) + ' today \u00b7 ' + gbp(m.week) + ' this week';
    el('nu-money-tag').textContent = m.rows.length + (m.rows.length === 1 ? ' payment' : ' payments');
    global.DSMONEYIN.draw(list, m, load);
  }

  async function load() {
    try {
      state.data = await U.get('/api/admin/todos?view=next');
      el('nu-state').hidden = true;
      global.DSENQTODAY.draw(state.data.enquiries, { ago: ago, open: open, load: load });
      drawDay(state.data.last24);
      drawMoney(state.data.moneyIn);
      draw();
    } catch (e) {
      if (e.message === 'unauthorised') return;
      el('nu-state').hidden = false; el('nu-state').textContent = 'Could not load. Pull to refresh.';
    }
  }

  document.querySelectorAll('#nu-lanes [data-lane]').forEach(function (b) {
    b.addEventListener('click', function () { state.lane = b.getAttribute('data-lane'); state.all = false; try { sessionStorage.setItem('nu-lane', state.lane); } catch (e) { /* private mode */ } draw(); });
  });
  try { var keep = sessionStorage.getItem('nu-lane'); if (LANES[keep]) state.lane = keep; } catch (e) { /* private mode */ }
  el('nu-q').addEventListener('input', function () { state.q = el('nu-q').value.trim(); draw(); });
  /* Charvis's replies, one at a time, for whoever manages a brand (charvis-replies.js); #replies opens them. */
  async function replies() {
    var d; try { d = await U.get('/api/admin/replies'); } catch (e) { return; }
    var n = d.waiting.length + d.practice.length + d.stuck.length, box = el('nu-replies'), tag = el('nu-replies-tag'); box.hidden = !(n || d.state.live || d.state.marked);
    tag.textContent = n ? n + ' to read' : 'None waiting'; tag.className = 'c-tag ' + (n ? 'is-warn' : 'is-good');
    if (!box.hidden && location.hash === '#replies' && !box.dataset.seen) { box.open = true; box.scrollIntoView({ block: 'start' }); } box.dataset.seen = '1';
  }
  el('nu-replies').addEventListener('toggle', function () { var b = el('nu-replies-box'); b.textContent = ''; if (this.open) global.DSCHARVIS.fill(b, replies); });
  replies();
  global.DSNEXTUP = { load: load };
  load();
})(window);

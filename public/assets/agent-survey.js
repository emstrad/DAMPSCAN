/* Upload a pre-purchase survey on the estate agent's page (lib/agent-surveys.js): PDFs or photos, while booking or on
   a property's card, read by our surveyor before the visit. The tick shows once a file is chosen. */
(function (global) {
  'use strict';
  var P = global.PT, h = P.h, t = P.t, btn = P.btn, MAX = 6;

  function upload(file) {
    var type = file.type || 'application/octet-stream';
    return fetch('/api/upload?mode=presign', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: file.name, type: file.type }) })
      .then(function (r) { return r.json(); }).then(function (s) {
        if (s.ok && s.url) return fetch(s.url, { method: 'PUT', headers: { 'Content-Type': type }, body: file }).then(function (r) { if (!r.ok) throw new Error(); return s.path; });
        return fetch('/api/upload?name=' + encodeURIComponent(file.name), { method: 'POST', headers: { 'Content-Type': type }, body: file })
          .then(function (r) { return r.json(); }).then(function (x) { if (!x.ok || !x.path) throw new Error(); return x.path; });
      });
  }

  /* The picker. keep: { files, agreed }, so stepping back in Quick book loses nothing. */
  function picker(box, keep) {
    keep.files = keep.files || [];
    var lab = h('label', 'pt-btn ghost', '<span class="in">Choose files or photos</span>'), inp = t('input'), list = h('ul', 'ck-files'), row = h('label', 'ag-tick'), tick = t('input');
    inp.type = 'file'; inp.accept = 'application/pdf,image/*'; inp.multiple = true; inp.className = 'ck-input'; inp.setAttribute('aria-label', 'Choose the survey'); lab.appendChild(inp);
    tick.type = 'checkbox'; tick.checked = Boolean(keep.agreed); tick.addEventListener('change', function () { keep.agreed = tick.checked; });
    row.appendChild(tick); row.appendChild(t('span', null, 'The buyer is happy for us to see it'));
    function draw() {
      list.textContent = ''; row.hidden = !keep.files.length;
      keep.files.forEach(function (f, i) { var li = t('li', null, f.name), x = btn('pt-chip', 'Remove', function () { keep.files.splice(i, 1); draw(); }); x.setAttribute('aria-label', 'Remove ' + f.name); li.appendChild(x); list.appendChild(li); });
    }
    inp.addEventListener('change', function () {
      Array.prototype.forEach.call(inp.files || [], function (f) {
        if (keep.files.length >= MAX) { P.toast('Six files is the most we can take.'); return; }
        if (!/\.(pdf|jpe?g|png|webp|heic|heif)$/i.test(f.name)) { P.toast('Send a PDF or a photo.'); return; }
        keep.files.push(f);
      });
      inp.value = ''; draw();
    });
    box.appendChild(lab); box.appendChild(list); box.appendChild(row); draw();
  }
  /* What stops it going, in words, or null. */
  function problem(keep) { return keep.files && keep.files.length && !keep.agreed ? 'Tick to say the buyer is happy for us to see it.' : null; }

  /* Uploads each file, then puts them on that property. where: { job } or { lead }. */
  function send(keep, where) {
    var paths = [];
    return keep.files.reduce(function (ch, f) { return ch.then(function () { return upload(f).then(function (x) { paths.push(x); }); }); }, Promise.resolve())
      .then(function () { return global.AGENT.post({ op: 'survey_file', job: where.job, lead: where.lead, paths: paths, agreed: keep.agreed === true }); })
      .then(function (r) { if (!r.ok) throw new Error(r.error || ''); return r; });
  }

  /* On a property's card, until its report is ready. */
  function card(c, s) {
    if (['arranging', 'requested', 'confirm', 'booked', 'visited'].indexOf(s.stage.key) === -1) return;
    var open = btn('pt-btn ghost', s.surveys ? 'Add to the pre-purchase survey' : 'Upload a pre-purchase survey', function () {
      open.remove();
      /* ag-note: the page never redraws while this is open. */
      var box = h('div', 'ag-share ag-note'), keep = {}, msg = t('p', 'ck-msg', ''); msg.setAttribute('role', 'alert'); picker(box, keep); box.appendChild(msg); box.addEventListener('change', function () { msg.textContent = ''; });
      var go = btn('pt-btn', '<span class="in">Send it</span>', function () {
        msg.textContent = keep.files.length ? problem(keep) || '' : 'Choose the survey first.'; if (msg.textContent) return;
        go.classList.add('busy'); go.disabled = true;
        send(keep, s.kind === 'job' ? { job: s.id } : { lead: s.id }).then(function () { P.toast('Sent. Our surveyor will read it before the visit.'); global.AGENT.reload(true); },
          function (e) { go.classList.remove('busy'); go.disabled = false; msg.textContent = e.message === 'reported' ? 'The report is already done for this one.' : 'It didn\u2019t upload. If it\u2019s in iCloud or Files, open it first, then try again.'; });
      });
      box.appendChild(go); c.appendChild(box);
    });
    c.appendChild(open);
  }
  global.AGENTSURVEY = { picker: picker, problem: problem, send: send, card: card };
})(window);

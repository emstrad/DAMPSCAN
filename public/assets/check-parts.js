/* The free check's shared parts (lib/agent-checks.js): sending a survey (files, photos or pasted words) and the
   five-line answer. Used by the agent's page (agent-check.js) and the buyer's link (check.js); names neither brand. */
(function (global) {
  'use strict';
  var P = global.PT, h = P.h, t = P.t, btn = P.btn;
  var MAX = 6;
  var WORRY = { low: ['Low worry', 'good'], check: ['Worth checking', 'warn'], soon: ['Act soon', 'warn'] };

  function upload(file) {
    var type = file.type || 'application/octet-stream';
    return fetch('/api/upload?mode=presign', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: file.name, type: file.type }) })
      .then(function (r) { return r.json(); }).then(function (s) {
        if (s.ok && s.url) return fetch(s.url, { method: 'PUT', headers: { 'Content-Type': type }, body: file }).then(function (r) { if (!r.ok) throw new Error(); return s.path; });
        return fetch('/api/upload?name=' + encodeURIComponent(file.name), { method: 'POST', headers: { 'Content-Type': type }, body: file })
          .then(function (r) { return r.json(); }).then(function (x) { if (!x.ok || !x.path) throw new Error(); return x.path; });
      });
  }

  /* The survey: files or photos, or the words pasted in. agree: the line they tick. send({paths, words}) answers
     {ok} or {error}; words(error) says it plainly. */
  function form(box, o) {
    var files = [], list = h('ul', 'ck-files');
    var pickF = h('label', 'pt-btn ghost', '<span class="in">Choose files or photos</span>'), inp = t('input');
    inp.type = 'file'; inp.accept = 'application/pdf,image/*'; inp.multiple = true; inp.className = 'ck-input'; inp.setAttribute('aria-label', 'Choose files or photos'); pickF.appendChild(inp);
    function draw() {
      list.textContent = '';
      files.forEach(function (f, i) { var li = t('li', null, f.name), x = btn('pt-chip', 'Remove', function () { files.splice(i, 1); draw(); }); x.setAttribute('aria-label', 'Remove ' + f.name); li.appendChild(x); list.appendChild(li); });
    }
    inp.addEventListener('change', function () {
      Array.prototype.forEach.call(inp.files || [], function (f) {
        if (files.length >= MAX) { P.toast('Six files is the most we can take.'); return; }
        if (!/\.(pdf|jpe?g|png|webp|heic|heif)$/i.test(f.name)) { P.toast('That didn\u2019t work: send a PDF or a photo.'); return; }
        files.push(f);
      });
      inp.value = ''; draw();
    });
    box.appendChild(pickF); box.appendChild(list);
    var lab = t('label', 'pt-label', 'Or paste the words'), wrap = h('div', 'pt-field'), words = t('textarea'); words.id = 'ck-words'; lab.htmlFor = 'ck-words'; words.rows = 3; words.maxLength = 20000;
    wrap.appendChild(words); box.appendChild(lab); box.appendChild(wrap);
    var tick = null;
    if (o.agree) { var row = h('label', 'ag-tick'); tick = t('input'); tick.type = 'checkbox'; tick.id = 'ck-agree'; row.appendChild(tick); row.appendChild(t('span', null, o.agree)); box.appendChild(row); }
    var msg = t('p', 'ck-msg', ''); msg.setAttribute('role', 'alert'); box.appendChild(msg);
    var go = btn('pt-btn', '<span class="in">' + (o.label || 'Send it') + '</span>', function () {
      msg.textContent = '';
      if (!files.length && words.value.trim().length < 20) { msg.textContent = 'Add the survey, or paste what it says about damp.'; return; }
      if (tick && !tick.checked) { msg.textContent = o.agreeFirst; return; }
      go.classList.add('busy'); go.disabled = true; box.classList.add('ck-busy');
      var paths = [], stop = function (m) { go.classList.remove('busy'); go.disabled = false; box.classList.remove('ck-busy'); msg.textContent = m; };
      files.reduce(function (ch, f) { return ch.then(function () { return upload(f).then(function (x) { paths.push(x); }); }); }, Promise.resolve()).then(function () {
        return o.send({ paths: paths, words: words.value.trim(), agreed: tick ? tick.checked : true }).then(function (r) {
          if (r.ok) { box.classList.remove('ck-busy'); return; }
          stop(o.words(r) || 'That didn\u2019t go through. Try again.');
        });
      }).catch(function () { stop('A file didn\u2019t upload. If it\u2019s in iCloud or Files, open it first, then try again.'); });
    });
    box.appendChild(go);
  }

  function answer(box, a) {
    if (a.urgent) box.appendChild(P.banner('bad', a.urgent));
    var w = WORRY[a.worry] || WORRY.check, b = h('span', 'pt-badge ' + w[1]); b.appendChild(t('span', null, w[0])); box.appendChild(b);
    [['What it says about damp', a.says], ['What it doesn\u2019t tell you', a.missing], ['What to ask next', a.ask], [a.survey ? 'A damp survey is worth it' : 'You don\u2019t need a damp survey yet', a.why]].forEach(function (x) {
      var s = h('div', 'ck-line'); s.appendChild(t('b', null, x[0])); s.appendChild(t('p', null, x[1])); box.appendChild(s);
    });
    box.appendChild(t('small', 'ck-note', (a.corrected ? 'Corrected ' : 'Answered ') + new Date(a.at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' }) + '. This explains somebody else\u2019s survey. We haven\u2019t visited the property.'));
    if ((a.earlier || []).length) P.fold(box, 'What we said before', function (inner) { a.earlier.forEach(function (e) { inner.appendChild(t('p', null, e.says)); }); });
  }
  var due = function (iso) { return new Date(iso).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'Europe/London' }); };
  global.CHECKS = { form: form, answer: answer, due: due };
})(window);

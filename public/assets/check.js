/* The buyer's link for a free check (/c/<token>, lib/check-share.js): they send their own survey, or read the damp
   points from it and book. Only the first line of the address is shown, never the file or the agent's other work.
   The brand's name, mark and palette come from the server, so this shared file names neither brand. */
(function () {
  'use strict';
  var P = window.PT, C = window.CHECKS, h = P.h, t = P.t;
  var token = (/^\/c\/([A-Za-z0-9_-]+)$/.exec(location.pathname) || [])[1] || '', api = '/api/quote?doc=check&t=' + encodeURIComponent(token);
  var main = document.getElementById('main');

  function brandBar(p) {
    var top = h('div', 'pt-top'), brand = p.brand, mk = brand.mark || {}, logo = h('span', 'pt-logo' + (p.logo ? ' ag-own' : ''));
    if (p.logo) { var own = t('img'); own.src = api + '&file=logo'; own.alt = p.agent; logo.appendChild(own); }
    else if (mk.img) { var im = t('img'); im.src = mk.img; im.alt = mk.alt || brand.name; logo.appendChild(im); }
    else { var w = h('span', 'pt-word'), b = t('b', null, (mk.word || [brand.name])[0]); if (mk.word && mk.word[1]) b.appendChild(t('span', null, mk.word[1])); w.appendChild(b); logo.appendChild(w); }
    top.appendChild(logo); top.appendChild(t('span', 'ag-by', p.logo ? 'Checked by ' + brand.name : 'Sent by ' + p.agent));
    var head = document.getElementById('head'); head.textContent = ''; head.appendChild(top);
  }
  function frame(p, title) { main.textContent = ''; var hello = h('div', 'pt-hello'); hello.appendChild(t('small', null, p.line1)); hello.appendChild(t('h1', 'pt-title', title)); main.appendChild(hello); }
  function thanks(p) { frame(p, 'Thank you'); main.appendChild(t('p', null, 'We\u2019ll read it and the answer will be on this page by 5pm on the next working day. ' + p.agent + ' will see it too.')); }

  function draw(p) {
    document.documentElement.dataset.site = p.code; brandBar(p);
    if (p.status === 'answered') {
      frame(p, 'The damp points from your survey');
      var card = h('article', 'pt-card ag-card'); C.answer(card, p.answer); main.appendChild(card);
      if (p.book) { var a = h('a', 'pt-btn', '<span class="in">Book a damp survey</span>'); a.href = p.book; main.appendChild(a); }
    } else if (p.status === 'new') thanks(p);
    else {
      frame(p, p.status === 'need' ? 'We need a clearer copy' : 'Send us your survey');
      if (p.status === 'need') main.appendChild(P.banner('warn', p.need));
      else main.appendChild(t('p', null, 'We\u2019ll tell you what it says about damp, in plain English. Free.'));
      var box = h('div', 'ag-body'); main.appendChild(box);
      C.form(box, { agree: 'I\u2019m happy for ' + p.brand.name + ' to read it and share the damp points with ' + p.agent, agreeFirst: 'Tick to say you agree.',
        send: function (x) { x.doc = 'check'; x.t = token; return fetch('/api/quote', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(x) }).then(function (r) { return r.json().catch(function () { return {}; }); }).then(function (r) { if (r.ok) thanks(p); return r; }); },
        words: function (r) { return r.error === 'own' ? 'That\u2019s one of our own reports. Call us about it any time.' : r.error === 'too_many_requests' ? 'That\u2019s a lot at once. Try again in ten minutes.' : null; } });
    }
    var f = h('p', 'ag-foot'); f.appendChild(document.createTextNode('Questions? ')); var tel = t('a', null, 'Call ' + p.brand.phoneLabel); tel.href = 'tel:' + p.brand.phone; f.appendChild(tel); main.appendChild(f);
  }
  fetch(api, { cache: 'no-store' }).then(function (r) { return r.json(); }).then(function (j) {
    if (!j.ok) { main.textContent = ''; main.appendChild(t('h1', 'pt-title', 'This link has finished')); main.appendChild(t('p', null, 'Ask your estate agent for a new one.')); return; }
    draw(j.page);
  }, function () { P.toast('No connection. Try again.'); });
})();

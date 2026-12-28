/* The estate agent's page, two small parts (the owner, 17 Dec 2026): sending a
   tenant their own link to pick a time (lib/tenant-link.js), shared from the
   agent's phone by WhatsApp, text or email, or copied; and the agent's choice of
   a text when a time is booked or a report is ready (lib/agent-alerts.js). */
(function () {
  'use strict';
  var P = window.PT, h = P.h, t = P.t, btn = P.btn;

  function chip(label, href) { var a = h('a', 'pt-chip'); a.textContent = label; a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; }

  function tenant(card, s) {
    var old = card.querySelector('.ag-share'); if (old) { old.remove(); return; }
    var box = h('div', 'ag-share'); box.appendChild(t('p', null, 'Getting the link...')); card.appendChild(box);
    window.AGENT.post({ op: 'tenant_link', lead: s.id }).then(function (r) {
      box.textContent = '';
      if (!r.ok) { box.appendChild(t('p', null, 'That didn\u2019t work. Refresh and try again.')); return; }
      var words = 'Please pick a time for the damp survey at ' + r.line1 + ': ' + r.url;
      box.appendChild(t('small', null, 'Only picks a time. They never see the report or the money.'));
      shareRow(box, words, r.url, 'Pick a time for the damp survey');
    });
  }
  /* The ways an agent passes a link on from their own phone: nothing is sent by us. */
  function shareRow(box, words, url, subject) {
    var row = h('div', 'pt-chips');
    if (navigator.share) row.appendChild(btn('pt-chip', 'Share', function () { navigator.share({ text: words }).catch(function () {}); }));
    row.appendChild(chip('WhatsApp', 'https://wa.me/?text=' + encodeURIComponent(words)));
    row.appendChild(chip('Text', 'sms:?&body=' + encodeURIComponent(words)));
    row.appendChild(chip('Email', 'mailto:?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(words)));
    row.appendChild(btn('pt-chip', url ? 'Copy link' : 'Copy', function () {
      (navigator.clipboard ? navigator.clipboard.writeText(url || words) : Promise.reject()).then(function () { P.toast(url ? 'Link copied.' : 'Copied.'); }, function () { P.toast(url || words); });
    }));
    box.appendChild(row);
  }

  /* Off until they tick it; a mobile of their own to tick it. */
  function notify(main, n) {
    P.fold(main, 'Text me updates' + (n.texts ? ' (on)' : ''), function (inner) {
      inner.appendChild(t('small', 'ag-note-h', 'When a time is booked, and when a report is ready.'));
      var row = h('label', 'ag-tick'), box = t('input'); box.type = 'checkbox'; box.checked = Boolean(n.texts);
      row.appendChild(box); row.appendChild(t('span', null, 'By text')); inner.appendChild(row);
      var f = h('label', 'pt-field'), ph = t('input'); ph.type = 'tel'; ph.inputMode = 'tel'; ph.value = n.phone || ''; ph.placeholder = 'Your mobile';
      ph.setAttribute('aria-label', 'Your mobile'); f.appendChild(ph); inner.appendChild(f);
      var save = btn('pt-btn ghost', 'Save', function () {
        save.classList.add('busy');
        window.AGENT.post({ op: 'notify', texts: box.checked, phone: ph.value }).then(function (r) {
          save.classList.remove('busy');
          if (r.ok) P.toast(r.texts ? 'Done. We\u2019ll text you.' : 'Texts off.');
          else { f.classList.add('bad'); P.toast('Type your mobile, 11 digits.'); }
        });
      });
      inner.appendChild(save);
    });
  }

  window.AGENTSHARE = { tenant: tenant, notify: notify, row: shareRow };
})();

/* Settings, ChatGPT and Claude (lib/assistant-signins.js, the owner, 31 Dec 2026): every assistant connected to the
   staff area and whose it is. "This is mine" takes the code that assistant is showing in its chat, so the right one is
   picked and its name is never taken as proof; Remove ends one at once. Scott on the owners' code, Tom on his own. */
(function (global) {
  'use strict';
  var U = global.DSUI;
  var el = function (id) { return document.getElementById(id); };
  var out = el('as-out');

  function button(words, look, act) {
    var b = U.node('button', 'btn btn--sm ' + look, words); b.type = 'button';
    b.addEventListener('click', act);
    return b;
  }

  async function send(body, done, buttons) {
    out.textContent = '';
    buttons.forEach(function (b) { b.disabled = true; });
    var r = await U.send('/api/admin/assistants', body).catch(function () { return null; });
    buttons.forEach(function (b) { b.disabled = false; });
    if (r && r.ok) { draw(r.data); out.textContent = done; return null; }
    return (r && r.data && r.data.error) || 'That did not go through. Try again.';
  }

  function row(c) {
    var li = U.node('li', 'as-row'), name = c.name || (c.readOnly ? c.app : 'No name yet');
    var head = U.node('div', 'as-head');
    head.appendChild(U.node('b', null, name));
    head.appendChild(U.node('span', 'c-tag ' + (c.readOnly ? '' : c.owner ? 'is-good' : 'is-warn'), c.readOnly ? 'Read only' : c.owner ? (c.mine ? 'Yours' : c.owner + '\u2019s') : c.waiting ? 'Showing a code' : 'No owner yet'));
    li.appendChild(head);
    var used = c.usedAt ? new Date(c.usedAt).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : null;
    li.appendChild(U.node('small', 'as-meta', c.app + ', ' + (c.shared ? 'on the Owners code' : 'on ' + c.owner + '\u2019s own code') + '. ' + (used ? 'Last used ' + used + '.' : 'Not used yet.')));
    var acts = U.node('div', 'sheet-row'), form = null;
    if (c.canApprove) {
      form = codeBox(c, name);
      acts.appendChild(button('This is mine', c.waiting ? 'btn--primary' : 'btn--ghost', function () { form.hidden = !form.hidden; if (!form.hidden) form.querySelector('input').focus(); }));
    }
    if (c.canRemove) acts.appendChild(button('Remove', 'btn--ghost', async function () {
      if (!global.confirm('Remove ' + name + '? It stops working at once, and has to be connected again to come back.')) return;
      var wrong = await send({ op: 'remove', id: c.id }, name + ' is removed.', [this]);
      if (wrong) out.textContent = wrong;
    }));
    if (acts.children.length) li.appendChild(acts);
    if (form) li.appendChild(form);
    return li;
  }

  function codeBox(c, name) {
    var f = U.node('form', 'as-code'); f.hidden = true;
    var lab = U.node('label', null, 'The code in its chat'), inp = document.createElement('input');
    inp.name = 'code'; inp.autocomplete = 'one-time-code'; inp.autocapitalize = 'characters'; inp.spellcheck = false; inp.maxLength = 9; inp.required = true;
    lab.appendChild(inp); f.appendChild(lab);
    var go = U.node('button', 'btn btn--primary btn--sm', 'Confirm'); go.type = 'submit'; f.appendChild(go);
    var say = U.node('p', 'as-error'); say.setAttribute('role', 'alert'); f.appendChild(say);
    f.addEventListener('submit', async function (ev) {
      ev.preventDefault();
      say.textContent = (await send({ op: 'mine', id: c.id, code: inp.value }, name + ' is yours.', [go])) || '';
    });
    return f;
  }

  function draw(d) {
    var ul = el('as-list'), all = d.connections || [];
    ul.textContent = '';
    all.forEach(function (c) { ul.appendChild(row(c)); });
    if (!all.length) ul.appendChild(U.node('li', null, 'None connected.'));
    ul.hidden = false;
    /* Somebody turned away lately: what asked and why, so a connection that will not go through can be put right. */
    var no = el('as-refused') || ul.parentNode.insertBefore(U.node('small', 'as-meta'), ul.nextSibling); no.id = 'as-refused'; no.hidden = !d.refused;
    if (d.refused) no.textContent = 'Last turned away: ' + d.refused.name + ', ' + new Date(d.refused.at).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ', ' + d.refused.why + (d.refused.uris.length ? ': ' + d.refused.uris.join(', ') : '') + '.';
    /* A code is waiting to be typed: open, so it is in view. */
    if (all.some(function (c) { return c.waiting; })) el('p-ai').open = true;
  }

  if (global.location.hash === '#assistants') { el('p-ai').open = true; el('p-ai').scrollIntoView(); }
  U.get('/api/admin/assistants').then(draw).catch(function () { /* Not an owner: only the address shows. */ });
})(window);

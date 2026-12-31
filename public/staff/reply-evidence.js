/* What the customer sent, beside Charvis's reply while it is read (lib/reply-evidence.js, the owner, 31 Dec 2026):
   each file, whether it was opened, what it showed, and each page quoted with whether our copy of the report says so.
   One piece for the dashboard's pop-up and What's next. */
(function (global) {
  'use strict';
  function name(f) {
    var n = global.DSUI.node;
    if (!f.path) return n('b', null, f.name);
    var a = n('a', 'rf-open', f.name); a.href = '/api/admin/attachment?path=' + encodeURIComponent(f.path); a.target = '_blank'; a.rel = 'noopener'; return a;
  }
  function row(f) {
    var n = global.DSUI.node, li = n('li'), top = n('div', 'rf-top'); top.appendChild(name(f));
    top.appendChild(n('span', 'c-tag ' + (f.opened ? 'is-good' : 'is-warn'), f.opened ? 'Opened' : 'Not opened'));
    if (!f.path) top.appendChild(n('span', 'c-tag is-warn', 'Not on their card'));
    li.appendChild(top);
    if (f.inside) li.appendChild(n('p', 'rf-small', 'Inside ' + f.inside));
    if (f.shows) li.appendChild(n('p', null, f.shows));
    (f.pages || []).forEach(function (p) { li.appendChild(n('p', 'rf-small', 'Page ' + p.page + ': \u201c' + p.quote + '\u201d ' + (p.found ? '(matches the report)' : '(not checked)'))); });
    return li;
  }
  /* Null when there is nothing to say. */
  function fill(r) {
    var n = global.DSUI.node, box = n('section', 'rf'), ul = n('ul'), files = r.files || r.onCard || [], tries = r.before || [];
    if (!files.length && !tries.length) return null;
    if (files.length) {
      var opened = files.filter(function (f) { return f.opened; }).length;
      box.appendChild(n('h3', null, r.files ? 'What they sent: ' + opened + ' of ' + files.length + ' opened' : 'On their card: nothing says these were opened'));
      files.forEach(function (f) { if (r.files) { ul.appendChild(row(f)); return; } var li = n('li'); li.appendChild(name(f)); ul.appendChild(li); });
      box.appendChild(ul);
    }
    tries.forEach(function (b, i) {
      var d = n('details'); d.appendChild(n('summary', null, 'Try ' + (i + 1) + ', marked not right'));
      d.appendChild(n('p', 'rf-small', b.wrong.join(', ') + (b.note ? ': ' + b.note : ''))); d.appendChild(n('p', 'rf-words', b.words)); box.appendChild(d);
    });
    return box;
  }
  global.DSREPLYFILES = { fill: fill };
})(window);

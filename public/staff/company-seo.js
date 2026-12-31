/* Company, SEO (the owner, 30 Dec 2026): what waits for a yes or a verdict
   first, then each website in Google: how often it is seen, the pages nearly
   on page one, the ones seen and not clicked, and the ones Google has not
   listed. Figures from lib/seo.js, read once a day; a yes is only given here. */
(function (global) {
  'use strict';
  var U = global.DSUI, node = U.node;
  var API = function () { var a = global.DSSURVEY ? global.DSSURVEY.here() : 'damp'; return '/api/admin/seo?area=' + a; };
  var n = function (x) { return Number(x || 0).toLocaleString('en-GB'); };
  var date = function (d) { return new Date(String(d).slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }); };
  var SAY = { better: ['It worked', 'is-good'], worse: ['It made it worse', 'is-warn'], 'no change': ['No clear change', ''], 'too few': ['Too few searches to tell', ''] };
  var STATE = { declined: 'Not doing', kept: 'Kept', undone: 'Taken back' };

  (global.DSCOTABS = global.DSCOTABS || {}).seo = load;

  function btn(cls, text, fn) { var b = node('button', cls, text); b.type = 'button'; b.addEventListener('click', function () { fn(b); }); return b; }
  function fold(title, sub, tag, cls) {
    var d = node('details', 'pay-surveys seo-fold'), s = node('summary', 'c-row'), l = node('span', 'c-l'), r = node('span', 'c-r');
    l.appendChild(node('b', null, title)); if (sub) l.appendChild(node('small', null, sub));
    if (tag != null) r.appendChild(node('span', 'c-tag ' + (cls || ''), String(tag)));
    r.appendChild(node('span', 'c-chev', '\u203a')); s.appendChild(l); s.appendChild(r); d.appendChild(s);
    return d;
  }
  function pageLink(origin, path) { var a = node('a', 'seo-page', path === '/' ? 'Home page' : path); a.href = origin + path; a.target = '_blank'; a.rel = 'noopener'; return a; }

  async function send(op, id, note, b) {
    b.disabled = true;
    var r; try { r = await U.send(API(), { op: op, id: id }); } catch (e) { r = { ok: false }; }
    if (r.ok) { load(); return; }
    b.disabled = false; note.textContent = (r.data && r.data.error) || 'Not saved. Try again.';
  }

  /* One change: why, the words in full a tap away, and the buttons for where it is. */
  function change(c) {
    var box = node('div', 'seo-change'), note = node('p', 'panel-note'); note.setAttribute('role', 'status');
    box.appendChild(node('b', null, c.title));
    var where = node('div', 'c-sub'); where.appendChild(document.createTextNode(c.brand + (c.newPage ? ' \u00b7 new page ' + c.path : ''))); box.appendChild(where);
    if (!c.newPage) box.appendChild(pageLink(c.url.slice(0, c.url.length - c.path.length), c.path));
    if (c.result) {
      var t = SAY[c.result.verdict] || SAY['no change'], g = node('div', 'c-summary');
      box.appendChild(node('span', 'c-tag ' + t[1], t[0]));
      [['Position', 'position'], ['Clicks', 'clicks'], ['Times seen', 'seen'], ['Enquiries', 'enquiries']].forEach(function (k) {
        var d = node('div'), was = c.result.before[k[1]], is = c.result.after[k[1]];
        d.appendChild(node('span', 'c-label', k[0])); d.appendChild(node('b', null, k[1] === 'position' && !c.result.after.seen ? 'Not seen' : n(is)));
        d.appendChild(node('small', 'c-sub', k[1] === 'position' && !c.result.before.seen ? 'not seen before' : n(was) + ' before')); g.appendChild(d);
      });
      box.appendChild(g);
    } else box.appendChild(node('p', 'seo-why', c.why));
    var w = node('details', 'seo-words'); w.appendChild(node('summary', null, 'The change in full')); w.appendChild(node('p', null, c.what)); box.appendChild(w);
    var row = node('div', 'seo-btns');
    if (c.status === 'proposed') { row.appendChild(btn('c-ok', 'Yes, do it', function (b) { send('yes', c.id, note, b); })); row.appendChild(btn('c-quiet', 'No', function (b) { send('no', c.id, note, b); })); }
    else if (c.status === 'live' && c.result) {
      var worse = c.result.verdict === 'worse', keep = btn(worse ? 'c-quiet' : 'c-ok', 'Keep it', function (b) { send('keep', c.id, note, b); }), undo = btn(worse ? 'c-ok' : 'c-quiet', 'Undo it', function (b) { send('undo', c.id, note, b); });
      row.appendChild(worse ? undo : keep); row.appendChild(worse ? keep : undo);
    } else if (c.status === 'approved') row.appendChild(btn('c-quiet', 'Changed my mind', function (b) { send('cancel', c.id, note, b); }));
    if (row.childNodes.length) box.appendChild(row);
    box.appendChild(note);
    return box;
  }

  function pages(site, list, say) {
    var d = node('div');
    list.forEach(function (p) {
      var f = node('div', 'seo-row'); f.appendChild(pageLink(site.origin, p.path)); f.appendChild(node('span', 'c-sub', say(p)));
      if (p.words) { var ul = node('ul', 'seo-list'); p.words.forEach(function (w) { ul.appendChild(node('li', null, w.q + ' \u00b7 position ' + Math.round(w.position) + ', seen ' + n(w.seen))); }); f.appendChild(ul); }
      d.appendChild(f);
    });
    return d;
  }

  function site(s) {
    var sec = node('section', 'mn-sec'); sec.appendChild(node('h2', null, s.name));
    if (s.error === 'not_shared') sec.appendChild(node('p', 'mn-say is-bad', 'Google will not let us read this site: add the search reader in Search Console.'));
    else if (s.error && s.now) sec.appendChild(node('p', 'mn-say', 'Google did not answer. These are the last figures it gave.'));
    if (!s.now) { if (!s.error) sec.appendChild(node('p', 'c-sub', 'First figures within the hour.')); return sec; }
    var g = node('div', 'c-summary');
    [['Times seen', 'seen'], ['Clicks', 'clicks'], ['Average position', 'position']].forEach(function (k) {
      var d = node('div'); d.appendChild(node('span', 'c-label', k[0])); d.appendChild(node('b', null, n(s.now[k[1]]))); d.appendChild(node('small', 'c-sub', n(s.before[k[1]]) + ' before')); g.appendChild(d);
    });
    var d1 = node('div'), done = s.pages.checked >= s.pages.all && s.pages.all; d1.appendChild(node('span', 'c-label', 'Pages listed')); d1.appendChild(node('b', null, s.pages.listed + ' of ' + (done ? s.pages.all : s.pages.checked)));
    d1.appendChild(node('small', 'c-sub', done ? 'checked weekly' : s.pages.all - s.pages.checked + ' still to check')); g.appendChild(d1);
    sec.appendChild(g);
    var rows = node('div', 'c-rows');
    var add = function (title, sub, list, say, cls) { if (!list.length) return; var f = fold(title, sub, list.length, cls); f.appendChild(pages(s, list, say)); rows.appendChild(f); };
    add('Nearly on page one', 'Best chance first', s.near, function (p) { return 'Seen ' + n(p.seen) + ', clicked ' + n(p.clicks); }, 'is-info');
    add('On page one, not clicked', 'The title or description is not winning the click', s.unclicked, function (p) { return 'Seen ' + n(p.seen) + ', clicked ' + n(p.clicks); }, 'is-warn');
    add('Not listed by Google', 'Nobody can find these', s.pages.missing, function (p) { return p.why; }, 'is-warn');
    if (rows.childNodes.length) sec.appendChild(rows);
    if (s.sitemap === 'needs_full' || s.pagesShut) sec.appendChild(node('p', 'mn-say is-bad', 'Give the search reader Full access to this site in Search Console.'));
    return sec;
  }

  async function load() {
    var box = document.getElementById('tab-seo'), d;
    try { d = await U.get(API()); } catch (e) { box.textContent = 'SEO is for the owners.'; return; }
    box.textContent = '';
    var by = function (f) { return d.changes.filter(f); };
    var sec = function (title, list) { if (!list.length) return; var s = node('section', 'mn-sec'); s.appendChild(node('h2', null, title)); list.forEach(function (c) { s.appendChild(change(c)); }); box.appendChild(s); };
    sec('Yes or no?', by(function (c) { return c.status === 'proposed'; }));
    sec('Keep or undo?', by(function (c) { return c.status === 'live' && c.result; }));
    d.sites.forEach(function (s) { box.appendChild(site(s)); });
    var going = by(function (c) { return c.status === 'approved' || c.status === 'undo' || (c.status === 'live' && !c.result); }), past = by(function (c) { return STATE[c.status]; });
    var rows = node('div', 'c-rows');
    if (going.length) {
      var f = fold('Under way', null, going.length, 'is-info');
      going.forEach(function (c) { var x = change(c); x.insertBefore(node('span', 'c-tag', c.status === 'live' ? 'Live, result on ' + date(c.measuredOn) : c.status === 'undo' ? 'To be taken back' : 'To go live'), x.children[1]); f.appendChild(x); });
      rows.appendChild(f);
    }
    if (past.length) {
      var p = fold('Done', null, past.length);
      past.forEach(function (c) { var x = change(c); x.insertBefore(node('span', 'c-tag', STATE[c.status]), x.children[1]); p.appendChild(x); });
      rows.appendChild(p);
    }
    if (rows.childNodes.length) { var c = node('section', 'mn-sec'); c.appendChild(node('h2', null, 'Changes')); c.appendChild(rows); box.appendChild(c); }
  }
})(window);

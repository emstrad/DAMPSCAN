/* Shared rendering primitives for the staff dashboard. Plain script, exposed on
   window.DSUI, so there is no bundler and no module loading to go wrong. */
(function (global) {
  'use strict';

  var nf = new Intl.NumberFormat('en-GB');

  /* Build nodes with textContent, never innerHTML with data in it. Lead notes,
     referrers and campaign names are visitor-supplied, so treating any of them
     as markup would turn this dashboard into a stored XSS sink. */
  function node(tag, className, text) {
    var n = document.createElement(tag);
    if (className) n.className = className;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  function num(v) { return nf.format(Number(v || 0)); }

  function pct(v) { return (Math.round(Number(v || 0) * 10) / 10) + '%'; }

  function when(iso) {
    if (!iso) return '';
    return new Date(iso).toLocaleString('en-GB', {
      day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London'
    });
  }

  /* A 401 means the session expired, so send the viewer back to the login page. */
  async function get(path) {
    /* The staff area is split by business, and area.js says which one is
       open. Routes that narrow by area get it added here, once, rather than in
       every page's every request. */
    var area = global.DSAREA;
    if (area && area.scoped.test(path) && !/[?&]area=/.test(path)) {
      path += (path.indexOf('?') === -1 ? '?' : '&') + 'area=' + area.area;
    }
    var res = await fetch(path, { headers: { Accept: 'application/json' } });
    if (res.status === 401) { global.location.replace('/staff'); throw new Error('unauthorised'); }
    if (!res.ok) throw new Error('Request failed (' + res.status + ')');
    return await res.json();
  }

  /**
   * Renders rows into `mount`. Each column supplies a `get(row)` returning either
   * a string or a Node, so a cell can hold a tag without any HTML string building.
   */
  function table(mount, columns, rows, options) {
    var opts = options || {};
    mount.textContent = '';
    if (!rows.length) {
      mount.appendChild(node('p', 'empty', opts.empty || 'Nothing recorded in this period.'));
      return;
    }

    var t = document.createElement('table');
    var thead = document.createElement('thead');
    var hr = document.createElement('tr');
    columns.forEach(function (col) {
      /* A column of buttons has a heading for a screen reader and none on
         screen, rather than an empty cell that reads as nothing. */
      var th = node('th', col.numeric ? 'num' : null, col.sr ? null : col.label);
      if (col.sr) th.appendChild(node('span', 'sr-only', col.label));
      hr.appendChild(th);
    });
    thead.appendChild(hr);
    t.appendChild(thead);

    var tbody = document.createElement('tbody');
    rows.forEach(function (row, index) {
      var tr = document.createElement('tr');
      columns.forEach(function (col) {
        var td = document.createElement('td');
        if (col.numeric) td.className = 'num';
        if (col.wrap) td.className = 'wrap-cell';
        var value = col.get(row);
        if (value instanceof Node) td.appendChild(value);
        else td.textContent = value === null || value === undefined ? '' : String(value);
        tr.appendChild(td);
      });
      if (opts.onRow) opts.onRow(tr, row, index);
      tbody.appendChild(tr);
    });
    t.appendChild(tbody);

    var wrap = node('div', 'tw');
    wrap.appendChild(t);
    mount.appendChild(wrap);
  }

  /* Pence in, pounds out. The server deals only in whole pence; pounds are a
     display format and never go back the other way without being converted. */
  function money(pence) {
    return (Number(pence || 0) / 100).toLocaleString('en-GB', {
      style: 'currency', currency: 'GBP'
    /* A real minus sign. Browsers may break a line after a hyphen-minus, which
       left a negative balance split across two lines in a narrow tile. */
    }).replace(/^-/, '\u2212');
  }

  /** Pounds typed by a person to whole pence. "1,234.56" and " 12 " both work. */
  function toPence(value) {
    var cleaned = String(value === null || value === undefined ? '' : value).replace(/[\s,\u00a3]/g, '');
    if (cleaned === '') return 0;
    var n = Number(cleaned);
    return Number.isFinite(n) ? Math.round(n * 100) : null;
  }

  /* Writes return their body either way: a 400 carries the field errors the
     form needs to show, so it is not an exception. */
  async function send(path, body, method) {
    /* The Texts and Payouts pages work on one survey business: their writes say which, as their reads do. */
    var area = global.DSAREA && global.DSAREA.area;
    if (global.DSSURVEY && global.DSSURVEY.own(area) && /^\/api\/admin\/(texts|payouts)\b/.test(path) && !/[?&]area=/.test(path)) path += (path.indexOf('?') === -1 ? '?' : '&') + 'area=' + area;
    var res = await fetch(path, {
      method: method || 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body || {})
    });
    if (res.status === 401) { global.location.replace('/staff'); throw new Error('unauthorised'); }
    var data = await res.json().catch(function () { return null; });
    if (!res.ok && res.status !== 400) throw new Error('Request failed (' + res.status + ')');
    if (res.ok && path.indexOf('/api/admin/texts') !== 0) flushSoon();
    return { ok: res.ok, status: res.status, data: data };
  }
  /* A change may have put a customer text in its two-minute wait (lib/texts.js):
     if this page is still open when that is up, it sends it on the spot. */
  var flushTimer = null;
  function flushSoon() {
    clearTimeout(flushTimer);
    flushTimer = setTimeout(function () { fetch('/api/admin/texts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"op":"flush"}' }).catch(function () {}); }, 125000);
  }

  function csvCell(value) {
    if (value === null || value === undefined) return '""';
    var s = String(value);
    // A leading =, +, - or @ makes a spreadsheet treat the cell as a formula, so
    // a lead could otherwise smuggle one in through the notes field.
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  /** Builds a CSV from [header, getter] pairs and triggers a download. */
  function downloadCsv(filename, columns, rows) {
    var lines = [columns.map(function (c) { return csvCell(c[0]); }).join(',')];
    rows.forEach(function (row) {
      lines.push(columns.map(function (c) { return csvCell(c[1](row)); }).join(','));
    });
    // Leading BOM so Excel opens UTF-8 correctly.
    var blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  /* Builds the business pills from what the signed in person may see. A
     business nobody granted you is removed from the page, not greyed out: the
     server filters regardless, this only stops the page offering a pill that
     would always show nothing. The "all" pill has no data-site and stays. */
  async function scopePills(selector) {
    var me;
    try { me = await get('/api/admin/me'); } catch (e) { return; }
    if (!me || !me.businesses) return;
    var allowed = {};
    me.businesses.forEach(function (b) { allowed[b.slug] = true; });
    document.querySelectorAll(selector || '[data-site]').forEach(function (pill) {
      var slug = pill.getAttribute('data-site');
      if (slug && !allowed[slug]) pill.remove();
    });
    /* One business means the pills are noise: the "all" pill alone is left,
       which is the same choice with fewer buttons. */
    if (me.businesses.length === 1) {
      document.querySelectorAll(selector || '[data-site]').forEach(function (pill) {
        if (pill.getAttribute('data-site')) pill.remove();
      });
    }
    return me;
  }

  global.DSUI = {
    node: node, num: num, pct: pct, when: when, get: get, send: send,
    scopePills: scopePills,
    money: money, toPence: toPence,
    table: table, csvCell: csvCell, downloadCsv: downloadCsv
  };
})(window);

/* Attachments open in the on-screen viewer (public/assets/viewer.js) on every
   staff page that loads this file, rather than downloading. */
(function () {
  if (window.DSVIEW || document.querySelector('script[data-viewer]')) return;
  var s = document.createElement('script'); s.src = '/assets/viewer.js?v=796dacf5'; s.defer = true; s.setAttribute('data-viewer', '1');
  document.head.appendChild(s);
})();

/* The phone's back (a swipe on an iPhone, the back button on Android) closes
   the pop-up on top instead of leaving the page (the owner's review, 18 Nov
   2026). Every modal pop-up holds one history entry while any is open; closing
   them by hand gives it back, and a pop-up opened straight after another (the
   card, then its booking form) keeps it. */
(function () {
  var D = window.HTMLDialogElement;
  if (!D || !D.prototype.showModal || !history.pushState || D.prototype.showModal.dsBack) return;
  var stack = [], pushed = false, skip = false;
  var live = function () { stack = stack.filter(function (d) { return d.open; }); return stack; };
  var hold = function () { if (!pushed) { history.pushState({ dsDialog: 1 }, ''); pushed = true; } };
  function settle() { if (pushed && !live().length) { pushed = false; skip = true; history.back(); } }
  var show = D.prototype.showModal;
  D.prototype.showModal = function () {
    var was = this.open, d = this;
    show.apply(d, arguments);
    if (was) return;
    if (stack.indexOf(d) === -1) {
      stack.push(d);
      d.addEventListener('close', function once() { d.removeEventListener('close', once); setTimeout(settle, 80); });
    }
    hold();
  };
  D.prototype.showModal.dsBack = true;
  window.addEventListener('popstate', function () {
    if (skip) { skip = false; return; }
    if (!pushed) return;
    pushed = false;
    var top = live().pop();
    if (top) { top.close(); if (live().length) hold(); }
  });
})();

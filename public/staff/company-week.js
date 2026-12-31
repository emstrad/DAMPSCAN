/* Company, Week: the Monday briefing (the owner, 16 Nov 2026). Last week
   against the week before, the week ahead day by day, who is
   still to book and Google Ads this month; each row opens where it is dealt
   with. Figures from lib/company-week.js; the Monday push opens this tab. */
(function (global) {
  'use strict';
  var U = global.DSUI, node = U.node;
  var money = function (p) { return '£' + Math.round((Number(p) || 0) / 100).toLocaleString('en-GB'); };
  var day = function (d, o) { return new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', Object.assign({ day: 'numeric', month: 'short', timeZone: 'UTC' }, o || {})); };
  var loaded = false;

  (global.DSCOTABS = global.DSCOTABS || {}).week = function () { if (!loaded) load(); };

  function row(label, sub, figure, go, cls) {
    var b = node('button', 'c-row' + (cls ? ' ' + cls : '')); b.type = 'button';
    var l = node('span', 'c-l'); l.appendChild(node('b', null, label)); if (sub) l.appendChild(node('small', null, sub));
    var r = node('span', 'c-r'); if (figure) r.appendChild(node('span', 'c-amt', figure)); r.appendChild(node('span', 'c-chev', '›'));
    b.appendChild(l); b.appendChild(r);
    b.addEventListener('click', go);
    return b;
  }
  var to = function (href) { return function () { global.location.href = href; }; };
  var tab = function (t, who) { return function () { if (global.DSCOSHOW) global.DSCOSHOW(t); if (who && global.DSCOPAY) global.DSCOPAY.open(who); }; };

  async function load() {
    var box = document.getElementById('tab-week');
    var d;
    try { d = await U.get('/api/admin/pay?view=week'); } catch (e) { box.textContent = 'The briefing is for the owners.'; return; }
    loaded = true; box.textContent = '';
    var sec = function (title) { var s = node('section', 'mn-sec'); s.appendChild(node('h2', null, title)); box.appendChild(s); return s; };

    /* Last week first, each against the week before. What needs an owner is on the dashboard, said once (the owner, 31 Dec 2026). */
    var n = function (x) { return String(x); }, fig = function (label, now, before, show) { return { label: label, figure: show(now), sub: show(before) + ' the week before', tone: now > before ? 'good' : '' }; };
    box.appendChild(node('p', 'mn-say', day(d.from) + ' to ' + day(d.to)));
    global.DSTILES.draw(box, [fig('Money in', d.last.in, d.before.in, money), fig('Surveys done', d.last.surveys, d.before.surveys, n), fig('Booked', d.last.booked, d.before.booked, n), fig('Enquiries', d.last.enquiries, d.before.enquiries, n)]);

    /* The week ahead, a day to a row: a day with nothing booked shows as free. */
    var w = sec('This week'), days = node('div', 'c-rows');
    d.ahead.days.forEach(function (x) {
      if (x.past && !x.total) return;
      var who = x.by.map(function (b) { return b.who + ' ' + b.n; }).join(', ');
      var b = row(day(x.day, { weekday: 'short' }), who || null, x.total ? x.total + ' survey' + (x.total === 1 ? '' : 's') : null, to('/staff/schedule.html?area=' + (global.DSSURVEY ? global.DSSURVEY.here() : 'damp') + '&day=' + x.day), x.past ? 'is-zero' : '');
      if (!x.total) b.querySelector('.c-r').insertBefore(node('span', 'c-tag is-good', 'Free'), b.querySelector('.c-chev'));
      days.appendChild(b);
    });
    w.appendChild(days);

    var more = sec('Work coming in'), list = node('div', 'c-rows');
    list.appendChild(row(d.toBook.n + ' customer' + (d.toBook.n === 1 ? '' : 's') + ' to book', d.toBook.held ? d.toBook.held + ' holding a time' : null, null, to('/staff/schedule.html?area=' + (global.DSSURVEY ? global.DSSURVEY.here() : 'damp'))));
    var ads = d.ads;
    list.appendChild(row('Google Ads this month', ads.spend ? money(ads.spend) + ' spent, ' + ads.booked + ' booked' + (ads.perBooked !== null ? ', ' + money(ads.perBooked) + ' each' : '') : 'Spend not logged yet', ads.money ? money(ads.money) : null, tab('growth')));
    if (d.ai && d.ai.visits) {
      var tools = d.ai.tools.map(function (t) { return t.name + ' ' + t.n; }).join(', ');
      var said = d.ai.enquiries + (d.ai.enquiries === 1 ? ' enquiry, ' : ' enquiries, ') + d.ai.booked + ' booked';
      list.appendChild(row('AI assistants last week', tools + '. ' + said, d.ai.visits + ' visit' + (d.ai.visits === 1 ? '' : 's'), tab('growth')));
    }
    more.appendChild(list);
  }
})(window);

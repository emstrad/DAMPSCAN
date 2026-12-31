/**
 * Company, the dashboard (the owner, 31 Dec 2026: "open the company page up and see everything we need, each section
 * simplified to what needs to happen"). One card per part of the business: the figure that matters, how it stands, and
 * what needs doing there, worst first, each opening the page where it is done. Nothing is worked out twice: every figure comes from the page it opens. A card whose figures could not
 * be read says so and never shows a nought in their place.
 */
import { query } from './db.js';
import { overview } from './company-overview.js';
import { nextUp } from './next-up.js';
import { reportsOwed } from './surveys.js';
import { growthPlan } from './growth-plan.js';
import { keyDates } from './accountant.js';
import { seoSites } from './seo.js';
import { replyState } from './replies.js';
import { runSheet } from './run-sheet.js';
import { listHours } from './hours-store.js';
import { loadStaff, surveyorKeys } from './staff.js';
import { DAMP_GROUP } from './survey-brands.js';
import { overnight } from './overnight.js';
import { decisions } from './decisions.js';
import { customer, page, jobPage, leadPage } from './alert-words.js';

const pounds = (p) => `${p < 0 ? '-' : ''}£${Math.round(Math.abs(p) / 100).toLocaleString('en-GB')}`;
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
const plus = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const nice = (d, o = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(d + 'T12:00:00Z').toLocaleDateString('en-GB', { ...o, timeZone: 'UTC' });
const at = (file, hash) => '/staff' + page(file, DAMP_GROUP[0], hash);

/* What Overview already works out (attention), put on the card it belongs to. */
/* One person on a card: who, what they need, their number to tap, who has them and their own card to open. */
const PEOPLE = 40;
const person = ({ name, postcode, what, phone, site, jobId, leadId, claim, flag = null }) => ({ flag, who: customer(name, postcode), what: what || null, phone: phone || null, claim: claim ? claim.by : null,
  open: jobId ? { kind: 'job', id: Number(jobId) } : leadId ? { kind: 'lead', id: Number(leadId) } : null,
  href: '/staff' + (jobId ? jobPage(site, jobId) : leadPage(site, leadId)) });

const CARD_OF = { pay: 'pay', money: 'money', bank: 'paperwork', accountant: 'paperwork', growth: 'growth', seo: 'websites' };

export async function dashboard(scope, { now = new Date() } = {}) {
  const today = now.toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
  const safe = (p) => p.catch((err) => { console.error('dashboard:', err.message); return null; });
  const [o, next, late, plan, seo, replies, runs, diary, inbox, hours, recruits, , night, unanswered, decide] = await Promise.all([
    safe(overview({ today })), safe(nextUp(scope, DAMP_GROUP, { persist: false })), safe(reportsOwed(DAMP_GROUP)), safe(growthPlan({ today })), safe(seoSites(DAMP_GROUP)), safe(replyState()), safe(runSheet(now)),
    safe(query(`select job_date::text as day, to_char(job_time, 'HH24:MI') as time, customer_name as name, customer_postcode as postcode, surveyor, site, id, customer_phone as phone, awaiting_agent, (deposit_paid_at is null and paid_at is null) as no_deposit from jobs
        where site = any($1::text[]) and status = 'booked' and date_set and postponed_at is null and job_date between $2::date and $3::date order by job_date, job_time nulls last`, [DAMP_GROUP, today, plus(today, 6)])),
    safe(query("select (select count(*)::int from inbox_waiting where done_at is null) as waiting, (select count(*)::int from checked_replies where status = 'waiting' or (status = 'going' and going_at < now() - interval '30 minutes') or (status = 'practice' and mark is null)) as mark")),
    safe(listHours(null, today, plus(today, 13))), safe(query("select count(*)::int as n from recruits where stage = 'new'")), loadStaff().catch(() => null), safe(overnight(DAMP_GROUP, now)),
    safe(query(`select w.who, w.asks, w.chased, w.ref, coalesce(j.site, l.site) as site, coalesce(j.customer_phone, l.phone, jl.phone) as phone from inbox_waiting w
        left join jobs j on w.ref = 'job:' || j.id left join leads l on w.ref = 'lead:' || l.id left join leads jl on jl.id = j.lead_id
        where w.done_at is null order by w.chased desc, coalesce(w.since, w.first_at) limit ${PEOPLE}`)), safe(decisions())]);

  const cards = [], card = (key, title, href, parts) => { const c = { key, title, href, todo: [], ...parts }; cards.push(c); return c; };
  const gone = (key, title, href) => card(key, title, href, { figure: null, sub: 'Could not be read just now' });
  const co = (tab) => at('company.html', `#${tab}`);

  /* Customers: who is waiting for us, the longest wait first. */
  const todoPage = at('todo.html');
  if (next) {
    const waiting = next.rows.filter((r) => r.lane === 'now'), oldest = waiting.filter((r) => r.since).sort((a, b) => a.since.localeCompare(b.since))[0];
    const c = card('customers', 'Customers', todoPage, { figure: waiting.length, sub: 'waiting for us', unit: 'waiting', note: `${next.counts.them} waiting on them, ${next.counts.booked} booked` });
    /* Longest wait first; anyone a colleague has goes last, with their name on. */
    c.people = [...waiting].sort((a, b) => Number(Boolean(a.claim)) - Number(Boolean(b.claim)) || String(a.since || '').localeCompare(String(b.since || ''))).slice(0, PEOPLE)
      .map((r) => person({ ...r, name: r.first, what: r.next }));
    if (waiting.length) c.todo.push({ text: `Answer ${plural(waiting.length, 'customer')}`, sub: oldest ? `${customer(oldest.first, oldest.postcode)} has waited since ${nice(oldest.since.slice(0, 10), { day: 'numeric', month: 'short' })}` : null, listed: true, rank: 1, bad: true });
  } else gone('customers', 'Customers', todoPage);

  if (inbox && replies) {
    const { waiting, mark } = inbox[0];
    const c = card('emails', 'Emails', todoPage, { figure: waiting, sub: 'waiting for a reply', unit: 'to answer', note: replies.live ? `Charvis is live, ${replies.approved} of ${replies.first} read by you` : `Charvis is practising, ${replies.marked} marked` });
    c.people = (unanswered || []).map((w) => ({ who: w.who, what: `${w.chased ? 'Chased. ' : ''}${w.asks || 'Waiting for a reply'}`, phone: w.phone || null, claim: null, open: w.ref ? { kind: w.ref.split(':')[0], id: Number(w.ref.split(':')[1]) } : null,
      href: w.ref && w.site ? '/staff' + (w.ref.startsWith('job:') ? jobPage : leadPage)(w.site, Number(w.ref.split(':')[1])) : todoPage }));
    if (mark) c.todo.push({ text: replies.live ? `Read ${plural(mark, 'reply', 'replies')} from Charvis` : `Mark ${plural(mark, 'practice reply', 'practice replies')}`, sub: replies.live ? 'Nothing goes until you say yes' : 'Charvis is waiting on these', rank: 3, open: 'replies' });
  } else gone('emails', 'Emails', todoPage);

  if (diary) {
    const days = Array.from({ length: 7 }, (_, i) => plus(today, i)), first = diary[0];
    /* Nothing is asked for while an agent is still arranging access. */
    const unpaid = diary.filter((d) => d.no_deposit && !d.awaiting_agent), soon = unpaid.find((d) => d.day <= plus(today, 1));
    const c = card('diary', 'Diary', at('schedule.html'), { figure: diary.length, sub: `${diary.length === 1 ? 'survey' : 'surveys'} in the next 7 days`, bars: days.map((d) => ({ label: nice(d, { weekday: 'narrow' }), n: diary.filter((x) => x.day === d).length, now: d === today })),
      note: first ? `Next: ${customer(first.name, first.postcode)}, ${first.day === today ? 'today' : nice(first.day)}${first.time ? ` ${first.time}` : ''}` : 'Nothing booked this week' });
    c.people = diary.slice(0, PEOPLE).map((d) => person({ ...d, jobId: d.id, flag: unpaid.includes(d) ? 'No deposit' : null, what: `${d.day === today ? 'Today' : nice(d.day)}${d.time ? ` ${d.time}` : ', no time'}${d.surveyor ? `, ${d.surveyor[0].toUpperCase()}${d.surveyor.slice(1)}` : ', nobody going yet'}` }));
    if (unpaid.length) c.todo.push({ text: `${unpaid.length} with no deposit`, sub: `${customer(unpaid[0].name, unpaid[0].postcode)} ${unpaid[0].day === today ? 'is today' : unpaid[0].day === plus(today, 1) ? 'is tomorrow' : `is ${nice(unpaid[0].day)}`}`, listed: true, rank: 2, bad: Boolean(soon) });
  } else gone('diary', 'Diary', at('schedule.html'));

  if (late) {
    /* Ready and only waiting for their money is not ours to send. */
    const owe = late.filter((r) => !r.reportReady), over = owe.filter((r) => r.reportDeadline && new Date(r.reportDeadline) < now).length;
    const c = card('reports', 'Reports', at('reports.html'), { figure: owe.length, sub: 'still to send', unit: 'to send', note: over ? `${over} past 24 hours` : 'None late' });
    c.people = owe.slice(0, PEOPLE).map((r) => { const h = r.reportDeadline ? Math.round((now - new Date(r.reportDeadline)) / 3600000) : null;
      return person({ ...r, name: r.firstName, jobId: r.id, what: `${r.surveyor ? r.surveyor[0].toUpperCase() + r.surveyor.slice(1) + ', ' : ''}${h == null ? 'no deadline yet' : h > 48 ? `${Math.floor(h / 24)} days late` : h > 0 ? `${plural(h, 'hour')} late` : h === 0 ? 'due now' : `${plural(-h, 'hour')} left`}` }); });
    if (over) c.todo.push({ text: `Send ${plural(over, 'late report')}`, sub: 'Past the 24 hours we promise', listed: true, rank: 2, bad: true });
  } else gone('reports', 'Reports', at('reports.html'));

  if (o) card('money', 'Money', co('money'), { figure: pounds(o.month.in), sub: `in for ${o.month.name}`, bars: o.months.map((m) => ({ label: nice(`${m.month}-15`, { month: 'narrow' }), name: nice(`${m.month}-15`, { month: 'long' }), n: Math.round(m.in / 100), money: true, now: m.month === today.slice(0, 7) })),
    note: o.month.lastBefore ? `${pounds(o.month.profit)} profit` : `${o.month.lastName} was ${pounds(o.month.lastIn)}` });
  else gone('money', 'Money', co('money'));
  const owed = (o ? o.attention : []).filter((a) => a.tab === 'pay' && a.figure), sum = owed.reduce((t, a) => t + (Number(String(a.figure).replace(/[^\d]/g, '')) || 0), 0);
  if (!o) gone('pay', 'Pay and tax', co('pay'));
  else card('pay', 'Pay and tax', co('pay'), { figure: `£${sum.toLocaleString('en-GB')}`, sub: 'to pay out or put aside', unit: 'to pay', note: owed.length ? owed.map((a) => a.label).join(', ') : 'Everybody is paid' });

  if (plan) {
    card('growth', 'Growth', co('growth'), { figure: String(plan.avg), sub: 'surveys a week', goal: { at: plan.avg, of: plan.target }, note: plan.gap ? `${plan.gap} a week more reaches ${plan.target}` : `${plan.target} a week reached` });
  } else gone('growth', 'Growth', co('growth'));

  /* The Monday briefing: last week's surveys beside the weeks before. */
  if (plan) {
    const full = plan.weeks.filter((w) => !w.current), last = full[full.length - 1], prev = full[full.length - 2];
    card('week', 'Last week', co('week'), { figure: last.surveys, sub: last.surveys === 1 ? 'survey' : 'surveys', unit: last.surveys === 1 ? 'survey' : 'surveys', bars: full.slice(-6).map((w) => ({ label: String(Number(w.week.slice(8))), n: w.surveys, now: w === last })), note: `${prev.surveys} the week before` });
  } else gone('week', 'Last week', co('week'));

  const read = seo && seo.filter((s) => s.now);
  if (read && read.length) {
    const t = (k) => read.reduce((n, s) => n + Number((s[k] || {}).clicks || 0), 0), was = t('before'), is = t('now');
    card('websites', 'Websites', co('seo'), { figure: is.toLocaleString('en-GB'), sub: 'clicks from Google in 4 weeks', unit: 'clicks', note: is === was ? 'The same as before' : `${is > was ? 'Up' : 'Down'} from ${was.toLocaleString('en-GB')} in 4 weeks` });
  } else gone('websites', 'Websites', co('seo'));

  if (hours && recruits) {
    const working = new Set(hours.map((h) => h.surveyor)), all = surveyorKeys().filter((k) => k !== 'scott');
    const c = card('team', 'Team', '/staff/recruits.html', { figure: working.size, sub: `${working.size === 1 ? 'surveyor' : 'surveyors'} with hours this fortnight`, unit: working.size === 1 ? 'surveyor' : 'surveyors', note: all.filter((k) => working.has(k)).map((k) => k[0].toUpperCase() + k.slice(1)).join(', ') || 'Nobody has set hours' });
    if (!working.size) c.todo.push({ text: 'Set surveyors\' hours', sub: 'Nobody can be booked this fortnight', rank: 2, bad: true });
    if (recruits[0].n) c.todo.push({ text: `Look at ${plural(recruits[0].n, 'new applicant')}`, rank: 5 });
  } else gone('team', 'Team', '/staff/recruits.html');

  const due = keyDates(today).filter((k) => k.days >= 0).sort((a, b) => a.days - b.days)[0];
  card('paperwork', 'Paperwork', co('accountant'), { figure: due ? due.days : 0, unit: due && due.days === 1 ? 'day to go' : 'days to go', sub: 'to the next date', note: due ? `Next: ${due.what.charAt(0).toLowerCase()}${due.what.slice(1)}, ${nice(due.day, { day: 'numeric', month: 'short' })}` : 'Nothing due' });

  if (runs) {
    const c = card('runs', 'Run sheet', '/staff/run-sheet.html', { figure: runs.bad ? String(runs.bad) : 'All', sub: runs.bad ? 'not running' : 'running', unit: runs.bad ? 'stopped' : 'running', note: runs.log[0] ? `Last: ${runs.log[0].said || runs.log[0].name}` : 'Everything that runs by itself' });
    if (runs.bad) c.todo.push({ text: `${plural(runs.bad, 'thing')} did not run`, sub: runs.badNames.join(', '), rank: 2, bad: true });
  } else gone('runs', 'Run sheet', '/staff/run-sheet.html');

  const collect = (o ? o.attention : []).flatMap((a) => (a.collect || []).map((s) => s.jobId));
  const phones = new Map((collect.length ? await safe(query('select id, customer_phone as phone from jobs where id = any($1::bigint[])', [collect])) || [] : []).map((r) => [Number(r.id), r.phone]));
  for (const a of o ? o.attention : []) {
    const key = a.href ? 'money' : CARD_OF[a.tab] || 'money', c = cards.find((x) => x.key === key);
    /* Everyone still to pay, by name, on the Money tile; everyone owed, one row each: a tap lands on that one. */
    if (a.collect) c.people = a.collect.slice(0, PEOPLE).map((s) => person({ ...s, what: `${pounds(s.price)} survey, ${nice(s.day)}`, phone: phones.get(s.jobId) }));
    for (const t of a.each && a.each.length ? a.each : [a]) {
      c.todo.push({ text: t.label || t.text, sub: t.sub || null, figure: t.figure || null, href: a.collect ? null : a.href || (a.tab ? co(a.tab) : null), tab: a.href ? null : a.tab, who: t.who || null, how: t.how || null, day: t.day || null, do: t.do || null, tile: t.tile || null, listed: Boolean(a.collect), bad: Boolean(a.bad), rank: a.bad ? 3 : 4 });
    }
  }
  for (const c of cards) c.todo = c.todo.map((t) => ({ ...t, href: t.href || c.href })).sort((x, y) => x.rank - y.rank);
  return { today, at: now.toISOString(), cards, decide, replies: inbox && replies ? { n: inbox[0].mark, live: replies.live } : null, night: night ? night.lines.filter((l) => l.n > 0).map((l) => ({ key: l.key, n: l.pence != null ? pounds(l.pence) : l.n, said: l.said })) : null, checks: night ? night.checks.map((c) => ({ name: c.name, said: c.said, state: c.state })) : [], year: o && { month: o.month, ahead: o.ahead, projection: o.projection, months: o.months, start: o.start } };
}

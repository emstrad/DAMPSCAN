/**
 * The Run sheet (the owner, 31 Dec 2026): every schedule there is (content/run-sheet.js), whether it has run today,
 * what it did, and what is late, from the marks each run leaves (cron_beats, check_runs, run_log, the board). Nothing
 * is assumed: a run with no mark reads "not seen yet", and what we cannot see is never called fine.
 */
import { query, queryOne } from './db.js';
import { RUNS, BY } from '../content/run-sheet.js';
import { SURVEY_BUSINESSES, SURVEY_BRANDS, SURVEY_SITES } from './survey-brands.js';
import { replyState } from './replies.js';
import { controls } from './outreach.js';

const LONDON = { timeZone: 'Europe/London' };
const dayOf = (at) => new Date(at).toLocaleDateString('en-CA', LONDON);
const timeOf = (at) => new Date(at).toLocaleTimeString('en-GB', { ...LONDON, hour: '2-digit', minute: '2-digit' });
const mins = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const nice = (t) => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''}${h < 12 ? 'am' : 'pm'}`; };
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const nth = (n) => `${n}${[11, 12, 13].includes(n % 100) ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
const when = (at, now) => (dayOf(at) === dayOf(now) ? `today ${nice(timeOf(at))}` : dayOf(at) === dayOf(new Date(now).getTime() - 86400000) ? `yesterday ${nice(timeOf(at))}`
  : `${new Date(at).toLocaleDateString('en-GB', { ...LONDON, weekday: 'short', day: 'numeric', month: 'short' })}, ${nice(timeOf(at))}`);

/** In plain words when it runs: "Every day at 5:48am and 2:48pm". */
export const cadence = (r) => r.every || `${r.weekday != null ? `${DAYS[r.weekday]}s` : r.monthDay ? `The ${nth(r.monthDay)} of each month` : 'Every day'} at ${r.at.map(nice).join(' and ')}`;

/**
 * One time of one run: { state, said }. state: done, due (still to come), late, problem, quiet (an assistant's own, not
 * seen), off. marks: that run's [{ at, ok, said }], newest first. since: when the log began, as nothing before it was
 * ever written down. Pure.
 */
export function slotState(r, at, marks, now, since = null) {
  const today = dayOf(now), clock = mins(timeOf(now)), from = mins(at) - 20, next = r.at.map(mins).filter((m) => m > mins(at)).sort((a, b) => a - b)[0];
  const mine = marks.find((m) => dayOf(m.at) === today && mins(timeOf(m.at)) >= from && (next === undefined || mins(timeOf(m.at)) < next - 20));
  if (mine) return { state: mine.ok === false ? 'problem' : 'done', said: mine.said || null, at: mine.at };
  if (clock < mins(at) + (r.grace || 30)) return { state: 'due', said: null };
  if (since && dayOf(since) === today && mins(at) < mins(timeOf(since))) return { state: 'quiet', said: 'Before the log began' };
  return r.soft ? { state: 'quiet', said: 'Not in yet today' } : { state: 'late', said: marks[0] ? `Last ran ${when(marks[0].at, now)}` : 'Not seen yet' };
}

/** One that keeps going: on, late, problem or quiet. Pure. */
export function loopState(r, marks, now) {
  const last = marks[0];
  if (!last) return { state: r.soft ? 'quiet' : 'late', said: 'Not seen yet' };
  const age = (new Date(now) - new Date(last.at)) / 60000, clock = mins(timeOf(now)), resting = r.rests && (clock >= mins(r.rests[0]) || clock < mins(r.rests[1]));
  if (last.ok === false) return { state: 'problem', said: last.said, at: last.at };
  if (!r.soft && !resting && age > r.late) return { state: 'late', said: `Last ran ${when(last.at, now)}`, at: last.at };
  if (r.seen && age > r.seen) return { state: 'quiet', said: `Last seen ${when(last.at, now)}`, at: last.at };
  return { state: 'on', said: resting ? `Resting until ${nice('08:15')}` : `Last ${r.soft ? 'seen' : 'ran'} ${when(last.at, now)}`, did: last.said || null, at: last.at };
}

const main = Object.keys(SURVEY_BUSINESSES).find((k) => SURVEY_BUSINESSES[k].main);

/* Every mark each run has left, newest first, by run. */
async function marksOf() {
  const [[began], log, beats, checks, board, agents, seo, woken, ai, ideas] = await Promise.all([
    query('select min(at) as at from run_log'), query("select run, at, ok, said from run_log where at > now() - interval '35 days' order by at desc limit 1000"),
    query('select name, at from cron_beats'), query("select at, ok, said from check_runs where name = 'inbox_sweep'"),
    query("select created_at as at, from_name, topic from team_board where topic ~* '^(claude daily review|daily outcome)' and created_at > now() - interval '35 days' order by created_at desc"),
    query("select lower(c.agent_name) as who, max(s.seen_at) as at from mcp_signins c join brain_seen s on s.reader = 'c:' || c.id where c.agent_name is not null group by 1"),
    query('select max(at) as at, count(*) filter (where error is not null)::int as bad, count(*)::int as n from seo_sites'),
    query("select max(woken_at) as at from team_board where wake_state = 'woken'"),
    query("select created_at as at from todos where text ~* '^ai visibility check' order by created_at desc limit 3"),
    query("select created_at as at, by_name from seo_changes where created_at > now() - interval '35 days' order by created_at desc")]);
  const beat = (n) => beats.filter((b) => b.name === n).map((b) => ({ at: b.at }));
  const post = (who) => board.filter((b) => /^daily outcome/i.test(b.topic) && new RegExp(who, 'i').test(b.from_name || '')).map((b) => ({ at: b.at, said: 'Posted to the board' }));
  const seen = (who) => agents.filter((a) => a.who.startsWith(who)).map((a) => ({ at: a.at }));
  const found = { hourly: beat('hourly'), morning: beat('morning'), evening: beat('evening'), texts: beat('texts'), round_up: beat(`round_up_${main}`), inbox_sweep: checks,
    daily_review: board.filter((b) => /^claude daily review/i.test(b.topic)).map((b) => ({ at: b.at, said: 'Posted to the board' })), charvis_outcome: post('charvis'), jarvis_outcome: post('jarvis'), charvis_board: seen('charvis'), jarvis_board: seen('jarvis'),
    seo: seo[0].at ? [{ at: seo[0].at, ok: seo[0].bad < seo[0].n, said: seo[0].bad ? `Google did not answer for ${seo[0].bad} of ${seo[0].n} websites` : `Read ${seo[0].n} websites` }] : [], wake: woken[0].at ? [{ at: woken[0].at }] : [], ai_check: ai, charvis_seo: ideas.filter((i) => /charvis/i.test(i.by_name || '')).map((i) => ({ at: i.at, said: 'Proposed a change' })) };
  return (key) => {
    const own = log.filter((l) => l.run === key), rest = (found[key] || []).filter((m) => m.at && !own.some((l) => Math.abs(new Date(l.at) - new Date(m.at)) < 120000));
    return { since: began.at, marks: [...own, ...rest].sort((a, b) => new Date(b.at) - new Date(a.at)), log };
  };
}

/* What is allowed to act by itself, and what is not yet. */
async function switches() {
  /* Outreach counts as on only once emails are really going: the limits alone never started it. */
  const [r, c, sent] = await Promise.all([replyState(), controls(), queryOne("select 1 as x from outreach_events where direction = 'sent' and at > now() - interval '14 days' limit 1").catch(() => null)]);
  const pays = SURVEY_SITES.find((s) => (SURVEY_BUSINESSES[SURVEY_BRANDS[s].business] || {}).payouts);
  return [
    { name: 'Customer texts', on: process.env.SMS_AUTO === 'on', said: process.env.SMS_AUTO === 'on' ? 'On' : 'Off' },
    { name: 'Charvis replying to customer emails', on: r.live, said: r.alone ? 'On: fully checked replies send themselves' : r.live ? `Live: you read each one first (${r.approved} of ${r.first} so far)` : 'Practice only, nothing is sent', href: '/staff/todo.html?area=damp#replies' },
    { name: 'Emails to estate agents', on: !c.paused && Boolean(sent), said: c.paused ? 'Paused' : sent ? `On, up to ${c.caps.agents} a day` : 'Stopped until Scott or Tom says go', href: '/staff/settings.html' },
    { name: 'Asking customers for a review', on: Boolean(c.reviewAsks), said: c.reviewAsks ? 'On' : 'Off here: Tom\'s own assistant asks', href: '/staff/settings.html' },
    ...(pays ? [{ name: `${SURVEY_BRANDS[pays].short} paying its surveyors`, on: process.env.BH_PAYOUTS === 'on', said: process.env.BH_PAYOUTS === 'on' ? 'On' : 'Off until its own bank and Stripe are ready' }] : [])
  ];
}

/** The whole sheet: { today, now, bad, day: [...], always: [...], later: [...], switches, log }. */
export async function runSheet(now = new Date()) {
  const [of, sw] = await Promise.all([marksOf(), switches()]), today = dayOf(now), weekday = new Date(`${today}T12:00:00Z`).getUTCDay(), date = Number(today.slice(8));
  const base = (r) => ({ key: r.key, name: r.name, by: BY[r.by], cadence: cadence(r), does: r.does });
  const day = [], always = [], later = [];
  for (const r of RUNS) {
    const { marks, since } = of(r.key), last = marks[0] ? { at: marks[0].at, when: when(marks[0].at, now), said: marks[0].said || null } : null;
    if (r.on === 'texts' && process.env.SMS_AUTO !== 'on') { day.push({ ...base(r), time: r.at[0], clock: nice(r.at[0]), state: 'off', said: 'Customer texts are off', last }); continue; }
    if (r.every) { always.push({ ...base(r), ...loopState(r, marks, now), last }); continue; }
    const isToday = (r.weekday == null || r.weekday === weekday) && (!r.monthDay || r.monthDay === date);
    if (isToday) for (const at of r.at) day.push({ ...base(r), time: at, clock: nice(at), ...slotState(r, at, marks, now, since), last });
    if (r.weekday != null || r.monthDay) later.push({ ...base(r), state: last ? 'done' : 'quiet', said: last ? `Last ran ${last.when}` : 'Not run yet', last });
  }
  day.sort((a, b) => a.time.localeCompare(b.time));
  const names = Object.fromEntries(RUNS.map((r) => [r.key, r.name])), log = of('hourly').log.slice(0, 40).filter((l) => names[l.run]);
  const bad = [...day, ...always].filter((r) => ['late', 'problem'].includes(r.state));
  return { today, clock: nice(timeOf(now)), bad: bad.length, badNames: bad.map((b) => b.name), day, always, later, switches: sw, log: log.map((l) => ({ name: names[l.run], when: when(l.at, now), ok: l.ok, said: l.said })) };
}

/** The Dots' rules, for the page: the brain document in headings and lines. */
export async function dotRules() {
  return queryOne("select title, version, updated_at, body from brain_docs where slug = 'run-sheet'");
}

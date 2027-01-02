/**
 * What's next (the owner, 19 Nov 2026: "a clear set of steps for each person";
 * the To-do page becomes "what's going on"): every open ATi and DampScan
 * customer as one row, with whose move it is, the one next step, why and since
 * when, what they owe, whether they are on the old money, the last contact and
 * the to-dos set about them. Worked out from the facts (lib/journey.js stages,
 * the follow-up dates, their page, the texts) so it always matches the cards,
 * then kept in customer_state for ChatGPT and Claude to read the same picture.
 *
 * Lanes: now (needs you now), us (your move), them (waiting on them), agent
 * (waiting on the estate agent), booked (nothing owed, the visit ahead) and
 * cold (gone cold, folded), and missing (settled at what came in, the rest
 * never paid: Missing payments, folded under Your move). Verge and CoolRight keep their own to-do items,
 * which join as rows in Your move (lib/work.js).
 */
import { draftsQueued, draftView } from './reply-drafts.js';
import { query } from './db.js';
import { jobStage, leadStage, settledTodos } from './journey.js';
import { moneyCols, owedPence } from './money-sql.js';
import { askOf } from './page-asks.js';
import { listTodos } from './todos.js';
import { londonToday } from './pipeline.js';
import { persistState } from './next-up-store.js';
import { depositState } from './postponed.js';
import { SURVEY_SITES, SURVEY_BUSINESSES, sitesOf } from './survey-brands.js';
import { liveClaims, claimView } from './claims.js';
import { owedReply, metSince, replyWords, waitedWords, pastLines, howOf } from './owed-reply.js';
import { nextWay, wayWords, wayNext } from './contact-plan.js';
import { oneLineEach } from './next-up-lines.js';

const DAMP = SURVEY_SITES;
const HOUR = 3600000;
/* The deposit and balance reminders go by text themselves (lib/text-nudges.js): ours to chase only once that has had its two days. */
const textsDoIt = (j) => process.env.SMS_AUTO === 'on' && !j.texts_off && /^(?:\+?44|0)7/.test(String(j.phone || j.customer_phone || '').replace(/\s/g, ''));
const pounds = (p) => `£${(Number(p) / 100).toFixed(Number(p) % 100 ? 2 : 0)}`;
const first = (n) => String(n || '').trim().split(/\s+/)[0] || null;
const iso = (v) => (v == null ? null : v instanceof Date ? v.toISOString() : String(v));
const day = (v) => (v == null ? null : iso(v).slice(0, 10));
const niceDay = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/* The newest history line that was real contact (a call, email or text), and who it was with. */
function lastContact(logs, sms, mail) {
  const all = logs.flat().filter((e) => e && ['call', 'email', 'text', 'whatsapp'].includes(e.how)).map((e) => ({ how: howOf(e), at: e.at, by: e.by || null, dir: e.dir || null, note: String(e.note || e.subject || '').slice(0, 120) }));
  /* An email the brain read whole counts, ours or theirs, though nobody logged it by hand. */
  if (mail) all.push({ how: 'email', at: iso(mail.at), by: null, dir: mail.dir, note: String(mail.subject || '').slice(0, 120) });
  if (sms) all.push({ how: 'text', at: iso(sms.sent_at), by: sms.created_by || 'Automatic', dir: 'out', note: String(sms.body || '').slice(0, 120) });
  return all.filter((e) => e.at).sort((a, b) => String(b.at).localeCompare(String(a.at)))[0] || null;
}

/* A plain follow-up, due or to come, whose way is the contact plan's (lib/contact-plan.js); one set with its own words keeps them. */
const followOf = (x, due) => (x.next_contact_on && /^(?:Follow up)?$/.test(x.next_contact_why || '') ? { due: Boolean(due), on: day(x.next_contact_on) } : null);
function planStep(r, events, source) {
  const f = r.follow; delete r.follow;
  if (!f) return;
  const way = nextWay(events, { source, phone: r.phone, email: r.email });
  r.way = way.way;
  if (f.due) r.next = wayWords(way);
  else r.why = r.why.replace(/Next contact (?=\w)/, `${wayNext(way)} `);
}

/** One job card to its row. */
export function jobRow(j, today = londonToday(), now = Date.now()) {
  const stage = jobStage(j, today);
  const d = day(j.job_date);
  const ask = askOf({ ...j, day: d });
  /* Cancelled, but they asked on their page to book again or wrote to us: still ours to answer. */
  if (stage === 'Paid' || (stage === 'Cancelled' && !ask)) return null;
  const owed = owedPence(j), old = Boolean(j.texts_off);
  /* Settled at what came in, the rest never paid (jobs.settled_pence): kept in Missing payments, never a step. */
  if (stage === 'Closed' && j.settled_pence != null && !owed) return null;
  const row = { key: `job-${j.id}`, kind: 'job', jobId: Number(j.id), leadId: j.lead_id ? Number(j.lead_id) : null, site: j.site, name: j.customer_name, first: first(j.customer_name),
    postcode: j.customer_postcode, phone: j.phone || null, email: j.customer_email || null, stage, owedPence: owed, oldMoney: old, date: d, time: j.job_time ? String(j.job_time).slice(0, 5) : null };
  const reported = j.report_ready_at || j.survey_sent_at;
  const set = (lane, next, why, since, action) => Object.assign(row, { lane, next, why, since: iso(since), action });
  if (stage === 'Closed' && j.settled_pence != null) return set('missing', `Still owes ${pounds(owed)}`, `Settled at ${pounds(j.settled_pence)}: the rest never paid`, j.paid_at, 'open');
  if (ask && ask.what === 'rebook') return set('now', `Book them again for ${niceDay(ask.date)} at ${String(ask.time).slice(0, 5)}`, 'Cancelled, then asked on their page', ask.at, 'open');
  if (ask && ask.what === 'move') return set('now', `Move them to ${niceDay(ask.date)} at ${String(ask.time).slice(0, 5)}`, 'They asked on their page', ask.at, 'open');
  if (ask) return set('now', 'Reply to their message', `"${ask.text}"`, ask.at, 'open');
  if (j.agent_ask) return set('now', 'The agent asked for another time', `"${String(j.agent_ask.note || '').slice(0, 100)}"`, j.agent_ask.at, 'open');
  if (stage === 'Waiting on agent') return set('agent', 'Waiting on the agent to confirm access', 'Booked with the agent letting us in', j.booked_at || j.created_at, 'open');
  if (stage === 'Pencilled') return set(j.pencil_set_at && now - Date.parse(j.pencil_set_at) > 48 * HOUR ? 'us' : 'them', 'Confirm the held time', `Held ${niceDay(day(j.pencil_date))} at ${String(j.pencil_time || '').slice(0, 5)}`, j.pencil_set_at, 'open');
  /* Postponed: quiet until its own check-in date, then ours to ring once; no date, wait for them
     (the owners, 14 and 18 Dec 2026). Nothing is owed while it is off the diary. */
  if (stage === 'Postponed') {
    const dep = depositState(j), on = j.postpone_check_on ? day(j.postpone_check_on) : null, due = Boolean(on && on <= today);
    Object.assign(row, { postponed: true, deposit: dep.state, owedPence: 0 });
    return set(due ? 'us' : 'them', `${due ? 'Check in: postponed' : 'Postponed'}, ${dep.words}`, on ? `Check in ${niceDay(on)}` : 'Waiting for them to get in touch', j.postponed_at, 'book');
  }
  if (['Waiting for time', 'Contacted', 'Gone cold'].includes(stage)) {
    const due = j.next_contact_on && day(j.next_contact_on) <= today;
    if (stage === 'Gone cold') return set('cold', 'Try them again', 'Went quiet', j.updated_at, 'open');
    row.follow = followOf(j, due);
    return set(due || !j.next_contact_on ? 'us' : 'them', due ? `Get back to them: ${j.next_contact_why || 'follow up'}` : 'Agree a time and book them in', j.next_contact_on ? `Next contact ${niceDay(day(j.next_contact_on))}` : 'No time agreed yet', j.updated_at, 'book');
  }
  if (stage === 'Booked') {
    if (j.deposit_paid_at || j.paid_at) return set('booked', `Survey ${niceDay(d)}${row.time ? ' at ' + row.time : ''}`, j.paid_at ? 'Paid in full' : 'Deposit in', j.booked_at || j.created_at, 'open');
    const late = (j.booked_at && now - Date.parse(j.booked_at) > (textsDoIt(j) ? 96 : 48) * HOUR) || (d && d <= day(new Date(now + 2 * 86400000)));
    return set(late ? 'us' : 'them', late ? 'Chase the deposit' : 'Deposit due', `Survey ${niceDay(d)}, nothing paid yet`, j.booked_at || j.created_at, late ? 'deposit' : 'open');
  }
  if (stage === 'Surveyed') return set('us', 'Write and send the report', `Surveyed ${niceDay(d)}${owed ? `, ${pounds(owed)} still owed` : ''}`, d ? `${d}T17:00:00Z` : j.updated_at, 'report');
  if (stage === 'Report to send') return set('us', 'Send the report', 'Paid in full, report owed', j.paid_at, 'report');
  /* Report sent or ready, balance owed: theirs to pay, ours to chase after three days. */
  const waited = reported && now - Date.parse(reported) > (textsDoIt(j) ? 5 : 3) * 24 * HOUR;
  return set(waited ? 'us' : 'them', waited ? `Chase the ${pounds(owed)} balance` : `${pounds(owed)} balance due`, old ? 'Report ready, old money (Revolut)' : 'Report ready, unlocks once paid', reported, 'balance');
}

/** One open enquiry (no survey yet) to its row. */
export function leadRow(l, today = londonToday()) {
  const stage = leadStage(l);
  if (stage === 'Closed') return null;
  const row = { key: `lead-${l.id}`, kind: 'lead', jobId: null, leadId: Number(l.id), site: l.site, name: l.first_name, first: first(l.first_name), postcode: l.postcode,
    phone: l.phone || null, email: l.email || null, stage, owedPence: 0, oldMoney: false, partial: l.stage === 'partial' || Boolean(l.from_partial) };
  const set = (lane, next, why, since, action) => Object.assign(row, { lane, next, why, since: iso(since), action });
  if (stage === 'New') return set(Date.now() - Date.parse(l.created_at) > 2 * HOUR ? 'now' : 'us', row.partial ? 'Call them: didn\'t finish the form' : l.source_path === 'email' ? 'Reply to their email' : 'Call them back', (l.issues || []).length ? l.issues.join(', ') : 'New enquiry', l.created_at, 'call');
  if (stage === 'Gone cold') return set('cold', 'Try them again', 'Went quiet', l.updated_at, 'open');
  if (stage === 'Pencilled') return set('them', 'Confirm the held time', `Held ${niceDay(day(l.pencil_date))}`, l.pencil_set_at || l.updated_at, 'open');
  if (l.estate_agent_id && stage === 'Waiting for time') return set('agent', 'Waiting on the agent for a time', 'The agent is arranging access', l.updated_at, 'open');
  const due = l.next_contact_on && day(l.next_contact_on) <= today;
  row.follow = followOf(l, due);
  const seen = l.book_opened_at ? `Opened their booking page ${niceDay(day(l.book_opened_at))}, no time picked. ` : '';
  return set(due ? 'us' : 'them', due ? `Get back to them: ${l.next_contact_why || 'follow up'}` : 'Waiting to hear back', seen + (l.next_contact_on ? `Next contact ${niceDay(day(l.next_contact_on))}` : 'No follow-up set'), l.updated_at, 'open');
}

/* The newest thing decides (the owner, 31 Dec 2026): somebody waiting for our answer is ours to answer now, whatever step
   was there before; somebody we have been in touch with is no longer "didn't finish the form"; danger comes before all. */
function newest(r, owed, danger) {
  if (r.lane === 'missing') return;
  const heard = r.lastContact && r.lastContact.by !== 'Automatic';
  if (danger && !(r.lastContact && r.lastContact.dir !== 'in' && heard && Date.parse(r.lastContact.at) > Date.parse(danger.created_at))) {
    Object.assign(r, { lane: 'now', rank: 0, next: `Call now: ${String(danger.what).slice(0, 80)}`, why: 'It cannot wait', since: iso(danger.created_at), action: 'call' });
    return;
  }
  /* An old thread on a survey done weeks ago, or an enquiry gone cold by hand, is not raked up. */
  if (!owed || r.lane === 'cold' || Date.now() - Date.parse(owed.last) > (r.kind === 'job' ? 30 : 60) * 24 * HOUR) return;
  /* Something they asked on their page is an answer of its own, said already. */
  if (r.lane === 'now' && r.kind === 'job') return;
  Object.assign(r, { lane: 'now', rank: owed.times > 1 ? 1 : 2, then: r.kind === 'job' ? r.next : null, next: replyWords(owed), why: [waitedWords(owed), owed.subject].filter(Boolean).join(' · '), since: owed.since, owed, action: 'reply' });
}

/** Every open customer for these sites, with their to-dos and last contact, kept in customer_state. */
export async function nextUp(scope, sites, { persist = true } = {}) {
  const damp = sites.filter((s) => DAMP.includes(s));
  const today = londonToday();
  const [jobs, leads, todos, asks] = await Promise.all([
    damp.length ? query(`select j.*, j.job_date::text as job_date, j.postpone_check_on::text as postpone_check_on, coalesce(j.customer_phone, l.phone) as phone, l.sched_log as lead_log, l.source_path as lead_source, ${moneyCols('j')}
        from jobs j left join leads l on l.id = j.lead_id
       where j.site = any($1::text[]) and (j.status not in ('cancelled', 'declined', 'refunded')
         or (j.updated_at > now() - interval '60 days' and (j.move_request ->> 'rebook' = 'true' or j.sched_log::text like '%They wrote on their page%')))
         and not (j.paid_at is not null and j.settled_pence is null and (j.survey_sent_at is not null or j.report_ready_at is not null))`, [damp]) : [],
    /* The Scheduling board's own enquiries (lib/scheduling.js), so every row opens its card there:
       a half-finished form joins once it becomes a card, a new one ages off after 60 days. */
    damp.length ? query(`select l.* from leads l where l.site = any($1::text[]) and l.stage = 'complete' and l.closed_at is null
         and not exists (select 1 from jobs j where j.lead_id = l.id)
         and (l.sched_stage in ('contacted', 'waiting', 'cold') or l.pencil_date is not null
           or greatest(l.created_at, coalesce(l.updated_at, l.created_at)) >= now() - interval '60 days')`, [damp]) : [],
    listTodos(scope, 'open', { limit: 300 }),
    damp.length ? query(`select id, job_id, say from brain_asks where status = 'open' and site = any($1::text[])`, [damp]).catch(() => []) : []
  ]);
  const ids = jobs.map((j) => Number(j.id)), leadIds = leads.map((l) => Number(l.id));
  const sms = await query(`select job_id, lead_id, sent_at, body, created_by, kind, payload from (select o.*, row_number() over (partition by coalesce(job_id, -lead_id) order by sent_at desc) as n from sms_outbox o
      where (job_id = any($1::bigint[]) or lead_id = any($2::bigint[])) and status = 'sent') x where n <= 3 or kind = 'reply' order by sent_at desc`, [ids, leadIds]);
  const mails = await query(`select job_id, lead_id, at, dir, subject, left(body, 200) as body from mail_items
      where site = any($1::text[]) and (job_id = any($2::bigint[]) or lead_id = any($3::bigint[])) and at > now() - interval '120 days' order by at desc`, [damp, ids, leadIds]).catch(() => []);
  const urgent = new Map((await query(`select distinct on (coalesce(lead_id, -job_id)) lead_id, job_id, what, created_at from customer_facts
      where part = 'finding' and key = 'urgent' and status <> 'clear' and gone_at is null and (job_id = any($1::bigint[]) or lead_id = any($2::bigint[])) order by coalesce(lead_id, -job_id), id desc`,
  [ids, [...leadIds, ...jobs.map((j) => Number(j.lead_id)).filter(Boolean)]]).catch(() => [])).map((u) => [u.lead_id ? `l${u.lead_id}` : `j${u.job_id}`, u]));
  const of = (list, r) => list.filter((x) => (r.jobId && Number(x.job_id) === r.jobId) || (r.leadId && Number(x.lead_id) === r.leadId));
  const rows = [];
  const add = (r, logs, since = 0, source = null) => {
    if (!r) return;
    const texts = of(sms, r), read = of(mails, r).map((m) => ({ how: 'email', at: iso(m.at), dir: m.dir, subject: m.subject, body: m.body, by: null }));
    const events = [...logs.flat().filter(Boolean), ...read, ...texts.filter((t) => t.kind === 'reply' && !(t.payload && t.payload.link && !t.payload.book)).map((t) => ({ how: 'text', at: iso(t.sent_at), dir: 'out', by: t.created_by, typed: !(t.payload && t.payload.link) }))];
    r.lastContact = lastContact(logs, texts[0], read[0]);
    r.before = pastLines(events, texts);
    planStep(r, events, source);
    newest(r, owedReply(events, since), urgent.get(r.leadId ? `l${r.leadId}` : `j${r.jobId}`));
    rows.push(r);
  };
  for (const j of jobs) add(jobRow(j, today), [j.sched_log || [], j.lead_log || []], metSince(j), j.lead_source);
  for (const l of leads) add(leadRow(l, today), [l.sched_log || []], 0, l.source_path);
  const byJob = new Map(rows.filter((r) => r.jobId).map((r) => [r.jobId, r]));
  const byLead = new Map(rows.filter((r) => r.leadId).map((r) => [r.leadId, r]));
  /* What the brain read in an email but will not do without a yes (lib/mail-brain.js). */
  for (const a of asks) {
    const r = byJob.get(Number(a.job_id));
    if (r) Object.assign(r, { lane: 'now', ask: { id: Number(a.id), say: a.say }, next: 'Confirm: looks paid in full', why: a.say });
  }
  /* A reply the assistant drafted after the inbox sweep waits for a person to read it (lib/reply-drafts.js). */
  for (const d of damp.length ? await draftsQueued(damp).catch(() => []) : []) {
    const r = (d.job_id && byJob.get(Number(d.job_id))) || (d.lead_id && byLead.get(Number(d.lead_id)));
    if (r) Object.assign(r, { lane: 'now', next: 'Read the reply drafted', why: d.subject || 'Reply drafted', draft: draftView(d) });
  }
  /* A checked reply waiting for an owner's yes (lib/replies.js): read it and it goes. */
  for (const c of damp.length ? await query("select id, job_id, lead_id from checked_replies where live and status = 'waiting' and site = any($1::text[])", [damp]).catch(() => []) : []) {
    const r = (c.job_id && byJob.get(Number(c.job_id))) || (c.lead_id && byLead.get(Number(c.lead_id)));
    if (r) Object.assign(r, { lane: 'now', rank: 1, next: 'Reply is ready: read and send', reply: Number(c.id) });
  }
  const loose = [];
  for (const t of todos) {
    if (t.site && !sites.includes(t.site)) continue;
    const owner = (t.jobId && byJob.get(Number(t.jobId))) || (t.leadId && byLead.get(Number(t.leadId)));
    const todo = { id: t.id, text: t.text, dueOn: t.dueOn, overdue: t.overdue, forName: t.forName, createdAt: t.createdAt, setBy: t.setBy };
    if (owner) (owner.todos = owner.todos || []).push(todo);
    else loose.push({ ...todo, claim: t.claim, site: t.site || null, jobId: t.jobId || null, leadId: t.leadId || null, customer: t.customer || t.lead || null });
  }
  const live = await liveClaims();
  /* A to-do the facts have overtaken (a deposit to chase that is in) says so and pulls nobody forward; the card asks to clear it. */
  for (const r of rows.filter((x) => x.jobId && (x.todos || []).length)) { const done = new Set((await settledTodos(r.jobId)).map((t) => t.id)); r.todos.forEach((t) => { if (done.has(Number(t.id))) t.looksDone = true; }); }
  /* A to-do that is overdue pulls its customer into Your move, whatever else is waiting. */
  for (const r of rows) {
    r.todos = r.todos || [];
    r.claim = claimView(live.of(r), scope);
    if (['them', 'booked', 'agent'].includes(r.lane) && r.todos.some((t) => t.overdue && !t.looksDone)) { r.lane = 'us'; r.why = `To-do overdue: ${r.todos.find((t) => t.overdue && !t.looksDone).text.slice(0, 80)}`; }
  }
  const order = { now: 0, us: 1, them: 2, agent: 3, booked: 4, cold: 5, missing: 6 };
  rows.sort((a, b) => order[a.lane] - order[b.lane] || (a.rank ?? 3) - (b.rank ?? 3) || String(a.lane === 'booked' ? a.date || '' : a.since || '').localeCompare(String(b.lane === 'booked' ? b.date || '' : b.since || '')));
  if (persist) await persistState(rows, damp).catch((err) => console.warn('customer_state not kept:', err.message));
  const shown = oneLineEach(rows);
  const count = (lane) => shown.filter((r) => (lane === 'us' ? ['now', 'us'].includes(r.lane) : r.lane === lane)).length;
  return { today, rows: shown, loose, counts: { us: count('us'), now: count('now'), them: count('them'), agent: count('agent'), booked: count('booked'), cold: count('cold'), missing: count('missing') } };
}


/* The owners' view, for the hourly run: no one person's to-dos, every survey business's customers. */
const OWNERS = { personId: null, name: 'Hourly run', isAdmin: true, businesses: SURVEY_SITES, levels: {} };

/** Keeps customer_state fresh for every survey business, one at a time as the page reads it (hourly). */
export async function keepStates() {
  const kept = {};
  for (const b of Object.keys(SURVEY_BUSINESSES)) kept[b] = (await nextUp(OWNERS, sitesOf(b))).rows.length;
  return kept;
}

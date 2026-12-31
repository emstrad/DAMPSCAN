/**
 * Scheduling: everything before a damp survey is booked, in one board.
 *
 *   New enquiry       a website enquiry nobody has acted on
 *   Contacted         called, emailed or texted; the log says how and what
 *   Waiting for time  they want it, the time is not fixed yet
 *   Booked            fixed: it is a job with a date and time, and from there
 *                     it is on Today, the week and the Surveys board
 *
 * Any stage can be skipped. A job made without a date (by phone or the
 * assistant) starts in Waiting for time. Suggested times come from the
 * surveyors' own hours (lib/availability.js), so the board never offers a
 * time nobody can do or one that clashes with a booked survey.
 */
import { depositState, postponeReason, postponedContact } from './postponed.js';
import { moneyCols } from './money-sql.js';
import { pageAsks } from './page-asks.js';
import { query, queryOne } from './db.js';
import { freeSlots } from './availability.js';
import { places, blocker, tidy } from './travel.js';
import { listHours } from './hours-store.js';
import { agentFromNotes, agentFromLead } from './estate-agents.js';
import { cardPartials } from './partial-cards.js';
import { setNext, nextFor } from './next-contact.js';
import { SURVEY_SITES } from './survey-brands.js';
import { owedReply, replyWords, waitedWords } from './owed-reply.js';

/* 'cold': went quiet, kept in a folded column to try again later. */
export const STAGES = ['new', 'contacted', 'waiting', 'cold'];
export const DAMP = SURVEY_SITES;

/* A buyer's "report needed by" from the booking form's notes (lib book.js). */
const deadlineOf = (notes) => { const m = /needed quickly \(by ([^)]+)\)/.exec(notes || ''); return m ? m[1] : null; };

const PENCIL = (t) => `${t}.pencil_date::text as pencil_date, to_char(${t}.pencil_time, 'HH24:MI') as pencil_time, ${t}.pencil_surveyor, ${t}.pencil_until,
  ${t}.pencil_by, ${t}.pencil_set_at, ${t}.pencil_chased_at`;
/* A null "until" is held until let go: a buyer waiting on the agent, or chased after 48 hours with no yes. */
const pencilOf = (r) => (r.pencil_date
  ? { date: r.pencil_date, time: r.pencil_time, surveyor: r.pencil_surveyor, until: r.pencil_until, byHand: r.pencil_until == null, chased: Boolean(r.pencil_chased_at), by: r.pencil_by, setAt: r.pencil_set_at } : null);
const digits = (p) => String(p || '').replace(/\D/g, '').replace(/^44/, '0');
const pc = (p) => String(p || '').toUpperCase().replace(/\s+/g, '');
/* The same person on two cards: email, phone, or first name and postcode. */
const samePerson = (a, b) => a.site === b.site && ((a.email && b.email && a.email.toLowerCase() === b.email.toLowerCase())
  || (digits(a.phone).length > 6 && digits(a.phone) === digits(b.phone))
  || (pc(a.postcode) && pc(a.postcode) === pc(b.postcode) && String(a.name || '').trim().split(' ')[0].toLowerCase() === String(b.name || '').trim().split(' ')[0].toLowerCase()));

const nextOf = (r) => (r.postponed_at ? (r.check_on ? { on: r.check_on, why: 'Check in: postponed' } : null)
  : r.next_on ? { on: r.next_on, why: r.next_why || 'Follow up' } : null);
/* The Postponed card: when to check in (or wait for them), why it was put off, and the deposit as it stands. */
const postponedView = (j) => ({ at: j.postponed_at, checkOn: j.check_on || null, wait: !j.check_on, reason: postponeReason(j), deposit: depositState(j) });
const agentOf = (r) => (r.agent ? { name: r.agent, branch: r.agent_branch, phone: r.agent_phone, email: r.agent_email } : null);

export async function board(sites, today) {
  const s = sites.filter((x) => DAMP.includes(x));
  /* Enquiries from before the form's agent was saved on arrival: saved now, once each. */
  const unsaved = await query(`select id from leads where site = any($1::text[]) and stage = 'complete' and closed_at is null and estate_agent_id is null
      and notes ilike '%Estate agent to be contacted to arrange access%' limit 50`, [s]);
  for (const u of unsaved) await agentFromLead(Number(u.id)).catch(() => {});
  /* Half-finished forms left over half an hour join the board as cards (lib/partial-cards.js). */
  await cardPartials().catch(() => {});
  const [leads, jobs, slots] = await Promise.all([
    query(`select l.id, l.site, l.created_at, l.first_name, l.postcode, l.phone, l.email, l.notes, l.issues, l.address_line1, l.address_line2, l.town, l.files, l.source_path, l.from_partial,
                  l.sched_stage, l.sched_wanted, l.sched_log, l.survey_choice, l.next_contact_on::text as next_on, l.next_contact_why as next_why, ${PENCIL('l')},
                  la.name as agent, la.branch as agent_branch, la.phone as agent_phone, la.email as agent_email
             from leads l left join estate_agents la on la.id = l.estate_agent_id where l.site = any($1::text[]) and l.stage = 'complete' and l.closed_at is null
              -- New ones age off after 60 days; anyone being worked (or put back on) stays until closed.
              and (l.sched_stage in ('contacted', 'waiting', 'cold') or l.pencil_date is not null
                or greatest(l.created_at, coalesce(l.updated_at, l.created_at)) >= now() - interval '60 days') and not exists (select 1 from jobs j where j.lead_id = l.id)
            order by l.created_at desc limit 200`, [s]),
    query(`select j.id, j.lead_id, j.site, j.created_at, coalesce(j.customer_name, l.first_name) as name, coalesce(j.customer_postcode, l.postcode) as postcode,
                  coalesce(j.customer_phone, l.phone) as phone, coalesce(j.customer_email, l.email) as email, j.note, j.surveyor, j.survey_type,
                  coalesce(nullif(j.customer_address, ''), nullif(concat_ws(', ', l.address_line1, l.address_line2, l.town), '')) as street, l.issues, l.files, l.survey_choice,
                  j.awaiting_agent, j.sched_stage, j.postponed_at, j.postpone_check_on::text as check_on, j.postpone_reason, ${moneyCols('j')},
                  j.sched_wanted, j.sched_log, j.next_contact_on::text as next_on, j.next_contact_why as next_why, a.name as agent, a.branch as agent_branch, a.phone as agent_phone, a.email as agent_email, ${PENCIL('j')}
             from jobs j left join leads l on l.id = j.lead_id left join estate_agents a on a.id = j.estate_agent_id
            where j.site = any($1::text[]) and j.status = 'booked' and (not j.date_set or j.awaiting_agent or j.job_time is null)
            order by j.created_at limit 200`, [s]),
    freeSlots({ today, days: 28, sites: s })
  ]);
  const cards = [
    ...leads.map((l) => ({ kind: 'lead', id: Number(l.id), site: l.site, since: l.created_at, stage: STAGES.includes(l.sched_stage) ? l.sched_stage : 'new',
      name: l.first_name, postcode: l.postcode, phone: l.phone, email: l.email, notes: l.notes, issues: l.issues || [],
      street: [l.address_line1, l.address_line2, l.town].filter(Boolean).join(', ') || null, files: l.files || [], page: l.source_path || null, wanted: l.sched_wanted, log: l.sched_log || [],
      agent: l.agent || (agentFromNotes(l.notes) || {}).name || null, agentInfo: agentOf(l) || agentFromNotes(l.notes),
      deadline: deadlineOf(l.notes), pencil: pencilOf(l), chose: l.survey_choice || null, surveyType: (l.survey_choice && l.survey_choice.key) || null,
      partial: Boolean(l.from_partial), next: nextOf(l) })),
    ...jobs.map((j) => ({ kind: 'job', id: Number(j.id), leadId: j.lead_id ? Number(j.lead_id) : null, site: j.site, since: j.created_at,
      /* Postponed has its own column (the owner, 18 Dec 2026), from postponed_at itself. */
      stage: j.postponed_at ? 'postponed' : STAGES.includes(j.sched_stage) && j.sched_stage !== 'new' ? j.sched_stage : 'waiting',
      postponed: j.postponed_at ? postponedView(j) : null,
      name: j.name, postcode: j.postcode, phone: j.phone, email: j.email, notes: j.note, surveyor: j.surveyor, surveyType: j.survey_type,
      street: j.street || null, issues: j.issues || [], files: j.files || [], chose: j.survey_choice || null,
      awaitingAgent: Boolean(j.awaiting_agent), agent: j.agent, agentInfo: agentOf(j), wanted: j.sched_wanted, log: j.sched_log || [], deadline: deadlineOf(j.note), pencil: pencilOf(j), next: nextOf(j) }))
  ];
  /* Who else holds a card's pencilled time, so the board shows the clash too. */
  for (const c of cards) {
    if (!c.pencil) continue;
    c.pencil.sharing = cards.filter((o) => o !== c && o.pencil && o.pencil.surveyor === c.pencil.surveyor && o.pencil.date === c.pencil.date
      && Math.abs(toMin(o.pencil.time) - toMin(c.pencil.time)) < 120).map((o) => o.name || 'another customer');
  }
  /* Waiting on our answer, by What's next's own rule (lib/owed-reply.js). */
  for (const c of cards) { const o = owedReply(c.log); c.owed = o ? { say: replyWords(o), waited: waitedWords(o), how: o.how } : null; }
  for (const c of cards) c.same = cards.filter((o) => o !== c && samePerson(c, o)).map((o) => ({ kind: o.kind, id: o.id, name: o.name, postcode: o.postcode }));
  /* Booked customers waiting on an answer to something they asked on their page (lib/page-asks.js). */
  return { cards, slots, asks: await pageAsks(s) };
}

const TABLE = { lead: 'leads', job: 'jobs' };
const toMin = (t) => { const [h, m] = String(t).slice(0, 5).split(':').map(Number); return h * 60 + m; };

/** One card's row, inside the person's businesses, or null. */
export async function cardRow(kind, id, sites) {
  if (!TABLE[kind] || !Number.isInteger(id)) return null;
  return queryOne(`select id, site, sched_stage, sched_log from ${TABLE[kind]} where id = $1 and site = any($2::text[])`, [id, sites.filter((x) => DAMP.includes(x))]);
}

export async function moveCard(kind, id, to) {
  await query(`update ${TABLE[kind]} set sched_stage = $2 where id = $1`, [id, to]);
}

/* A call, email, text or note; the first contact moves a new enquiry on. */
export async function logContact(kind, id, entry, { moveOn = true, next } = {}) {
  await query(`update ${TABLE[kind]} set sched_log = coalesce(sched_log, '[]'::jsonb) || $2::jsonb,
                 sched_stage = case when $3 and coalesce(sched_stage, 'new') = 'new' then 'contacted' else sched_stage end where id = $1`,
    [id, JSON.stringify([entry]), moveOn]);
  /* Every call, email or text sets when to get back to them (lib/next-contact.js). */
  await setNext(kind, id, nextFor(entry, next));
  /* A postponed card keeps its own check-in (lib/postponed.js). */
  if (kind === 'job') await postponedContact(id, entry, next);
}

export async function setWanted(kind, id, text, by = null) {
  /* The change goes in the card's history too, so the times asked for over the weeks can be read back. */
  const entry = { at: new Date().toISOString(), by: by || 'Staff', how: 'note', note: text ? `Times wanted: ${text}` : 'Times wanted cleared' };
  await query(`update ${TABLE[kind]} set sched_wanted = $2, sched_log = coalesce(sched_log, '[]'::jsonb) || $3::jsonb where id = $1`, [id, text || null, JSON.stringify([entry])]);
}

/**
 * Why this time does not work for this surveyor, or null: outside the hours
 * they set, or inside the drive to or from a survey they already have
 * (lib/travel.js, from the postcodes; an hour each way when unknown).
 */
export async function clashFor(surveyor, date, time, exceptJob = null, postcode = null, minutes = 60) {
  const who = surveyor[0].toUpperCase() + surveyor.slice(1);
  const own = Number(minutes) || 60;
  const hours = (await listHours(surveyor, date, date)).map((h) => ({ s: h.start, e: h.end }));
  /* The whole survey inside their hours, not just its first hour. */
  const inside = hours.some((h) => toMin(time) >= toMin(h.s) && toMin(time) + own <= toMin(h.e));
  const busy = await query(`select to_char(job_time, 'HH24:MI') as time, customer_postcode as postcode, coalesce(customer_name, 'another survey') as name,
      coalesce((select r.duration_min from job_rates r where r.key = jobs.survey_type), 60) + coalesce(jobs.extra_minutes, 0) as minutes from jobs
      where surveyor = $1 and job_date = $2::date and date_set and status not in ('cancelled', 'declined') and id is distinct from $3`, [surveyor, date, exceptJob]);
  const where = await places([postcode, ...busy.map((b) => b.postcode)]);
  const hit = blocker(time, postcode ? where.get(tidy(postcode)) : null, busy, where, own);
  if (hit && hit.why === 'untimed') return `${who} already has ${hit.name} that day with no time set.`;
  if (hit) return `${who} has ${hit.name} at ${hit.time}${hit.postcode ? ' in ' + hit.postcode : ''}: with the survey and about ${hit.drive} minutes' drive, that does not fit.`;
  if (!inside) return `${who} has not set hours covering ${time} for a ${own} minute survey that day on My hours.`;
  return null;
}

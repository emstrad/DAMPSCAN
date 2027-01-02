/**
 * The team's day from the assistant: handing a job to somebody, who is on
 * when, a call with a customer written down, and a visit marked done.
 *
 * Each one goes through what the screens already do where there is such a
 * thing (a note, a date move, a status), and leaves an audit row whose
 * `said` is the sentence catch_up repeats, so the rest of the team hears it.
 */
import { exactLeads } from './exact.js';
import { query } from '../db.js';
import { record } from '../audit.js';
import { addTodo, resolvePerson, teamFor } from '../todos.js';
import { customer, day, clock } from '../alert-words.js';
import { loadStaff, isActiveSurveyor } from '../staff.js';
import { londonToday } from '../pipeline.js';
import { logContact } from '../scheduling.js';
import { contactOf, emailFirst } from '../contact-plan.js';
import { dayFor } from '../next-contact.js';
import { JOB_TOOLS, setSurveyor } from './job-tools.js';
import { syncPay } from '../pay-sync.js';
import { CLIENT_TOOLS } from './client-tools.js';
import quoted from '../routes/admin/quoted.js';
import { callRoute, read, write, fail, notFound, jobInScope, ID, DATE, TIME } from './shared.js';
import { isSurveySite } from '../survey-brands.js';
import { byName } from '../actor.js';

const ok = (data) => ({ status: 200, data: { ok: true, ...data } });
const run = (list, name) => (scope, args) => list.find((t) => t.name === name).run(scope, args);
const addNote = run(JOB_TOOLS, 'add_note');
const moveJob = run(JOB_TOOLS, 'move_job');
const updateClient = run(CLIENT_TOOLS, 'update_client');
const who = (j) => customer(j.customer_name, j.customer_postcode);
const SURVEYORS = { scott: 'Scott', tom: 'Tom', ben: 'Ben', ronnie: 'Ronnie' };
export const addDays = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);

async function said(scope, job, action, words, group, extra = {}) {
  await record({ scope, business: job.site, entity: 'job', entityId: job.id, action, after: { said: words, group, customer: who(job), ...extra } });
}

async function handover(scope, { id, to, note, force }) {
  const found = await jobInScope(scope, id);
  if (!found) return notFound();
  const target = await resolvePerson(scope, to);
  if (target.error) return fail(target.error);
  if (target.everyone) return fail('Hand it to one person by first name.');
  const j = found.job;
  /* On a damp survey, handing it to a surveyor makes them the surveyor, the way set_surveyor does (the owner, 30 Dec
     2026: anyone with a login got the to-do and never the survey). A refusal, such as a clash, stops the whole
     handover. One not booked in yet only has its surveyor noted, and one already done keeps whoever went. */
  await loadStaff();
  const key = target.crew || (target.person ? target.person.surveyor_key : target.owner && target.owner.split(/\s+/)[0].toLowerCase()) || null;
  const surveys = isSurveySite(j.site) && Boolean(key) && isActiveSurveyor(key);
  let change = null, kept = false;
  if (surveys && j.surveyor !== key) {
    const r = await setSurveyor(scope, { id: Number(j.id), surveyor: key, force });
    const code = r.data && r.data.code;
    if (r.status < 400) change = r.data;
    else if (code === 'not_booked') {
      await query('update jobs set surveyor = $2, updated_at = now() where id = $1', [j.id, key]);
      await syncPay(Number(j.id));
    } else if (['done', 'cancelled'].includes(code)) kept = true;
    else return r;
  }
  if (target.person) await query('update jobs set assigned_person_id = $2, updated_at = now() where id = $1', [j.id, target.person.id]);
  const address = [j.customer_address, j.customer_postcode].filter(Boolean).join(', ');
  const when = j.job_date ? `${day(new Date(j.job_date).toISOString())}${j.job_time ? ' ' + clock(String(j.job_time)) : ''}` : 'no date yet';
  const crewName = target.crew ? target.crew[0].toUpperCase() + target.crew.slice(1) : null;
  const text = [crewName && `For ${crewName}:`, `Handed over to you: ${j.customer_name || 'customer'}, ${address || 'no address yet'}, ${when}.`, j.customer_phone && `Phone ${j.customer_phone}.`, note].filter(Boolean).join(' ');
  const out = await addTodo(scope, { text, forPersonId: target.person ? target.person.id : null, forOwners: Boolean(target.owners), site: j.site, jobId: Number(j.id), source: 'assistant' });
  if (out.error) return fail(out.error);
  const name = target.person ? target.person.name : crewName || target.owner || 'the owners';
  await said(scope, j, 'handover', `handed ${who(j)} over to ${name}`, 'bookings');
  const line = `Handed ${who(j)} to ${name}${surveys && !kept ? ', now the surveyor' : ''}, with a to-do on ${crewName ? 'the owners\' list for them' : target.person ? 'their list' : 'the owners\' list'}.`;
  return ok({ said: [line, change && change.said, kept && 'It is done or cancelled, so the surveyor on it stays as it was.'].filter(Boolean).join(' '),
    todo: out.todo, ...(change ? { surveyorChange: { was: change.was, surveyor: change.surveyor, surveyorFeePence: change.surveyorFeePence, pay: change.pay } } : {}) });
}

/* Damp surveys name their surveyor; other work goes by who it was handed to. */
async function whoIsOn(scope, { from, to, person }) {
  const start = from || londonToday();
  const end = to || start;
  if (![start, end].every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))) return fail('Dates are YYYY-MM-DD.');
  if (end < start || Date.parse(end) - Date.parse(start) > 31 * 86400000) return fail('Ask for at most a month at a time.');
  const rows = await query(
    `select j.id, j.site, j.surveyor, coalesce(p.name, '') as assigned, j.customer_name, j.customer_postcode, j.job_time::text as job_time,
            (case when j.site_visit_on between $2 and $3 and j.visit_done_at is null then j.site_visit_on else j.job_date end)::text as on_date,
            j.site_visit_on between $2 and $3 and j.visit_done_at is null as visit
       from jobs j left join people p on p.id = j.assigned_person_id
      where j.site = any($1::text[]) and ((j.job_date between $2 and $3 and j.status in ('booked', 'completed') and coalesce(j.date_set, true))
         or (j.site_visit_on between $2 and $3 and j.visit_done_at is null))
      order by on_date, j.job_time nulls last`, [scope.businesses, start, end]);
  const team = (await teamFor(scope)).map((p) => p.name);
  const days = {};
  for (const r of rows) {
    const name = r.assigned || SURVEYORS[r.surveyor] || 'Not handed to anyone';
    if (person && !name.toLowerCase().startsWith(String(person).toLowerCase())) continue;
    ((days[r.on_date] ||= {})[name] ||= []).push({ customer: who(r), business: r.site, time: r.job_time ? clock(r.job_time) : null, what: r.visit ? 'site visit' : 'job' });
  }
  const list = [];
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const on = days[d] || {};
    list.push({ date: d, day: day(d), on, free: team.filter((n) => !on[n] && !(person && !n.toLowerCase().startsWith(String(person).toLowerCase()))) });
  }
  return ok({ days: list, tip: 'Free means nothing booked or handed to them that day; it does not know about holidays.' });
}

async function findLead(scope, words) {
  const v = String(words || '').trim();
  /* An enquiry's own number (from find_enquiry), never digits inside someone's phone
     (19 Nov 2026: "152" filed Edward's email on another customer's card). */
  if (/^\d{1,6}$/.test(v)) {
    return query(`select id, site, first_name, postcode, staff_note, created_at from leads where id = $1 and stage = 'complete' and site = any($2::text[])`, [Number(v), scope.businesses]);
  }
  /* Words only ever change the enquiry exactly named (lib/mcp/exact.js), never the closest. */
  const ids = (await exactLeads(scope, v)).map((l) => Number(l.id));
  if (!ids.length) return [];
  return query(`select id, site, first_name, postcode, staff_note, created_at from leads where id = any($1::bigint[]) order by created_at desc`, [ids]);
}

async function logCall(scope, { id, enquiry, note, date, time, phone, email, how = 'call', from_them: fromThem, next_contact: nextContact }) {
  const words = String(note || '').trim();
  if (!words) return fail('Say what was said on the call.');
  const next = nextContact == null || nextContact === '' ? undefined : String(nextContact);
  if (next !== undefined && dayFor(next) === undefined) return fail('next_contact is tomorrow, 2days, week, none or a date (YYYY-MM-DD).');
  if (!['call', 'email', 'text', 'whatsapp'].includes(how)) how = 'call';
  const SAID = { call: 'a call', email: 'an email', text: 'a text', whatsapp: 'a WhatsApp' }[how], logged = `logged ${SAID} ${fromThem ? 'from' : 'with'}`;
  /* The same words on the Scheduling card, so the board shows every contact. */
  const onBoard = (kind, cardId) => logContact(kind, Number(cardId), { at: new Date().toISOString(), by: byName(scope), how, ...(fromThem ? { dir: 'in' } : {}), note: words.slice(0, 500) }, { next });
  /* A WhatsApp is never the answer to an email (lib/contact-plan.js). */
  const still = async (kind, cardId) => { const first = ['text', 'whatsapp'].includes(how) && !fromThem ? emailFirst(await contactOf({ kind, id: Number(cardId) })) : null; return first ? { emailStillOwed: first } : {}; };
  const stamp = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'Europe/London' });
  if (id == null) {
    const leads = await findLead(scope, enquiry);
    if (leads.length !== 1) return fail(leads.length ? `More than one enquiry matches: ${leads.map((l) => customer(l.first_name, l.postcode)).join('; ')}. Ask which.` : 'No job or enquiry matches. Give the name and/or postcode.');
    const l = leads[0];
    await query('update leads set staff_note = $2, updated_at = now() where id = $1', [l.id, [l.staff_note, `${stamp} ${how}: ${words}`].filter(Boolean).join('\n').slice(-4000)]);
    await onBoard('lead', l.id);
    const c = customer(l.first_name, l.postcode);
    await record({ scope, business: l.site, entity: 'lead', entityId: l.id, action: 'call_logged', after: { said: `${logged} ${c}`, group: 'other', customer: c } });
    return ok({ said: `${SAID[0].toUpperCase()}${SAID.slice(1)} ${fromThem ? 'from' : 'with'} ${c} written on the enquiry.`, ...(await still('lead', l.id)), card: { kind: 'lead', id: Number(l.id) } });
  }
  const found = await jobInScope(scope, id);
  if (!found) return notFound();
  const done = [];
  const n = await addNote(scope, { id, text: `${how}: ${words}` });
  if (n.status >= 400) return n;
  await onBoard('job', found.job.id);
  done.push('note added');
  if (date || time) { const m = await moveJob(scope, { id, date, time }); if (m.status >= 400) return { ...m, data: { ...m.data, error: `Note saved, but the move failed: ${m.data.error}` } }; done.push('moved'); }
  if (phone || email) { const u = await updateClient(scope, { id, phone, email }); if (u.status < 400) done.push('contact updated'); }
  await said(scope, found.job, 'call_logged', `${logged} ${who(found.job)}${date || time ? ` and moved it to ${[date, time].filter(Boolean).join(' ')}` : ''}`, date || time ? 'bookings' : 'other');
  return ok({ said: `${SAID[0].toUpperCase()}${SAID.slice(1)} ${fromThem ? 'from' : 'with'} ${who(found.job)} logged (${done.join(', ')}).`, ...(await still('job', found.job.id)) });
}

/** Two working days on from a date, skipping Saturday and Sunday. */
export function workingDaysOn(iso, n = 2) {
  let d = iso;
  while (n > 0) { d = addDays(d, 1); const w = new Date(d + 'T12:00:00Z').getUTCDay(); if (w !== 0 && w !== 6) n--; }
  return d;
}

async function jobDone(scope, { id, findings, report_due: reportDue }) {
  if (reportDue && !/^\d{4}-\d{2}-\d{2}$/.test(reportDue)) return fail('report_due is YYYY-MM-DD.');
  const found = await jobInScope(scope, id);
  if (!found) return notFound();
  const j = found.job;
  if (found.business.payout_model === 'damp') {
    await query(`update jobs set status = 'completed', visit_done_at = coalesce(visit_done_at, now()), updated_at = now() where id = $1 and status = 'booked'`, [j.id]);
  } else if (j.status === 'booked') {
    const r = await callRoute(quoted, scope, { method: 'POST', url: '/api/admin/quoted', body: { op: 'status', id: Number(j.id), status: 'completed' } });
    if (r.status >= 400) return r;
  } else if (j.site_visit_on && !j.visit_done_at) {
    await query('update jobs set visit_done_at = now(), updated_at = now() where id = $1', [j.id]);
  } else if (!['completed', 'paid'].includes(j.status)) return fail(`${who(j)} is ${j.status}, with no visit or booked work to mark done.`);
  if (String(findings || '').trim()) await addNote(scope, { id, text: `findings: ${String(findings).trim()}` });
  const due = reportDue || workingDaysOn(londonToday());
  const out = await addTodo(scope, { text: `Send report for ${who(j)}`, forPersonId: scope.personId, forOwners: scope.personId == null, site: j.site, jobId: Number(j.id), dueOn: due, source: 'assistant' });
  await said(scope, j, 'job_done', `marked the visit done for ${who(j)}`, 'bookings');
  return ok({ said: `Visit for ${who(j)} marked done${findings ? ', findings saved' : ''}, and "Send report" is on your list for ${day(due)}.`, todo: out.todo || null });
}

export const TEAM_TOOLS = [
  write('handover_job', 'Hand over a job', 'Hands a job to a colleague: sets them as the person on it and puts a to-do on their list with the customer, address, date, phone and any note (their phone buzzes). A booked damp survey handed to a surveyor becomes theirs exactly as set_surveyor does it, and a clash stops the handover unless force. To change only who surveys it, with no to-do, use set_surveyor.',
    { id: ID, to: { type: 'string', description: 'First name, or "owners".' }, note: { type: 'string' }, force: { type: 'boolean', description: 'Only after the person agrees to the clash it was refused for.' } }, ['id', 'to'], handover, { idempotent: true }),
  read('who_is_on', 'Who is on', 'Who has which jobs and site visits each day (by who the job was handed to, or the surveyor on a damp survey), and who is free. "Who\'s free Thursday?"',
    { from: DATE, to: DATE, person: { type: 'string', description: 'One first name only.' } }, whoIsOn),
  write('log_call', 'Log a call', 'Writes down a call (or, with how, an email, text or WhatsApp) with a customer: a dated note on their job (id) or enquiry (enquiry words), also logged on the Scheduling board with when to get back to them (next_contact, two working days unless they say), and optionally moves the job to a new date or time and corrects the phone or email.',
    { id: ID, enquiry: { type: 'string', description: 'Name and/or postcode of an enquiry with no job yet.' }, note: { type: 'string' }, date: DATE, time: TIME, phone: { type: 'string' }, email: { type: 'string' }, how: { type: 'string', enum: ['call', 'email', 'text', 'whatsapp'], description: 'whatsapp for a WhatsApp, never text. A call nobody picked up: say "no answer" in the note.' }, from_them: { type: 'boolean', description: 'true when the customer sent it or rang us.' },
      next_contact: { type: 'string', description: 'When to get back to them: tomorrow, 2days (the default), week, none, or a date YYYY-MM-DD.' } }, ['note'], logCall),
  write('job_done', 'Visit done', 'Marks today\'s visit done (a damp survey surveyed, a booked Verge or CoolRight job completed, or a site visit done), saves the findings as a note and puts "Send report for" the customer on the person\'s list, due report_due or two working days on.',
    { id: ID, findings: { type: 'string' }, report_due: DATE }, ['id'], jobDone)
];
export { findLead };

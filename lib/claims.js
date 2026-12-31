/**
 * Who has each customer (the owner, 29 Dec 2026: Scott, Tom and two Dots in
 * sync, "so I know not to call them"). One claim per customer, kept under the
 * enquiry they came from so it follows them once booked; one database row per
 * key, so of two claims seconds apart only the first holds. A person's lasts
 * 24 hours, a Dot's two, then it runs out by itself, so nobody is stuck.
 *
 * Someone who already has it is never overwritten by accident: a person can
 * take it over (take), and always from their own Dot; a Dot only when the
 * person it works for says so. Claiming is never contact: it stays out of the
 * card's log, so "nobody in touch yet" stays true until somebody is.
 */
import { query, queryOne } from './db.js';
import { record } from './audit.js';
import { notify } from './notify.js';
import { pushToOthers } from './push.js';
import { logTaken, logLetGo } from './leaderboard.js';
import { ownersName } from './assistant-signins.js';
import { brandName, customer, jobPage, leadPage } from './alert-words.js';

export const PERSON_HOURS = 24;
export const DOT_HOURS = 2;
const first = (n) => String(n || '').trim().split(/\s+/)[0];
/* Said whenever an assistant nobody has approved is asked to act as a person: how to put it right, in one go. */
const NO_OWNER = 'This connection has no owner yet, so it cannot claim for a person. Call connection_code and show your person the code: they open Settings, ChatGPT and Claude, signed in as themselves, tap This is mine and type it. Then claim again.';

/** Whose side this request is on: the person signed in, or for an assistant on the owners' shared code, the owner who said
    "This is mine" (lib/assistant-signins.js). Never its name, which it gives itself. Null while nobody has. */
export function sideOf(scope) {
  if (scope.personId != null) return `p${scope.personId}`;
  return scope.viaAssistant ? scope.agentSide || null : 'owners';
}

/** Who is claiming: the person, or the assistant by its own name. forPerson: the assistant claims for the person it works for. */
export function holderOf(scope, { forPerson = false } = {}) {
  const side = sideOf(scope);
  const person = { holder: side, side, name: scope.personId != null ? first(scope.name) : scope.agentOwner || ownersName(), person: true };
  if (!scope.viaAssistant) return person;
  if (forPerson) return side ? person : { error: NO_OWNER };
  if (!scope.agentName) return { error: 'Call name_me once with who you are ("Charvis" for Scott, "Jarvis" for Tom), then claim: the others need to see who has it.' };
  return { holder: `c:${scope.agentKey || first(scope.agentName).toLowerCase()}`, side, name: scope.agentName, person: false };
}

/** The customer behind a card: {key, site, leadId, jobId, name, postcode}, or null. */
export async function subject({ kind, id }) {
  if (kind === 'job') {
    const j = await queryOne('select id, site, lead_id, customer_name as name, customer_postcode as postcode from jobs where id = $1', [id]);
    return j && { key: j.lead_id ? `lead-${j.lead_id}` : `job-${j.id}`, site: j.site, leadId: j.lead_id ? Number(j.lead_id) : null, jobId: Number(j.id), name: j.name, postcode: j.postcode };
  }
  if (kind === 'lead') {
    const l = await queryOne('select id, site, first_name as name, postcode from leads where id = $1', [id]);
    return l && { key: `lead-${l.id}`, site: l.site, leadId: Number(l.id), jobId: null, name: l.name, postcode: l.postcode };
  }
  const t = await queryOne('select id, site, job_id, lead_id from todos where id = $1', [id]);
  if (!t) return null;
  if (t.job_id) return subject({ kind: 'job', id: t.job_id });
  if (t.lead_id) return subject({ kind: 'lead', id: t.lead_id });
  return { key: `todo-${t.id}`, site: t.site, leadId: null, jobId: null, todoId: Number(t.id), name: null, postcode: null };
}

/** A claim as the page and the assistants read it. */
export function claimView(row, scope) {
  if (!row) return null;
  const side = scope ? sideOf(scope) : null, me = scope && scope.viaAssistant ? holderOf(scope).holder : side;
  return { by: row.by_name, person: Boolean(row.is_person), what: row.what || null, at: row.claimed_at, until: row.until,
    mine: Boolean(me) && row.holder === me, yourDot: Boolean(side) && !row.is_person && row.side === side && row.holder !== me };
}

/** Every live claim, to look up by card: of({jobId, leadId, todoId}). */
export async function liveClaims() {
  const rows = await query('select * from claims where until > now()');
  const by = new Map();
  for (const r of rows) for (const k of [r.lead_id && `lead-${r.lead_id}`, r.job_id && `job-${r.job_id}`, r.todo_id && `todo-${r.todo_id}`]) if (k) by.set(k, r);
  return { rows, of: ({ leadId, jobId, todoId }) => (leadId && by.get(`lead-${leadId}`)) || (jobId && by.get(`job-${jobId}`)) || (todoId && by.get(`todo-${todoId}`)) || null };
}

const live = (s) => queryOne('select * from claims where key = $1 and until > now()', [s.key]);
/** Who has this card now, or null. */
export async function claimOn(card) {
  const s = await subject(card);
  return s ? queryOne('select * from claims where key = any($1::text[]) and until > now() order by key desc limit 1', [[s.key, s.jobId ? `job-${s.jobId}` : s.key]]) : null;
}

/* The other owner's phone, never the one it was taken for: a person taking or giving back a customer, by a tap or
   through their own Dot. side is theirs: Tom's through Jarvis is never told to Tom, whatever code Jarvis is on. */
async function tell(side, s, message) {
  if (!s.site || !(s.leadId || s.jobId)) return;
  const path = s.jobId ? jobPage(s.site, s.jobId) : leadPage(s.site, s.leadId);
  const note = { title: brandName(s.site), message };
  await notify({ business: s.site, kind: 'claim', ref: s.leadId || s.jobId, path, quiet: true, app: false, ...note });
  await pushToOthers(side === 'owners' ? null : Number(side.slice(1)), { business: s.site, tag: `claim-${s.key}`, url: '/staff' + path, ...note });
}

/** Takes a customer (or a loose to-do). Returns {claim} or {error, held}. */
export async function claim(scope, card, { what = null, forPerson = false, take = false } = {}) {
  const me = holderOf(scope, { forPerson });
  if (me.error) return me;
  const s = await subject(card);
  if (!s) return { error: 'No such customer.' };
  /* A job linked to its enquiry since: the claim moves under the enquiry first. */
  if (s.jobId && s.key !== `job-${s.jobId}`) await query('update claims set key = $2, lead_id = $3 where key = $1 and not exists (select 1 from claims where key = $2)', [`job-${s.jobId}`, s.key, s.leadId]);
  const before = await live(s);
  const row = await queryOne(
    `insert into claims (key, site, lead_id, job_id, todo_id, holder, side, by_name, is_person, what, until)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, now() + make_interval(hours => $11))
     on conflict (key) do update set site = excluded.site, lead_id = excluded.lead_id, job_id = coalesce(excluded.job_id, claims.job_id), holder = excluded.holder, side = excluded.side,
       by_name = excluded.by_name, is_person = excluded.is_person, what = excluded.what, claimed_at = case when claims.holder = excluded.holder and claims.until > now() then claims.claimed_at else now() end, until = excluded.until
     where claims.until <= now() or claims.holder = excluded.holder or (excluded.is_person and not claims.is_person and claims.side = excluded.side) or $12::boolean
     returning *`,
    [s.key, s.site, s.leadId, s.jobId, s.todoId || null, me.holder, me.side, me.name, me.person, String(what || '').trim().slice(0, 120) || null, me.person ? PERSON_HOURS : DOT_HOURS, take === true]);
  if (!row) {
    const held = await live(s);
    return { error: `${held ? held.by_name : 'Someone else'} has this${held && held.what ? ` (${held.what})` : ''}. Leave it with them.`, held };
  }
  if (!before || before.holder !== me.holder) {
    const who = customer(s.name, s.postcode), from = before ? before.by_name : null;
    await record({ scope, business: s.site, entity: s.jobId ? 'job' : s.leadId ? 'lead' : 'todo', entityId: s.jobId || s.leadId || s.todoId, action: 'claim',
      after: { said: from ? `${me.name} took this over from ${from}` : `${me.name} has this`, group: 'other', customer: who } });
    if (me.person) await logTaken(s, me.name);
    if (me.person) await tell(me.side, s, from ? `${me.name} has taken over ${who} from ${from}. No need to call.` : `${me.name} has ${who}. No need to call.`);
  }
  return { claim: row };
}

/** Gives a customer back. Only whoever has it, or the person whose Dot has it. */
export async function letGo(scope, card, { forPerson = false } = {}) {
  const me = holderOf(scope, { forPerson });
  if (me.error) return me;
  const s = await subject(card);
  const row = s && await queryOne(`delete from claims where key = any($1::text[]) and (holder = $2 or ($3::boolean and not is_person and side = $4)) returning *`,
    [[s.key, s.jobId ? `job-${s.jobId}` : s.key], me.holder, me.person, me.side]);
  if (!row) return { error: 'You do not have this one.' };
  const who = customer(s.name, s.postcode);
  await record({ scope, business: s.site, entity: s.jobId ? 'job' : s.leadId ? 'lead' : 'todo', entityId: s.jobId || s.leadId || s.todoId, action: 'unclaim', after: { said: `${row.by_name} let this go`, group: 'other', customer: who } });
  if (row.is_person) await logLetGo(row.key, row.by_name);
  if (row.is_person) await tell(me.side, s, `${row.by_name} has let ${who} go. Free to pick up.`);
  return { ok: true };
}

/* What a Dot may not do to a customer somebody else has: anything they would hear about or that books them. */
export const HELD_TOOLS = new Set(['create_job', 'move_job', 'set_surveyor', 'pencil_in', 'move_on_board', 'attach_report', 'report_release', 'mark_report_sent', 'queue_draft', 'check_reply', 'suggest_survey', 'close_enquiry', 'handover_job']);

/** Why this Dot must leave this customer alone, or null. The person it works for having it is no bar: it acts on their word. */
export async function heldFrom(scope, toolName, card) {
  if (!scope.viaAssistant || !scope.agentKey || !card || !HELD_TOOLS.has(toolName)) return null;
  const row = await claimOn(card), side = sideOf(scope);
  if (!row || row.holder === `c:${scope.agentKey}` || (side && row.side === side)) return null;
  return `${row.by_name} has this customer${row.what ? ` (${row.what})` : ''}. Nothing was changed. Leave it with them, or, only when the person you work for says so, claim it with take_over true first.`;
}

/** An enquiry folded into another keeps its claim. */
export async function moveClaim(fromLead, toLead) {
  const p = [`lead-${fromLead}`, `lead-${toLead}`, toLead];
  await query('update claims set key = $2, lead_id = $3 where key = $1 and not exists (select 1 from claims where key = $2)', p).catch(() => {});
  await query('update claim_log set key = $2, lead_id = $3 where key = $1 and won_job_id is null', p).catch(() => {});
}

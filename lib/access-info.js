/**
 * Getting in (the owner, 10 Dec 2026: "a tick so they know if it's key
 * collection or seller letting us in"). Who lets the surveyor in is kept per
 * survey (jobs.agent_access, access_name, access_phone, the same fields the
 * agent's page and the customer's texts read, lib/agent-job-view.js), and with
 * it what a surveyor needs on the day (jobs.access_info):
 *   collect, back: the times the keys can be picked up and must be returned;
 *   ref: the branch's key number;
 *   empty: nobody lives there (heating and water may be off, no lived-in moisture);
 *   askFirst: invasive checks need the owner's say so on the day.
 * Never a key safe or alarm code: those stay with the agent, asked for by phone.
 */
import { query, queryOne } from './db.js';
import { setAgentView, ACCESS_WAYS } from './agent-job-view.js';

/* The card's words for each way in. */
export const WAY_WORDS = { agent: 'Keys from the agent', meets: 'Agent meets us there', vendor: 'Seller lets us in', tenant: 'Tenant lets us in', customer: 'Customer lets us in' };

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
const time = (v) => (HHMM.test(String(v || '').trim()) ? String(v).trim() : null);

/** What the card shows, or null when nothing is said and no agent is on the card. */
export function accessView(r) {
  const info = r.access_info && typeof r.access_info === 'object' ? r.access_info : {};
  const way = r.agent_access || null;
  if (!way && !info.empty && !info.askFirst) return null;
  return {
    way, words: way ? WAY_WORDS[way] : null, name: r.access_name || null, phone: r.access_phone || null,
    collect: info.collect || null, back: info.back || null, ref: info.ref || null,
    empty: Boolean(info.empty), askFirst: Boolean(info.askFirst)
  };
}

/** The one line for Today, My route and the evening check: "Keys from Foxtons (collect 09:00, back by 17:30)". */
export function accessLine(r, agentName) {
  const v = accessView(r);
  if (!v || !v.way) return null;
  if (v.way === 'agent') {
    const when = [v.collect && `collect ${v.collect}`, v.back && `back by ${v.back}`].filter(Boolean).join(', ');
    return `Keys from ${agentName || 'the agent'}${when ? ` (${when})` : ''}`;
  }
  return v.words + (v.name ? `: ${v.name}` : '');
}

/**
 * Sets how we get in, from the card or the assistant. Only what is given
 * changes; the history says what changed (setAgentView writes the way and
 * contact line, this the rest).
 */
export async function setAccess(jobId, a, by = 'Staff') {
  if (a.way !== undefined && a.way !== null && a.way !== '' && a.way !== 'none' && !ACCESS_WAYS.includes(a.way)) return { error: `Getting in is one of ${ACCESS_WAYS.join(', ')} or none.` };
  const j = await queryOne('select id, access_info from jobs where id = $1', [jobId]);
  if (!j) return { error: 'That survey was not found.' };
  const named = a.way && a.way !== 'none' && a.way !== 'agent' && a.way !== 'customer';
  const view = await setAgentView(jobId, { access: a.way, accessName: named ? a.name : undefined, accessPhone: named ? a.phone : undefined, instructs: a.instructs }, by);
  if (view.error) return view;
  const was = j.access_info && typeof j.access_info === 'object' ? j.access_info : {};
  const info = { ...was };
  /* Key times belong to a key run only: once it is someone else letting us in, they go. */
  const now = await queryOne('select agent_access from jobs where id = $1', [jobId]);
  if (now.agent_access !== 'agent') { delete info.collect; delete info.back; delete info.ref; }
  if (a.collect !== undefined) info.collect = time(a.collect);
  if (a.back !== undefined) info.back = time(a.back);
  if (a.ref !== undefined) info.ref = String(a.ref || '').trim().slice(0, 40) || null;
  if (typeof a.empty === 'boolean') info.empty = a.empty;
  if (typeof a.askFirst === 'boolean') info.askFirst = a.askFirst;
  for (const k of Object.keys(info)) if (info[k] === null || info[k] === false) delete info[k];
  const said = [];
  if (info.collect !== was.collect || info.back !== was.back) said.push(`keys ${[info.collect && `from ${info.collect}`, info.back && `back by ${info.back}`].filter(Boolean).join(', ') || 'times cleared'}`);
  if (Boolean(info.empty) !== Boolean(was.empty)) said.push(info.empty ? 'empty property' : 'not empty');
  if (Boolean(info.askFirst) !== Boolean(was.askFirst)) said.push(info.askFirst ? 'invasive checks need the owner\'s say so' : 'invasive checks need no say so');
  await query(`update jobs set access_info = $2, updated_at = now(),
      sched_log = case when $4::text is null then sched_log else coalesce(sched_log, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('at', now(), 'by', $3::text, 'how', 'note', 'note', $4::text)) end
    where id = $1`, [jobId, Object.keys(info).length ? JSON.stringify(info) : null, by, said.length ? `Getting in: ${said.join(', ')}.` : null]);
  return { said: [view.said, said.length ? `Getting in: ${said.join(', ')}.` : null].filter(Boolean).join(' ') || null };
}

/**
 * An enquiry nothing has happened on for 14 days goes to Gone cold by itself
 * (the owner, 7 Dec 2026: Needs you now filled with weeks-old enquiries). Only
 * an open enquiry on the To book board (New, Contacted or Waiting for time),
 * never one with a time held, an estate agent arranging access, a job made
 * from it or a follow-up date still to come. Nothing is deleted: it folds at
 * the end of the board with a line in its history, and Move to brings it back.
 * Run hourly with report-due.
 */
import { query } from './db.js';
import { owedReply } from './owed-reply.js';

export const COLD_DAYS = 14;

const NOTHING = 'Gone cold by itself';
const MAIL = `(select coalesce(jsonb_agg(jsonb_build_object('how', 'email', 'dir', m.dir, 'at', m.at, 'subject', m.subject, 'body', left(m.body, 200))), '[]'::jsonb) from mail_items m where m.lead_id = l.id)`;
const owed = (l) => owedReply([...(l.sched_log || []), ...(l.mail || []).map((m) => ({ ...m, by: null }))]);

export async function autoCold({ days = COLD_DAYS } = {}) {
  const note = (words) => JSON.stringify([{ at: new Date().toISOString(), by: 'Scheduling', how: 'note', note: words }]);
  const quiet = await query(`select l.id, l.sched_log, ${MAIL} as mail from leads l
      where l.stage = 'complete' and l.closed_at is null and l.merged_into is null
        and coalesce(l.sched_stage, 'new') in ('new', 'contacted', 'waiting')
        and l.pencil_date is null and l.estate_agent_id is null
        and (l.next_contact_on is null or l.next_contact_on < (now() at time zone 'Europe/London')::date)
        and not exists (select 1 from jobs j where j.lead_id = l.id)
        and greatest(l.created_at, coalesce((select max((e->>'at')::timestamptz) from jsonb_array_elements(coalesce(l.sched_log, '[]'::jsonb)) e
              where e->>'at' ~ '^\\d{4}-'), l.created_at)) < now() - make_interval(days => $1)`, [days]);
  /* Nobody goes cold while we owe them a reply (the owner, 31 Dec 2026). */
  const ids = quiet.filter((l) => !owed(l)).map((l) => Number(l.id));
  if (ids.length) await query(`update leads set sched_stage = 'cold', sched_log = coalesce(sched_log, '[]'::jsonb) || $2::jsonb where id = any($1::bigint[])`, [ids, note(`${NOTHING}: nothing for ${days} days.`)]);
  await bringBack(note);
  return ids.length;
}

/* Anyone who went cold by itself still waiting for our answer comes back, or who has written since; never one a person put there. */
async function bringBack(note) {
  const cold = await query(`select l.id, l.sched_log, ${MAIL} as mail from leads l where l.sched_stage = 'cold' and l.stage = 'complete' and l.closed_at is null and l.merged_into is null
      and not exists (select 1 from jobs j where j.lead_id = l.id) and l.sched_log::text like $1`, [`%${NOTHING}%`]);
  for (const l of cold) {
    const o = owed(l), log = l.sched_log || [], last = [...log].reverse().find((e) => e && e.how === 'note' && String(e.note || '').startsWith(NOTHING));
    /* Tried again or moved by hand since: their choice stands. */
    if (!o || !last || log.slice(log.indexOf(last) + 1).some((e) => e && e.by !== 'Inbox' && e.dir !== 'in') || Date.now() - Date.parse(o.last) > 60 * 86400000) continue;
    const met = log.some((e) => e && ['call', 'email', 'text', 'whatsapp'].includes(e.how) && e.dir !== 'in');
    await query(`update leads set sched_stage = $2, sched_log = sched_log || $3::jsonb where id = $1 and sched_stage = 'cold'`, [l.id, met ? 'contacted' : 'new', note('Brought back: they are still waiting for our reply.')]);
  }
}

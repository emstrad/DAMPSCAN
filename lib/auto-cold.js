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

export const COLD_DAYS = 14;

export async function autoCold({ days = COLD_DAYS } = {}) {
  const note = JSON.stringify([{ at: new Date().toISOString(), by: 'Scheduling', how: 'note', note: `Gone cold by itself: nothing for ${days} days.` }]);
  const rows = await query(`update leads l set sched_stage = 'cold', sched_log = coalesce(l.sched_log, '[]'::jsonb) || $2::jsonb
      where l.stage = 'complete' and l.closed_at is null and l.merged_into is null
        and coalesce(l.sched_stage, 'new') in ('new', 'contacted', 'waiting')
        and l.pencil_date is null and l.estate_agent_id is null
        and (l.next_contact_on is null or l.next_contact_on < (now() at time zone 'Europe/London')::date)
        and not exists (select 1 from jobs j where j.lead_id = l.id)
        and greatest(l.created_at, coalesce((select max((e->>'at')::timestamptz) from jsonb_array_elements(coalesce(l.sched_log, '[]'::jsonb)) e
              where e->>'at' ~ '^\\d{4}-'), l.created_at)) < now() - make_interval(days => $1)
      returning l.id`, [days, note]);
  return rows.length;
}

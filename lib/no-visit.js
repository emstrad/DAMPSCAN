/**
 * A visit that didn't happen (the owner, 24 Dec 2026): nobody home, or no way
 * in. The clock still marks the survey done once its time passes
 * (lib/auto-surveyed.js), so Unbook, Postpone and Not going ahead must take one
 * done with no report as well as one still booked, or it can only be given a
 * new date. Once there is a report the visit did happen, and none of them do.
 */
import { queryOne } from './db.js';

/** SQL: this damp survey can still come off the diary. */
export const CAN_COME_OFF = `(status = 'booked' or (status = 'completed' and site not in ('roofing', 'ac')
  and report_path is null and report_ready_at is null and survey_sent_at is null))`;

/** The words for its history when a visit marked done is being taken back, else ''. Read before the change. */
export async function missedWords(id) {
  const j = await queryOne(`select to_char(job_date, 'Dy DD Mon') as d from jobs where id = $1 and status = 'completed' and ${CAN_COME_OFF}`, [id]);
  return j ? `The visit on ${j.d} didn't happen. ` : '';
}

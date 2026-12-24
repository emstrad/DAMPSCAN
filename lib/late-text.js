/**
 * A booking or move made so late that its text could only arrive once the
 * visit has begun (the owner, 24 Dec 2026): texts rest from 9pm to 9am, so a
 * survey put in at night for 8 the next morning would be told about it at 9.
 * No text goes; the owners get one alert and one to-do to ring them, which
 * closes itself once the visit starts or moves (lib/todo-sweep.js).
 */
import { query, queryOne } from './db.js';
import { startOf } from './portal-view.js';
import { QUIET } from './text-times.js';
import { textTodo } from './text-todos.js';
import { notify } from './notify.js';
import { customer, jobPage } from './alert-words.js';

const london = (d) => d.toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
const hourOf = (d) => Number(d.toLocaleString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hour12: false }));

/** When a staff change's text would really go: two minutes on, or 9am if that is at night. */
export function goesAt(now = new Date()) {
  const at = new Date(now.getTime() + 120000), h = hourOf(at);
  if (process.env.SMS_QUIET_HOURS === 'off' || (h < QUIET.from && h >= QUIET.until)) return at;
  const day = h >= QUIET.from ? london(new Date(at.getTime() + 12 * 3600000)) : london(at);
  return startOf(day, `0${QUIET.until}:00`);
}
/** The visit starts before its text could arrive. */
export const tooLate = (date, time, now = new Date()) => Boolean(date && time) && startOf(date, time) <= goesAt(now);
export const started = (date, time, now = new Date()) => Boolean(date && time) && startOf(date, time) <= now;

const when = (date, time) => `${new Date(date + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })} at ${String(time).slice(0, 5)}`;
const WORDS = 'Ring them now, no text can reach them in time: ';

/** One alert and one to-do to ring them; any text still waiting about the old time is stopped. */
export async function ringInstead(jobId, date, time) {
  await query(`update sms_outbox set status = 'cancelled', error = 'Too late for a text: ring them instead.' where job_id = $1 and kind in ('booked', 'moved') and status = 'waiting'`, [jobId]);
  const j = await queryOne('select id, site, customer_name, customer_postcode from jobs where id = $1', [jobId]);
  const text = `${WORDS}their survey is ${when(date, time)}.`;
  if (await queryOne(`select 1 from todos where job_id = $1 and done_at is null and set_by_name = 'Texts' and text = $2`, [jobId, text])) return;
  await textTodo({ site: j.site, job_id: jobId, lead_id: null }, text, text);
  await notify({ business: j.site, kind: 'ring', ref: Number(jobId), tags: 'telephone_receiver', priority: 4, path: jobPage(j.site, jobId),
    title: 'Ring them now: too late for a text', message: `${customer(j.customer_name, j.customer_postcode)}, survey ${when(date, time)}.` });
}

/** Why one of these to-dos is done now, or null (undefined when it is another kind). */
export function ringDone(text, j) {
  if (!text.startsWith(WORDS)) return undefined;
  const time = String(j.job_time || '').slice(0, 5);
  if (!j.date_set || !time || !text.includes(when(j.job_day, time))) return 'moved since';
  return started(j.job_day, time) ? 'the visit has started' : null;
}

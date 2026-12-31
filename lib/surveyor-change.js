/**
 * Who is going on a survey already booked in, changed after booking (the
 * owner, 30 Dec 2026: a booked survey could be moved, repriced or noted, but
 * nothing changed who surveys it, so the diary and the pay stayed with the
 * first person). One way for the customer card, ChatGPT's set_surveyor and
 * handover_job, all through Scheduling's op surveyor, so both surveyors hear
 * of it once from the usual diary alerts (lib/surveyor-alerts.js).
 *
 * Managers only. The date, time, price, notes, deposit and page link stay as
 * they are, and the customer is not texted: their time has not changed, and
 * their page reads the surveyor's name as it stands. The surveyor's fee
 * belongs to the survey, so it goes to whoever now does it.
 */
import { query, queryOne } from './db.js';
import { record } from './audit.js';
import { customer, day, money } from './alert-words.js';
import { loadStaff, surveyorKeys } from './staff.js';
import { clashFor } from './scheduling.js';
import { surveyMinutes } from './travel-guard.js';
import { holdsNear, bumpOthers } from './pencils.js';
import { syncPay, payOn } from './pay-sync.js';
import { SURVEY_END } from './visit-over.js';
import { SURVEY_SITES } from './survey-brands.js';

const cap = (k) => (k ? k[0].toUpperCase() + k.slice(1) : 'nobody');
const manages = (scope, site) => scope.isAdmin || (scope.levels || {})[site] === 'manage';
const no = (code, error, status = 400) => ({ error, code, status });

/** The surveyor meant, from everyone who can be booked now: their key, or their full name on the staff card. */
async function surveyorFrom(words) {
  const said = String(words || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const keys = surveyorKeys();
  if (keys.includes(said)) return said;
  const rows = said ? await query('select surveyor_key as key from people where active and lower(trim(name)) = $1 and surveyor_key = any($2::text[])', [said, keys]) : [];
  return rows.length === 1 ? rows[0].key : null;
}

/* Everything the change turns on, read once. */
const FACTS = `select j.*, j.job_date::text as day, to_char(j.job_time, 'HH24:MI') as time, (j.date_set and ${SURVEY_END} <= now()) as over,
    (j.payout_frozen_at is not null or j.payout_claimed_at is not null or exists (select 1 from payout_transfers t where t.job_id = j.id)) as paid_out,
    exists (select 1 from job_pay_moves m where m.job_id = j.id and m.removed_at is null) as pay_moved
  from jobs j where j.id = $1`;

/** Why this survey keeps its surveyor, or null. */
function refusal(j) {
  if (['cancelled', 'declined', 'refunded'].includes(j.status)) return no('cancelled', 'This survey is cancelled, so its surveyor stays as it is.');
  if (['completed', 'paid'].includes(j.status) || j.over) return no('done', `The visit has been done, so ${cap(j.surveyor)} stays as the surveyor.`);
  if (j.status !== 'booked' || !j.date_set) return no('not_booked', 'This survey is not booked in yet. Book it in and pick who is going.');
  if (j.paid_out) return no('paid_out', `${cap(j.surveyor)}'s fee for this survey has already been paid out, so the surveyor cannot be changed.`);
  if (j.pay_moved) return no('pay_moved', 'Money has been moved between people on this survey. Take that back first (Who gets what on their card), change the surveyor, then move it again if it is still right.');
  return null;
}

/** Why the new surveyor cannot do that time, or null: their hours, their surveys with the drive, then anyone held for it. */
async function clashOf(j, surveyor) {
  const fit = await clashFor(surveyor, j.day, j.time, j.id, j.customer_postcode, await surveyMinutes({ jobId: j.id }));
  const held = await holdsNear({ kind: 'job', id: j.id, surveyor, date: j.day, time: j.time });
  const names = held.map((h) => `${customer(h.name, h.postcode)} at ${h.time}`).join(' and ');
  return [fit && fit.replace(' Send force to book it anyway.', ''), held.length ? `${cap(surveyor)} is held for ${names}, not confirmed yet.` : null].filter(Boolean).join(' ') || null;
}

export async function changeSurveyor(scope, jobId, { surveyor, force = false } = {}) {
  const j = await queryOne(FACTS, [jobId]);
  if (!j || !SURVEY_SITES.includes(j.site) || !scope.businesses.includes(j.site)) return no('not_found', 'No survey found.', 404);
  if (!manages(scope, j.site)) return no('not_manager', 'Only a manager can change who surveys it.', 403);
  await loadStaff();
  const to = await surveyorFrom(surveyor);
  if (!to) return no('who', `Say who is going: ${surveyorKeys().map(cap).join(', ').replace(/, ([^,]+)$/, ' or $1')}.`);
  const who = customer(j.customer_name, j.customer_postcode);
  const from = j.surveyor;
  if (from === to) return { ok: true, unchanged: true, surveyor: to, said: `${cap(to)} is already the surveyor for ${who}. Nothing was changed.` };
  const stop = refusal(j);
  if (stop) return stop;
  const clash = j.time ? await clashOf(j, to) : null;
  if (clash && force !== true) return { ...no('clash', clash), clash };

  const before = payOn(j);
  /* Only if it is still as it was read: a change or a payout a moment ago wins. The slot they were told is
     filled in when it never was, or the customer would get a booked text for a change that is not theirs.
     An early On my way was the first surveyor's, and so was the job if it had been handed to them. */
  const done = await queryOne(`update jobs set surveyor = $2, on_way_at = null, updated_at = now(),
      surveyor_told = coalesce(surveyor_told, surveyor || '|' || job_date::text || '|' || coalesce(to_char(job_time, 'HH24:MI'), '')),
      assigned_person_id = case when exists (select 1 from people p where p.id = jobs.assigned_person_id and p.surveyor_key <> $2) then null else assigned_person_id end
    where id = $1 and surveyor is not distinct from $3 and status = 'booked' and date_set and job_date = $4::date and job_time is not distinct from $5::time and payout_claimed_at is null
    returning id`, [jobId, to, from, j.day, j.time]);
  if (!done) return no('changed', 'This survey was changed a moment ago. Look at it again, then try once more.', 409);
  await syncPay(jobId);
  /* As with every booking over a hold: that customer goes back to Waiting with a to-do. */
  const bumped = clash ? await bumpOthers({ kind: 'job', id: jobId, surveyor: to, date: j.day, time: j.time, bookedName: j.customer_name }) : [];
  await record({ scope, business: j.site, entity: 'job', entityId: jobId, action: 'surveyor_change', before: { surveyor: from },
    after: { surveyor: to, said: `Surveyor changed from ${cap(from)} to ${cap(to)}${clash ? ', past a clash' : ''}`, group: 'bookings', customer: who } });

  const after = payOn({ ...j, surveyor: to });
  const fee = Number(j.surveyor_fee_pence) || 0;
  const pay = Object.keys({ ...before, ...after }).filter((k) => before[k] || after[k])
    .map((k) => ({ person: cap(k), beforePence: before[k] || 0, afterPence: after[k] || 0 }));
  const when = `${day(j.day)}${j.time ? ' at ' + j.time : ''}`;
  return { ok: true, surveyor: to, was: from, surveyorFeePence: fee, pay, bumped, timeChecked: Boolean(j.time),
    said: [`${cap(to)} now surveys ${who} (was ${cap(from)}), still ${when}.`, fee ? `The ${money(fee)} surveyor's fee goes to ${cap(to)}.` : null,
      j.time ? null : 'No time is set yet, so their hours and other surveys were not checked.',
      bumped.length ? `${bumped.join(' and ')} went back to Waiting, with a to-do to offer another time.` : null,
      /* Nobody down for it until now means the customer was never told it was booked: the usual first text. */
      from ? 'The customer is not texted.' : 'Nobody was down for it before, so the customer gets their booked text if it has not gone already.'].filter(Boolean).join(' ') };
}

/**
 * The inbox sweep stopping is said out loud (the owner, 30 Dec 2026: it failed
 * because the mailbox was not connected, and nobody knew). It runs at about 6am
 * and 3pm London; two hours after each, if it has not finished since, or said
 * it could not, the owners get one alert, once for that run. Hourly.
 */
import { query, queryOne } from './db.js';
import { notify } from './notify.js';
import { SURVEY_BUSINESSES, brandName } from './survey-brands.js';

/* [from this hour, the sweep must have run since this hour] */
const SLOTS = [[17, '14:00'], [8, '05:00']];

export async function sweepAlarm(hour) {
  const slot = SLOTS.find(([from]) => hour >= from);
  if (!slot || hour >= 21) return 0;
  const run = await queryOne(`select ok, said, at >= ((now() at time zone 'Europe/London')::date + $1::time) at time zone 'Europe/London' as fresh from check_runs where name = 'inbox_sweep'`, [slot[1]]);
  if (!run || (run.fresh && run.ok)) return 0;
  const mine = await query(`insert into cron_beats (name, at) values ($1, now()) on conflict (name) do update set at = now()
      where (cron_beats.at at time zone 'Europe/London')::date < (now() at time zone 'Europe/London')::date returning name`, [`sweep_alarm_${slot[0]}`]);
  if (!mine.length) return 0;
  const site = Object.values(SURVEY_BUSINESSES).find((b) => b.main).sites[0];
  await notify({ business: site, kind: 'sweep_alarm', tags: 'warning', priority: 4, path: '/todo.html?area=damp', title: brandName(site),
    message: `Nobody has read the inbox ${slot[0] === 8 ? 'this morning' : 'this afternoon'}: ${run.fresh ? String(run.said || 'the sweep stopped').slice(0, 160) : 'the sweep did not run'}. Look in it yourself today, and check the mailbox is still connected.` });
  return 1;
}

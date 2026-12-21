/**
 * The evening route check: each surveyor's day tomorrow, in order, with the
 * drive between surveys (from home, between each, and home again), sent to
 * their own feed. Anything that will not work is called out: a time too
 * tight for the drive and the survey before it, a hop over 75 minutes, a
 * survey with no time or no postcode, a survey outside the hours they set.
 * The owners hear only about those problems (their "Tomorrow" push is off by
 * their choice).
 */
import { query } from './db.js';
import { push } from './notify.js';
import { notify } from './notify.js';
import { listHours } from './hours-store.js';
import { places, driveMinutes, tidy, SURVEY_MIN } from './travel.js';
import { homeOf } from './homes.js';
import { loadStaff } from './staff.js';
import { topicFor } from './surveyor-alerts.js';
import { pushToSurveyor } from './push.js';
import { accessLine } from './access-info.js';
import { MAX_LEG_MIN } from './best-fit.js';
import { customer, staffBase, page } from './alert-words.js';
import { SURVEY_IN } from './survey-brands.js';

const toMin = (t) => { const [h, m] = String(t).slice(0, 5).split(':').map(Number); return h * 60 + m; };
const fromMin = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export async function routeCheck(date) {
  const jobs = await query(`select j.site, j.surveyor, to_char(j.job_time, 'HH24:MI') as time, j.customer_name as name, j.customer_postcode as postcode,
      coalesce(r.duration_min, 60) + coalesce(j.extra_minutes, 0) as minutes, j.agent_access, j.access_name, j.access_info, a.name as agent_name
      from jobs j left join job_rates r on r.key = j.survey_type left join estate_agents a on a.id = j.estate_agent_id
     where j.site in ${SURVEY_IN} and j.job_date = $1::date and j.date_set and j.status in ('booked', 'completed') and j.surveyor is not null
     order by j.job_time nulls first`, [date]);
  const [hours] = await Promise.all([listHours(null, date, date), loadStaff()]);
  const where = await places(jobs.map((j) => j.postcode));
  const out = [];
  for (const who of [...new Set(jobs.map((j) => j.surveyor))]) {
    const mine = jobs.filter((j) => j.surveyor === who);
    const home = homeOf(who);
    const lines = [], problems = [];
    /* The first survey with a problem names the business the owners' link opens (a surveyor can work for several). */
    let problemSite = null;
    const flag = (j, words) => { problems.push(words); problemSite = problemSite || j.site; };
    let prev = home ? { at: home, end: null, name: 'home' } : null;
    for (const j of mine) {
      const at = where.get(tidy(j.postcode));
      if (!j.time) { flag(j, `${customer(j.name, j.postcode)} has no time yet`); lines.push(`?? ${customer(j.name, j.postcode)}`); continue; }
      if (!at) flag(j, `${customer(j.name, j.postcode)}: postcode not found, drive not known`);
      const drive = prev && prev.at && at ? driveMinutes(prev.at, at) : null;
      if (drive != null) {
        lines.push(`${drive} min drive`);
        if (prev.end != null && drive > MAX_LEG_MIN) flag(j, `${drive} min drive to ${customer(j.name, j.postcode)} is over ${MAX_LEG_MIN}`);
        if (prev.end != null && prev.end + drive > toMin(j.time)) flag(j, `${j.time} ${customer(j.name, j.postcode)} is tight: earliest arrival about ${fromMin(prev.end + drive)}`);
      }
      if (!hours.some((h) => h.surveyor === who && toMin(j.time) >= toMin(h.start) && toMin(j.time) + Number(j.minutes || SURVEY_MIN) <= toMin(h.end))) flag(j, `${j.time} is outside the hours set`);
      /* Getting in (lib/access-info.js): keys to fetch first, and back before the branch wants them. */
      const getIn = accessLine(j, j.agent_name);
      lines.push(`${j.time} ${customer(j.name, j.postcode)}${getIn ? ` (${getIn})` : ''}`);
      const back = j.access_info && j.agent_access === 'agent' ? j.access_info.back : null;
      if (back && toMin(j.time) + Number(j.minutes || SURVEY_MIN) > toMin(back)) flag(j, `${customer(j.name, j.postcode)} ends after ${back}, when the keys are due back`);
      prev = { at, end: toMin(j.time) + Number(j.minutes || SURVEY_MIN), name: j.name };
    }
    if (home && prev && prev.at && prev.end != null) lines.push(`home about ${fromMin(prev.end + driveMinutes(prev.at, home))}`);
    const title = `Tomorrow: ${mine.length} survey${mine.length === 1 ? '' : 's'}${problems.length ? ', check ' + problems.length : ''}`;
    const message = (problems.length ? 'Check: ' + problems.join('; ') + '.\n' : '') + lines.join(' > ');
    /* Claimed first, so a second evening run (or a retry) never sends the day twice. */
    const fresh = await query('insert into route_sent (surveyor, day) values ($1, $2::date) on conflict do nothing returning surveyor', [who, date]);
    if (!fresh.length) { out.push({ surveyor: who, surveys: mine.length, problems, repeat: true }); continue; }
    const topic = topicFor(who);
    const route = page('day.html', mine[0].site);
    await pushToSurveyor(who, { title, message, url: '/staff' + route, tag: `route-${who}` });
    if (topic) await push({ topic, title, message, tags: problems.length ? 'warning' : 'world_map', priority: problems.length ? 4 : 3, click: staffBase() + route });
    if (problems.length) await notify({ business: null, kind: 'diary', ref: null, tags: 'warning', priority: 4, path: page('schedule.html', problemSite),
      title: `Route check: ${who[0].toUpperCase() + who.slice(1)} tomorrow`, message: problems.join('; ') + '.' });
    out.push({ surveyor: who, surveys: mine.length, problems });
  }
  return out;
}

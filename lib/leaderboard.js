/**
 * Scott against Tom, month by month (the owner, 29 Dec 2026: "a fun
 * leaderboard between me and Tom... who's won previous, employee of the
 * month"). A point is a customer someone took ("I've got this", by a tap or
 * by telling their Dot) whose survey was then booked. A Dot's own claims score
 * for nobody. The last person who had them before the booking gets it, within
 * 60 days, once per survey however often it is moved; a survey cancelled
 * before the month ends takes the point back. Finished months are kept as they
 * ended (month_winners) and never worked out again. ATi and DampScan.
 */
import { query, queryOne } from './db.js';
import { notify } from './notify.js';
import { ownerNames } from './owner-names.js';
import { firstName, district } from './alert-words.js';
import { DAMP_GROUP } from './survey-brands.js';

const LIVE = "j.status not in ('cancelled', 'declined', 'refunded')";
const MONTH = "to_char(%s at time zone 'Europe/London', 'YYYY-MM')";
const month = (col) => MONTH.replace('%s', col);

/** A person took a customer: whoever had them before no longer does. */
export async function logTaken(s, person) {
  if (!DAMP_GROUP.includes(s.site) || !(s.leadId || s.jobId)) return;
  await query('insert into claim_log (key, site, lead_id, job_id, person) values ($1, $2, $3, $4, $5)', [s.key, s.site, s.leadId, s.jobId, person]);
}
export const logLetGo = (key, person) => query('update claim_log set let_go_at = now() where key = $1 and person = $2 and let_go_at is null and won_job_id is null', [key, person]);

/* Every survey booked since somebody took its customer, put down to the last one who did. */
async function sync() {
  await query(`with last as (
      select distinct on (j.id) j.id as job_id, j.booked_at, c.id from jobs j
        join claim_log c on c.site = j.site and (c.job_id = j.id or c.lead_id = j.lead_id)
       where j.site = any($1::text[]) and j.date_set and ${LIVE} and c.let_go_at is null and c.taken_at < j.booked_at and c.taken_at > j.booked_at - interval '60 days'
         and not exists (select 1 from claim_log w where w.won_job_id = j.id)
       order by j.id, c.taken_at desc)
    update claim_log c set won_job_id = last.job_id, won_at = last.booked_at from last where c.id = last.id and c.won_job_id is null`, [DAMP_GROUP]);
}

/* Everyone in the race: the owners' own names and whoever manages both damp brands. */
async function players() {
  const rows = await query(`select p.name from people p where p.active and (select count(*) from grants g where g.person_id = p.id and g.level = 'manage' and g.business_slug = any($1::text[])) = $2 order by p.name`, [DAMP_GROUP, DAMP_GROUP.length]);
  return [...new Set([...ownerNames(), ...rows.map((r) => firstName(r.name))])];
}

async function scoresFor(ym) {
  const [won, taken] = await Promise.all([
    query(`select c.person, count(*)::int as n from claim_log c join jobs j on j.id = c.won_job_id where ${LIVE} and ${month('c.won_at')} = $1 group by 1`, [ym]),
    query(`select person, count(distinct key)::int as n from claim_log c where ${month('c.taken_at')} = $1 group by 1`, [ym])]);
  const names = [...new Set([...(await players()), ...won.map((r) => r.person)])];
  const of = (list, p) => (list.find((r) => r.person === p) || { n: 0 }).n;
  return names.map((p) => ({ person: p, booked: of(won, p), taken: of(taken, p) })).sort((a, b) => b.booked - a.booked || a.person.localeCompare(b.person));
}

/* Who is on top: a name, "Draw", or null when nobody has booked anyone. */
export function leader(scores) {
  if (!scores.length || !scores[0].booked) return null;
  return scores.filter((s) => s.booked === scores[0].booked).length > 1 ? 'Draw' : scores[0].person;
}

/** Keeps every finished month with a race in it, once. */
export async function closeMonths() {
  await sync();
  const open = await query(`select distinct m from (select ${month('taken_at')} as m from claim_log union select ${month('won_at')} from claim_log where won_at is not null) x
      where m < ${month('now()')} and not exists (select 1 from month_winners w where w.month = x.m) order by m`);
  for (const { m } of open) {
    const scores = await scoresFor(m);
    await query('insert into month_winners (month, winner, scores) values ($1, $2, $3) on conflict (month) do nothing', [m, leader(scores), JSON.stringify(scores)]);
  }
}

const nice = (ym) => new Date(`${ym}-15T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' });

/** Tells both owners who won, on the first morning it is known (hourly run, 9am to 8pm). */
export async function tellWinner(hour) {
  if (hour < 9 || hour >= 20) return 0;
  await closeMonths();
  const w = await queryOne('update month_winners set told_at = now() where told_at is null and month = (select max(month) from month_winners) returning month, winner, scores');
  if (!w || !w.winner) return 0;
  const line = w.scores.map((s) => `${s.person} ${s.booked}`).join(', ');
  await notify({ business: DAMP_GROUP[0], kind: 'month_winner', tags: 'trophy', priority: 3, path: '/company.html?area=damp#leaderboard',
    title: `Employee of the month: ${w.winner === 'Draw' ? 'a draw' : w.winner}`, message: `${nice(w.month)} booked: ${line}.` });
  return 1;
}

/** This month's race, who booked whom, and every month before it. */
export async function leaderboard() {
  await closeMonths();
  const now = await queryOne(`select ${month('now()')} as ym, (date_trunc('month', now() at time zone 'Europe/London') + interval '1 month')::date - (now() at time zone 'Europe/London')::date as days_left`);
  const [scores, bookings, past] = await Promise.all([scoresFor(now.ym),
    query(`select c.person, c.won_at as at, j.id as job_id, j.site, j.customer_name as name, j.customer_postcode as postcode from claim_log c join jobs j on j.id = c.won_job_id
        where ${LIVE} and ${month('c.won_at')} = $1 order by c.won_at desc limit 200`, [now.ym]),
    query('select month, winner, scores from month_winners where winner is not null order by month desc limit 60')]);
  const wins = {};
  for (const p of past) if (p.winner !== 'Draw') wins[p.winner] = (wins[p.winner] || 0) + 1;
  return { month: now.ym, daysLeft: Number(now.days_left), scores: scores.map((s) => ({ ...s, wins: wins[s.person] || 0 })), leader: leader(scores),
    bookings: bookings.map((b) => ({ person: b.person, at: b.at, jobId: Number(b.job_id), site: b.site, name: firstName(b.name) || 'A customer', district: district(b.postcode) })), past };
}

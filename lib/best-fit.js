/**
 * The best times to offer a customer, worked out the way a good booker would,
 * so the person on the phone reads options out instead of working them out:
 *
 *   1. who is available: each surveyor's hours over the next fortnight
 *   2. who is already near: their booked surveys and holds that day
 *   3. where it fits their day best: the start that adds the least driving
 *      (from and back to their home area, lib/homes.js, at the ends of the day),
 *      snug after the survey before it, never making one drive longer than
 *      MAX_LEG_MIN, so nobody's day becomes two-hour hops
 *
 * Days with someone nearby come first, then days it still fits, then fresh
 * days with nothing booked (once one is booked, later customers nearby fit
 * round it). Several options, at most one per surveyor per day, each with
 * the reason in words. Positions come back too, for the map.
 */
import { query } from './db.js';
import { listHours } from './hours-store.js';
import { pencilTimes } from './pencils.js';
import { places, blocker, driveMinutes, tidy, SURVEY_MIN } from './travel.js';
import { homeOf } from './homes.js';
import { loadStaff } from './staff.js';
import { deadlineDate } from './deadline.js';
import { covers, mayGo } from './patches.js';
import { SURVEY_SITES } from './survey-brands.js';

export const MAX_LEG_MIN = 75;
/* From home to the first survey, or back after the last, a longer run is fine. */
export const MAX_HOME_MIN = 120;
const NEAR_MIN = 40;
/* Tier 0 near work that day, 2 a fresh day, 1 a day out elsewhere: in that order. */
const RANK = { 0: 0, 2: 1, 1: 2 };
const STEP = 15;
const toMin = (t) => { const [h, m] = String(t).slice(0, 5).split(':').map(Number); return h * 60 + m; };
const fromMin = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const addDays = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : '');
const place = (pc) => String(pc || '').trim().split(/\s+/)[0] || 'there';

/* The best start in one surveyor's day for this customer, or null. */
function bestInDay({ here, anchors, windows, where, home, own = SURVEY_MIN }) {
  const drive = (a, b) => (here && a && b ? driveMinutes(a, b) : null);
  let best = null;
  const all = [];
  for (const w of windows) {
    for (let m = Math.ceil(toMin(w.start) / STEP) * STEP; m + own <= toMin(w.end); m += STEP) {
      const time = fromMin(m);
      if (blocker(time, here, anchors, where, own)) continue;
      const before = anchors.filter((a) => a.time && toMin(a.time) < m).sort((a, b) => toMin(b.time) - toMin(a.time))[0];
      const after = anchors.filter((a) => a.time && toMin(a.time) > m).sort((a, b) => toMin(a.time) - toMin(b.time))[0];
      const pa = before && where.get(tidy(before.postcode)), pn = after && where.get(tidy(after.postcode));
      /* No survey before or after: the drive is from or back to home, when known. */
      const inLeg = before ? drive(pa, here) : home ? drive(home, here) : 0;
      const outLeg = after ? drive(here, pn) : home ? drive(here, home) : 0;
      if ((inLeg ?? 0) > (before ? MAX_LEG_MIN : MAX_HOME_MIN) || (outLeg ?? 0) > (after ? MAX_LEG_MIN : MAX_HOME_MIN)) continue;
      const from0 = before ? pa : home, to0 = after ? pn : home;
      const added = (inLeg ?? 60) + (outLeg ?? (after ? 60 : 0)) - (from0 && to0 && (before || after) ? driveMinutes(from0, to0) : 0);
      /* Snug: little idle time between the survey before (plus the drive) and this one. */
      const idle = before ? m - (toMin(before.time) + (Number(before.minutes) || SURVEY_MIN) + (inLeg ?? 60)) : 0;
      const score = added + idle / 4;
      const fit = { time, added: Math.max(0, added), score, before, after, inLeg, outLeg };
      if (m % 60 === 0) all.push(fit);
      if (!best || score < best.score) best = fit;
    }
  }
  /* Every on-the-hour start that works, for a customer picking their own time. */
  if (best) best.all = all;
  return best;
}

/*
 * Options: fromDays (staff 1, the website two days' notice), keep, freshMax,
 * and lateOk (staff see times after a buyer's deadline, marked and last; the
 * website never offers them).
 */
export async function bestFits(cards, sites, today, { days = 14, keep = 5, fromDays = 1, freshMax = 3, lateOk = true, exceptJob = null } = {}) {
  const from = addDays(today, fromDays);
  const to = addDays(today, days);
  await loadStaff();
  const [hours, jobs, held] = await Promise.all([
    listHours(null, from, to),
    query(`select surveyor, job_date::text as date, to_char(job_time, 'HH24:MI') as time, customer_postcode as postcode, coalesce(customer_name, 'a survey') as name,
             coalesce((select r.duration_min from job_rates r where r.key = jobs.survey_type), 60) + coalesce(jobs.extra_minutes, 0) as minutes
             from jobs where job_date between $1::date and $2::date and date_set and status in ('booked', 'completed') and surveyor is not null
               and id <> coalesce($3::bigint, 0)`, [from, to, exceptJob]),
    /* Holds for every business: a surveyor shared between businesses has one diary (the audit, 21 Dec 2026). */
    pencilTimes(SURVEY_SITES, from, to)
  ]);
  const work = [...jobs, ...held.map((p) => ({ ...p, name: 'a hold' }))];
  const where = await places([...cards.map((c) => c.postcode), ...work.map((j) => j.postcode)]);
  const days2 = [...new Set(hours.map((h) => h.surveyor + '|' + h.date))];
  const out = new Map();
  for (const c of cards) {
    const here = where.get(tidy(c.postcode)) || null;
    const by = c.deadline ? deadlineDate(c.deadline, today) : null;
    const options = [];
    for (const key of days2) {
      const [surveyor, date] = key.split('|');
      /* A survey company's own customers are only its own surveyors' (lib/patches.js). */
      if (!mayGo(surveyor, c.postcode, sites)) continue;
      const windows = hours.filter((h) => h.surveyor === surveyor && h.date === date);
      const anchors = work.filter((j) => j.surveyor === surveyor && j.date === date);
      const late = Boolean(by && date > by);
      if (late && !lateOk) continue;
      /* A survey the customer chose may be longer than the usual hour. */
      const fit = bestInDay({ here, anchors, windows, where, home: homeOf(surveyor), own: Number(c.minutes) || SURVEY_MIN });
      if (!fit) continue;
      const nearest = anchors.map((a) => ({ a, m: here && where.get(tidy(a.postcode)) ? driveMinutes(here, where.get(tidy(a.postcode))) : null }))
        .filter((x) => x.m != null).sort((x, y) => x.m - y.m)[0];
      const tier = !anchors.length ? 2 : nearest && nearest.m <= NEAR_MIN ? 0 : 1;
      const why = !here ? 'Postcode not found, so distance is not known'
        : tier === 2 ? `Fresh day for ${cap(surveyor)}, nothing else booked yet${homeOf(surveyor) && fit.inLeg != null ? `; about ${fit.inLeg} min from home (${homeOf(surveyor).area})` : ''}`
        : `${cap(surveyor)} is at ${nearest ? nearest.a.name + ' in ' + place(nearest.a.postcode) + ', ' + nearest.m + ' min away' : 'other surveys'} that day; adds about ${fit.added} min driving`;
      const outside = !covers(surveyor, c.postcode);
      options.push({ date, time: fit.time, surveyor, tier, starts: fit.all.map((x) => ({ time: x.time, score: x.score })), late, why: (late ? `After their deadline (${c.deadline}). ` : '') + why + (outside ? '. Outside their usual patch' : ''), near: nearest && tier < 2 ? { minutes: nearest.m, name: nearest.a.name, postcode: nearest.a.postcode, time: nearest.a.time } : null,
        added: fit.added, patch: !outside, score: (late ? 100000 : 0) + (outside ? 30000 : 0) + RANK[tier] * 10000 + fit.added + (Date.parse(date) - Date.parse(from)) / 86400000 * 2 });
    }
    /* Near work first, then a fresh day, then a day already out elsewhere (the
       owner's review, 18 Nov 2026: Tom 70 min away was offered for West Malling
       above Ben, free and 20 min from home); the patch surveyor before anyone
       outside it; after a buyer's deadline last. Fresh days, at most three (the card offers three). */
    options.sort((a, b) => a.score - b.score);
    let fresh = 0;
    const best = options.filter((o) => o.tier !== 2 || o.late || (fresh += 1) <= freshMax).slice(0, keep).map(({ score, ...o }) => o);
    out.set(c.kind + ':' + c.id, { at: here, best });
  }
  return { fits: out, where };
}

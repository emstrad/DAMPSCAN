/**
 * Where the business is now, worked out live (the owner, 21 Dec 2026: the assistants must "understand where we
 * are now" and drive the plan themselves). Facts only, per survey brand: surveys a week over the last four full
 * weeks, booked ahead, enquiries this week, and whether a surveyor with hours covers its patch. The plan and its
 * targets live in the brain's documents (owners' words, never in the public code); the assistant reads both and
 * compares. No customer is named and no money is given, so a surveyor's assistant may read it too.
 */
import { query } from './db.js';
import { SURVEY_SITES, SURVEY_BRANDS, businessOf } from './survey-brands.js';
import { londonToday } from './pipeline.js';
import { listHours } from './hours-store.js';
import { loadStaff, surveyorKeys, patchesOf } from './staff.js';

const plusDays = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
/** The Monday of the week holding day d (London dates as YYYY-MM-DD). */
const mondayOf = (d) => plusDays(d, -((new Date(d + 'T12:00:00Z').getUTCDay() + 6) % 7));

export async function whereWeAre(today = londonToday()) {
  const thisMonday = mondayOf(today);
  const from = plusDays(thisMonday, -28);
  const [done, ahead, enquiries, hours] = await Promise.all([
    query(`select site, count(*)::int as n from jobs where site = any($1::text[]) and date_set and status not in ('cancelled', 'declined')
             and job_date >= $2::date and job_date < $3::date group by site`, [SURVEY_SITES, from, thisMonday]),
    query(`select site, count(*)::int as n from jobs where site = any($1::text[]) and date_set and status = 'booked'
             and job_date >= $2::date and job_date <= $3::date group by site`, [SURVEY_SITES, today, plusDays(today, 13)]),
    query(`select site, count(*)::int as n from leads where site = any($1::text[]) and stage = 'complete'
             and coalesce(closed_reason, '') not ilike 'duplicate%' and created_at >= $2::date group by site`, [SURVEY_SITES, plusDays(today, -6)]),
    listHours(null, today, plusDays(today, 13)),
    loadStaff()
  ]);
  const by = (rows) => new Map(rows.map((r) => [r.site, r.n]));
  const [d, a, e] = [by(done), by(ahead), by(enquiries)];
  const withHours = new Set(hours.map((h) => h.surveyor));
  const towns = SURVEY_SITES.map((site) => {
    const brand = SURVEY_BRANDS[site];
    const who = surveyorKeys().filter((k) => patchesOf(k).includes(brand.patch));
    return {
      site, brand: brand.name, business: businessOf(site), patch: brand.patch,
      surveysPerWeek: Math.round(((d.get(site) || 0) / 4) * 10) / 10,
      bookedNext14Days: a.get(site) || 0,
      enquiriesLast7Days: e.get(site) || 0,
      surveyors: who.length,
      surveyorsWithHours: who.filter((k) => withHours.has(k)).length,
      covered: who.some((k) => withHours.has(k))
    };
  });
  const total = Math.round(towns.reduce((s, t) => s + t.surveysPerWeek, 0) * 10) / 10;
  return { asOf: today, weeksCounted: `${from} to ${plusDays(thisMonday, -1)}`, surveysPerWeek: total, towns,
    uncovered: towns.filter((t) => !t.covered).map((t) => t.brand) };
}

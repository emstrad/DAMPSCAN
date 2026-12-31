/**
 * GET /api/cron/evening
 *
 * The evening run, on the schedule in vercel.json (17:00 London all year,
 * and the plan may start it any time in that hour).
 * Tells each business what is booked for tomorrow, while there is still time
 * to ring a customer or load the van, and catches any half-finished forms
 * from the day. Both are stamped, so a second run sends nothing. It also
 * fetches the week's forecast for Verge's booked roofs (lib/weather.js).
 */
import { json, requireMethod } from '../../http.js';
import { requireCron } from '../../cron-guard.js';
import { rightHour } from './london-hour.js';
import { alertDiary, alertPartials } from '../../daily-alerts.js';
import { warmRoofing } from '../../weather.js';
import { alertLateReports } from '../../report-late.js';
import { runCompetitorWatch } from '../../competitors.js';
import { routeCheck } from '../../route-check.js';
import { londonToday } from '../../pipeline.js';
import { roundUp } from '../../end-of-day.js';

const addDays = (iso, n) => new Date(Date.parse(iso + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);

export const config = { runtime: 'nodejs' };

import { beat } from '../../heartbeat.js';
import { logRun, counted } from '../../run-log.js';

export default async function handler(req, res) {
  if (!requireMethod(req, res, 'GET')) return;
  if (!requireCron(req, res)) return;
  /* Scheduled at two UTC hours; only the one on London's 17 o'clock hour runs (./london-hour.js). */
  if (!rightHour(req, 17)) return json(res, 200, { ok: true, skipped: 'not this hour in London' });
  try {
    /* The owners turned the "Tomorrow" push off; EVENING_DIARY=on brings it back. */
    const tomorrow = process.env.EVENING_DIARY === 'on' ? await alertDiary(1) : 'off';
    const partials = await alertPartials().catch((err) => ({ error: err.message }));
    /* The roofing forecast, fetched now so tomorrow's week board is instant. */
    const weather = await warmRoofing().catch((err) => ({ error: err.message }));
    const reports = await alertLateReports().catch((err) => ({ error: err.message }));
    /* Monthly: it does nothing until 28 days have passed since the last look. */
    const competitors = await runCompetitorWatch().catch((err) => ({ error: err.message }));
    /* Each surveyor's day tomorrow, drive by drive. Customers get a morning text instead (lib/texts.js, the owners' choice). */
    const day = addDays(londonToday(), 1);
    const route = await routeCheck(day).catch((err) => ({ error: err.message }));
    /* The 5pm round-up, should the every-minute run be off; whichever comes first sends it. */
    await roundUp().catch((err) => console.error('5pm round-up failed:', err.message));
    await beat('evening').catch(() => {});
    const checked = Array.isArray(route) ? route : [], tight = checked.filter((r) => (r.problems || []).length).length;
    await logRun('evening', route && route.error ? 'The route check failed' : checked.length ? `${counted([[checked.length, 'surveyor told about tomorrow', 'surveyors told about tomorrow']])}${tight ? `, ${tight} to check` : ''}` : 'No surveys tomorrow', { ok: !(route && route.error) });
    json(res, 200, { ok: true, tomorrow, partials, weather, reports, competitors, route });
  } catch (err) {
    console.error('evening run failed:', err.message);
    json(res, 500, { ok: false, error: 'evening_failed' });
  }
}

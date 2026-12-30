/**
 * GET /api/cron/texts
 *
 * Sends every customer text whose two minutes are up (lib/texts.js flushDue).
 * A staff change holds its text two minutes so Undo can stop it, and nothing
 * sends it after that unless someone is still on a staff page, another request
 * comes in, or the hourly run goes: UAT (15 Nov 2026) found a booked text
 * sitting there. This is cheap, so an outside scheduler (cron-job.org) calls it
 * every minute with CRON_SECRET; quiet hours still hold texts till 9. From
 * 8:15 it also sends the morning text for a survey starting 9:00 to 9:59.
 * From 9pm to 8:15 it answers without touching the database.
 */
import { json, requireMethod } from '../../http.js';
import { requireCron } from '../../cron-guard.js';
import { flushDue, morningTexts, isEarly } from '../../texts.js';
import { agentAlerts } from '../../agent-alerts.js';
import { isNight } from '../../text-times.js';
import { beat } from '../../heartbeat.js';
import { markSurveyed } from '../../auto-surveyed.js';
import { sweepLeft } from '../../form-outcome.js';
import { roundUp } from '../../end-of-day.js';
import { wakeClaude } from '../../wake-claude.js';

export const config = { runtime: 'nodejs' };

export default async function handler(req, res) {
  if (!requireMethod(req, res, 'GET')) return;
  if (!requireCron(req, res)) return;
  /* Overnight nothing can go, so the database is left asleep (lib/text-times.js NIGHT). */
  if (process.env.SMS_QUIET_HOURS !== 'off' && isNight()) return json(res, 200, { ok: true, sent: 0, resting: true });
  if (isEarly()) await morningTexts(undefined, { early: true }).catch((err) => console.error('early morning texts failed:', err.message));
  const sent = await flushDue({ limit: 20 }).catch((err) => { console.error('text flush failed:', err.message); return -1; });
  await markSurveyed().catch((err) => console.error('auto surveyed failed:', err.message));
  /* Saw the booking form's times and picked none: the team told, once (lib/form-outcome.js). */
  await sweepLeft().catch((err) => console.error('form outcome sweep failed:', err.message));
  /* An agent who ticked texts hears of a time booked or a report ready (lib/agent-alerts.js), 9am to 9pm. */
  await agentAlerts().catch((err) => console.error('agent texts failed:', err.message));
  /* From 5pm, once a day: who has been contacted, who has not and who has each one (lib/end-of-day.js). */
  await roundUp().catch((err) => console.error('5pm round-up failed:', err.message));
  /* A board post for Claude Code starts a run (lib/wake-claude.js). */
  await wakeClaude().catch((err) => console.error('waking Claude failed:', err.message));
  await beat('texts').catch(() => {});
  return json(res, sent < 0 ? 500 : 200, { ok: sent >= 0, sent });
}

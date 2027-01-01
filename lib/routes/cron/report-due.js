/**
 * GET /api/cron/report-due
 *
 * Rings for survey reports past their 24 hours (lib/report-late.js). The
 * hosting plan runs its own schedules once a day, so this is called hourly
 * by the GitHub workflow report-due.yml; the morning and evening runs call
 * the same check too, in case that is not set up.
 *
 * The same hourly run chases pencilled times with no yes after 48 hours
 * (lib/pencils.js) and scans the inbox for the Scheduling board
 * (lib/mail-scan.js), and nudges enquiries nobody has touched in two hours
 * (lib/enquiry-nudge.js). Each runs on its own, so one failing never stops the others.
 * It also pulls the bank feed, so a transfer shows on the customer's page
 * within the hour, and runs the money checks (lib/money-todos.js).
 */
import { queueReminders } from '../../text-nudges.js';
import { json, requireMethod } from '../../http.js';
import { requireCron } from '../../cron-guard.js';
import { alertLateReports } from '../../report-late.js';
import { expirePencils } from '../../pencils.js';
import { scanMail } from '../../mail-scan.js';
import { nudgeUntouched } from '../../enquiry-nudge.js';
import { cardPartials } from '../../partial-cards.js';
import { morningTexts, flushDue, MORNING_HOUR, MORNING_UNTIL } from '../../texts.js';
import { beat } from '../../heartbeat.js';
import { logRun, counted } from '../../run-log.js';
import { queryOne } from '../../db.js';
import { markSurveyed } from '../../auto-surveyed.js';
import { syncFeeds } from '../../bank/revolut.js';
import { moneyChecks } from '../../money-todos.js';
import { sweepSystemTodos } from '../../todo-sweep.js';
import { settleInbox } from '../../inbox-list.js';
import { settleSuggestions } from '../../suggested-survey.js';
import { sweepOrders } from '../../revolut-pay.js';
import { stripeCheck } from '../../stripe-check.js';
import { checkAreas } from '../../area-findings.js';
import { syncPay } from '../../pay-sync.js';
import { runPayouts } from '../../payouts.js';
import { autoCold } from '../../auto-cold.js';
import { autoLogos } from '../../agent-logo.js';
import { keepStates } from '../../next-up.js';
import { tellWinner } from '../../leaderboard.js';
import { sweepAlarm } from '../../sweep-alarm.js';
import { seoRun } from '../../seo.js';
import { measureChanges } from '../../seo-changes.js';

export const config = { runtime: 'nodejs' };

export default async function handler(req, res) {
  if (!requireMethod(req, res, 'GET')) return;
  if (!requireCron(req, res)) return;
  const run = (name, fn) => fn().catch((err) => { console.error(`${name} failed:`, err.message); return { failed: true }; });
  /* The inbox scan first, so an email just answered is not nudged as untouched. */
  const mail = await run('mail scan', () => scanMail());
  /* The bank before the money checks and texts, so a transfer just in counts. */
  const bank = await run('bank feed', () => syncFeeds());
  /* Card payments whose notice never came, then the money checks. */
  const cards = await run('card payments', () => sweepOrders());
  const money = await run('money checks', () => moneyChecks());
  /* Every card payment of the week beside its survey, to the penny (lib/stripe-check.js). */
  const cardCheck = await run('card check', () => stripeCheck());
  await run('pay sync', () => syncPay());
  /* BH surveys paid in full: each person's share to their own Stripe account (lib/payouts.js). */
  await run('payouts', () => runPayouts());
  /* An area page with three surveys' findings tells the owners once (lib/area-findings.js). */
  await run('area findings', async () => ({ told: await checkAreas() }));
  /* Agents' logos looked for by themselves, from their email's domain (lib/agent-logo.js). */
  await run('agent logos', async () => ({ found: await autoLogos() }));
  await run('to-dos done', async () => ({ closed: await sweepSystemTodos() }));
  /* Anyone answered since leaves the one inbox list (lib/inbox-list.js). */
  await run('inbox list', async () => ({ settled: await settleInbox() }));
  /* A suggested survey that what was found no longer gives comes off the card (lib/suggested-survey.js). */
  await run('suggested surveys', async () => ({ off: await settleSuggestions() }));
  /* Enquiries with nothing for 14 days fold into Gone cold (lib/auto-cold.js). */
  const cold = await run('auto cold', async () => ({ moved: await autoCold() }));
  const surveyed = await run('auto surveyed', async () => ({ marked: await markSurveyed() }));
  /* What's next for ChatGPT and Claude (customer_state), for each survey business, even when nobody opened the page. */
  await run('customer state', () => keepStates());
  const [reports, pencils, nudges, partials] = await Promise.all([run('report-due', alertLateReports), run('pencils', async () => ({ lapsed: await expirePencils() })), run('nudges', () => nudgeUntouched()), run('partials', async () => ({ carded: await cardPartials() }))]);
  /* Any step failing turns the hourly workflow red, so it is seen, after every step has had its turn. */
  /* Customer texts: the morning ones from 9 London time, and anything whose two minutes are up. */
  const hour = Number(new Date().toLocaleString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hour12: false }));
  /* A finished month's winner, told once in the morning (lib/leaderboard.js). */
  await run('leaderboard', () => tellWinner(hour));
  /* The inbox sweep not having run is said once (lib/sweep-alarm.js). */
  await run('sweep alarm', () => sweepAlarm(hour));
  const texts = await run('texts', async () => ({ morning: hour >= MORNING_HOUR && hour < MORNING_UNTIL ? await morningTexts() : 0,
    reminders: await queueReminders({ hour }), sent: await flushDue({ limit: 50 }) }));
  /* Google's search figures once a day and a few pages checked, last so nothing waits on Google (lib/seo.js). */
  await run('seo', () => seoRun());
  await run('seo results', () => measureChanges());
  await beat('hourly').catch(() => {});
  const failed = Object.entries({ mail, bank, cards, money, cardCheck, cold, surveyed, reports, pencils, nudges, partials, texts }).filter(([, v]) => v && v.failed).map(([k]) => k);
  /* The run sheet: a line only when something was done, or a step failed (lib/run-sheet.js). */
  const did = counted([[surveyed.marked, 'survey marked done', 'surveys marked done'], [cold.moved, 'quiet enquiry moved to Gone cold', 'quiet enquiries moved to Gone cold'], [reports.sent, 'late report flagged', 'late reports flagged'], [nudges.nudged, 'enquiry nobody had touched', 'enquiries nobody had touched'],
    [pencils.lapsed, 'held time chased', 'held times chased'], [partials.carded, 'half-finished form made a card', 'half-finished forms made cards'], [texts.reminders, 'reminder text', 'reminder texts']]);
  if (failed.length || did) await logRun('hourly', failed.length ? `These steps failed: ${failed.join(', ')}` : did, { ok: !failed.length });
  if (hour === MORNING_HOUR) {
    const sent = await queryOne("select count(*)::int as n from sms_outbox where kind like 'today%' and status in ('waiting', 'sent', 'delivered') and created_at > now() - interval '3 hours'").catch(() => null);
    await logRun('morning_texts', sent && sent.n ? `${sent.n} customer${sent.n === 1 ? '' : 's'} texted` : 'Nobody to text today');
  }
  if (failed.length) return json(res, 500, { ok: false, error: 'report_due_failed', failed, reports, pencils, mail, nudges, partials });
  json(res, 200, { ok: true, ...reports, pencils, mail, bank, cards, money, cardCheck, cold, surveyed, nudges, partials, texts });
}

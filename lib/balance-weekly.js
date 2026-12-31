/**
 * The balance chased by itself each week (the owner, 31 Dec 2026: Tom was
 * sending five by hand). A week after the last word about the balance (report
 * ready, the 3 day reminder or one sent by hand), three times at most, in the
 * hourly run's daytime. An hour on the Texts page first, where Stop ends them
 * for that survey for good (undoing one sent by hand does not).
 *
 * Never while a person should be dealing with it: a question on their page not
 * answered, a follow-up date still to come on their card, money given back, a
 * survey settled at what came in, a report held or sent with no text, or a
 * balance text that did not arrive.
 */
import { query } from './db.js';
import { queueText } from './texts.js';
import { moneyCols } from './money-sql.js';
import { moneyOf } from './portal-view.js';
import { askOf } from './page-asks.js';
import { SURVEY_IN } from './survey-brands.js';

const EVERY_DAYS = 7, MOST = 3, WAIT_MS = 3600000;
const KINDS = `('ready', 'balance_reminder', 'balance_hand')`;
const iso = (d) => (d instanceof Date ? d.toLocaleDateString('en-CA') : String(d).slice(0, 10));
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });

/** Why this survey is a person's to chase, or null. Asked as it is queued and again as it goes. */
export function holdOff(j) {
  if (j.settled_pence != null) return 'Settled at what came in.';
  const ask = askOf({ ...j, move_request: null });
  if (ask) return 'They are waiting on a reply from us.';
  if (j.next_contact_on && iso(j.next_contact_on) > today()) return 'A follow-up date is set on their card.';
  return null;
}

/** Queues this week's. Returns how many. */
export async function queueWeekly() {
  const rows = await query(`select j.id, j.site, j.sched_log, j.next_contact_on::text as next_contact_on, j.settled_pence, ${moneyCols('j')},
      (select count(*) from sms_outbox o where o.job_id = j.id and o.kind = 'balance_reminder' and o.payload->>'weekly' = 'true' and o.status <> 'cancelled')::int as weekly
    from jobs j where j.site in ${SURVEY_IN} and j.status not in ('cancelled', 'declined', 'refunded') and j.paid_at is null
      and not coalesce(j.report_held, false) and not coalesce(j.report_quiet, false) and not coalesce(j.texts_off, false)
      and (j.survey_sent_at is not null or j.report_ready_at is not null)
      and exists (select 1 from sms_outbox o where o.job_id = j.id and o.kind = 'ready' and o.status = 'sent')
      and exists (select 1 from sms_outbox o where o.job_id = j.id and o.kind in ('balance_reminder', 'balance_hand') and o.status = 'sent')
      and not exists (select 1 from sms_outbox o where o.job_id = j.id and o.kind in ${KINDS} and (o.status in ('waiting', 'sending', 'failed') or o.delivery in ('failed', 'undelivered')
        or (o.status = 'sent' and o.sent_at > now() - make_interval(days => $1)) or (o.kind = 'balance_reminder' and o.status = 'cancelled' and o.error like 'Stopped by%')))`, [EVERY_DAYS]);
  let n = 0;
  for (const j of rows) {
    const m = moneyOf(j);
    if (j.weekly >= MOST || m.refundedPence || m.balancePence <= 0 || holdOff(j)) continue;
    if (await queueText({ kind: 'balance_reminder', site: j.site, jobId: j.id, key: 'weekly ' + (j.weekly + 1), delayMs: WAIT_MS, payload: { weekly: true } })) n += 1;
  }
  return n;
}

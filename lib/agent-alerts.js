/**
 * Texts to an estate agent, only when they tick it on their own page (the owner,
 * 17 Dec 2026: an agent chooses to hear, by text, when a time is booked and when a
 * report is ready; email waits until there is a way to send it). Nothing else ever
 * goes to an agent by itself, and never their customer's money or report.
 *
 * Worked out from the facts, not hooked into each way of booking: every few
 * minutes (the every-minute texts call) each survey of an agent who ticked it is
 * checked against what it last told them (jobs.agent_told_time, agent_told_report),
 * so a booking by Scheduling, the website, ChatGPT or the tenant's link all count,
 * each once. Not between 9pm and 9am: it waits. Ticking the box counts what is
 * already there as told, so the past is never texted.
 */
import { query } from './db.js';
import { twilioSend } from './sms.js';
import { mobileFor } from './messages.js';
import { AGENT_SITES } from './agent-referrals.js';
import { DAMP_BRANDS } from './survey-messages.js';
import { sameNumber, agencyIsCustomer } from './agency-customer.js';
import { SURVEY_IN, textFromKeys } from './survey-brands.js';

/* The customers' texts switch (lib/texts.js textsLive): off, nothing goes, though what would have gone counts as told. */
const live = () => process.env.SMS_AUTO === 'on' && Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN);
const FROM = textFromKeys();
const MINE = 'a.id = coalesce(j.estate_agent_id, l.estate_agent_id, l.referred_by)';
const SLOT = "j.job_date::text || ' ' || coalesce(to_char(j.job_time, 'HH24:MI'), '')";
const REPORTED = '(j.report_ready_at is not null or j.survey_sent_at is not null) and not coalesce(j.report_held, false)';

/** Their choice, as their page shows it. */
export const notifyOf = (a) => ({ texts: Boolean(a.notify_texts), phone: a.notify_phone || a.phone || '' });

/** Ticks or unticks texts; a mobile is needed to tick. What is already booked or reported counts as told. */
export async function setNotify(a, { texts, phone }) {
  const on = Boolean(texts);
  const mobile = mobileFor(phone);
  if (on && !mobile) return { error: 'mobile' };
  await query('update estate_agents set notify_texts = $2, notify_phone = coalesce($3, notify_phone) where id = $1',
    [a.id, on, mobile ? '0' + mobile.slice(2) : null]);
  if (on) {
    await query(`update jobs j set agent_told_time = case when j.date_set then ${SLOT} else j.agent_told_time end,
        agent_told_report = j.agent_told_report or (${REPORTED})
       from leads l where l.id = j.lead_id and $1 = coalesce(j.estate_agent_id, l.estate_agent_id, l.referred_by)`, [a.id]);
    await query(`update jobs j set agent_told_time = case when j.date_set then ${SLOT} else j.agent_told_time end,
        agent_told_report = j.agent_told_report or (${REPORTED}) where j.lead_id is null and j.estate_agent_id = $1`, [a.id]);
  }
  return { ok: true, texts: on };
}

const day = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
const line1 = (r) => String(r.address || r.customer_postcode || 'your property').split(',')[0].trim();
const hourNow = (now) => Number(new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Europe/London' }).format(now));

/** The words of one text: a time booked (or moved), or a report ready. */
export function agentWords(r, what) {
  const brand = (DAMP_BRANDS[r.site] || {}).name || 'Damp survey';
  const page = `${AGENT_SITES[r.site]}/a/${r.portal_token}#job-${r.id}`;
  if (what === 'time') {
    const who = r.surveyor ? ` with ${r.surveyor[0].toUpperCase()}${r.surveyor.slice(1)}` : '';
    return `${brand}: ${line1(r)} is ${r.agent_told_time ? 'now booked for' : 'booked for'} ${day(r.day)}${r.hhmm ? ` at ${r.hhmm}` : ''}${who}. Your page: ${page}`;
  }
  return `${brand}: the report for ${line1(r)} is ready. ${r.paid ? 'It is on your page' : 'It opens on your page once paid in full'}: ${page}`;
}

/* A free check answered, corrected, or needing a clearer copy (lib/check-answers.js), once each. */
async function checkTexts(sendImpl) {
  const rows = await query(`select c.id, c.site, c.address, c.status, cardinality(c.files) as n, jsonb_array_length(c.earlier) as fixed, a.notify_phone, a.portal_token
      from agent_checks c join estate_agents a on a.id = c.agent_id where not c.told_agent and c.status in ('answered', 'need') and a.notify_texts and a.notify_phone is not null order by c.id limit 20`);
  let went = 0;
  for (const r of rows) {
    await query('update agent_checks set told_agent = true where id = $1', [r.id]);
    if (!live()) { went++; continue; }
    const what = r.status === 'need' ? 'we couldn\'t read part of the survey you sent' : r.fixed ? 'we\'ve corrected your free check' : 'your free check is ready';
    const body = `${(DAMP_BRANDS[r.site] || {}).name || 'Damp survey'}: ${what}${r.address ? ` for ${r.address}` : ''}. Your page: ${AGENT_SITES[r.site]}/a/${r.portal_token}#check-${r.id}`;
    try { if ((await sendImpl({ to: process.env.SMS_TEST_TO || r.notify_phone, body, from: process.env[FROM[r.site]] || null })).sent) went++; } catch (err) { console.warn('agent check text failed:', err.message); }
  }
  return went;
}

/** Sends what is due. Returns how many went (or were counted as told while texts are off). */
export async function agentAlerts({ now = new Date(), sendImpl = twilioSend } = {}) {
  const h = hourNow(now);
  if (h < 9 || h >= 21) return 0;
  const rows = await query(
    `select j.id, j.site, j.customer_postcode, coalesce(j.customer_address, concat_ws(', ', l.address_line1, l.town)) as address,
            j.job_date::text as day, to_char(j.job_time, 'HH24:MI') as hhmm, j.surveyor, j.agent_told_time, j.agent_told_report,
            j.paid_at is not null as paid, ${SLOT} as slot,
            (j.date_set and not coalesce(j.awaiting_agent, false) and j.job_date >= current_date and coalesce(j.agent_told_time, '') <> ${SLOT}) as time_due,
            (not j.agent_told_report and ${REPORTED}) as report_due, a.notify_phone, a.portal_token,
            j.customer_phone, j.customer_email, a.email as agent_email, a.website as agent_site
       from jobs j left join leads l on l.id = j.lead_id join estate_agents a on ${MINE}
      where a.notify_texts and a.notify_phone is not null and a.portal_token is not null and j.site in ${SURVEY_IN}
        and j.status not in ('cancelled', 'declined')
        and ((j.date_set and not coalesce(j.awaiting_agent, false) and j.job_date >= current_date and coalesce(j.agent_told_time, '') <> ${SLOT})
          or (not j.agent_told_report and ${REPORTED}))
      order by j.id limit 20`);
  let went = await checkTexts(sendImpl);
  for (const r of rows) {
    for (const what of ['time', 'report']) {
      if (!(what === 'time' ? r.time_due : r.report_due)) continue;
      /* Marked first, so a slow send never texts twice. */
      if (what === 'time') await query('update jobs set agent_told_time = $2 where id = $1', [r.id, r.slot]);
      else await query('update jobs set agent_told_report = true where id = $1', [r.id]);
      /* The agency is the customer on this one: their own customer texts already tell this number. */
      if (sameNumber(r.notify_phone, r.customer_phone) && agencyIsCustomer({ customerEmail: r.customer_email, agentEmail: r.agent_email, agentSite: r.agent_site })) continue;
      if (!live()) { went++; continue; }
      const to = process.env.SMS_TEST_TO || r.notify_phone;
      try { if ((await sendImpl({ to, body: agentWords(r, what), from: process.env[FROM[r.site]] || null })).sent) went++; }
      catch (err) { console.warn('agent text failed:', err.message); }
    }
  }
  return went;
}

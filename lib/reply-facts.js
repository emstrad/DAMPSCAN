/**
 * Everything a reply to one customer is checked against (lib/reply-check.js),
 * read fresh from our own records each time: their card, its money, their
 * booking, how we get in, their page, whether a to-do is open, and the real
 * free times for their postcode from the engine the website picker uses.
 */
import { queryOne } from './db.js';
import { SURVEY_BRANDS } from './survey-brands.js';
import { moneyOf } from './portal-view.js';
import { dayTimes } from './web-booking.js';
import { surveyMinutes } from './travel-guard.js';
import { loadStaff } from './staff.js';
import { londonToday } from './pipeline.js';

export const MAILBOXES = Object.values(SURVEY_BRANDS).map((b) => b.mailbox).filter(Boolean);
const low = (v) => String(v || '').trim().toLowerCase();

const JOB = `select j.*, j.job_date::text as job_day, l.email as lead_email, l.phone as lead_phone, l.address_line1, l.postcode as lead_postcode, a.email as agent_email, a.phone as agent_phone,
    coalesce((select sum(p.amount_pence) from job_payments p where p.job_id = j.id and p.label <> 'refund'), 0)
    + coalesce((select sum(b.amount_pence) from bank_transactions b where b.job_id = j.id and b.amount_pence > 0), 0) as paid_pence,
    coalesce((select -sum(p.amount_pence) from job_payments p where p.job_id = j.id and p.label = 'refund'), 0) as refunded_pence
  from jobs j left join leads l on l.id = j.lead_id left join estate_agents a on a.id = coalesce(j.estate_agent_id, l.estate_agent_id) where j.id = $1`;
const LEAD = `select l.*, a.email as agent_email, a.phone as agent_phone from leads l left join estate_agents a on a.id = l.estate_agent_id where l.id = $1`;

/** The facts for a card. live false leaves the diary alone (practice on an old email). */
export async function factsFor({ kind, id }, { live = true, today = londonToday() } = {}) {
  const job = kind === 'job', r = await queryOne(job ? JOB : LEAD, [id]);
  if (!r) return null;
  const brand = SURVEY_BRANDS[r.site];
  const postcode = (job ? r.customer_postcode || r.lead_postcode : r.postcode) || '';
  const booked = job && r.status === 'booked' && r.date_set && r.job_day && r.job_time && !r.awaiting_agent ? { date: r.job_day, time: String(r.job_time).slice(0, 5) } : null;
  const m = job && Number(r.survey_price_pence) ? moneyOf(r) : null;
  const todo = await queryOne(`select 1 as x from todos where done_at is null and (job_id = $1 or lead_id = $2) limit 1`, [job ? id : -1, job ? r.lead_id || -1 : id]);
  let free = [];
  if (live && postcode && !booked) {
    await loadStaff();
    const minutes = await surveyMinutes({ jobId: job ? id : null, leadId: job ? null : id }).catch(() => null);
    free = (await dayTimes({ postcode, site: r.site, today, days: 56, minutes })).map((d) => ({ date: d.date, times: d.times.map((t) => t.time) }));
  }
  return {
    kind, id: Number(id), site: r.site, brand: brand.name, host: brand.host, today, free, booked, postcode,
    name: job ? r.customer_name : r.first_name, address: [job ? r.customer_address : null, r.address_line1].filter(Boolean).join(' '),
    emails: [...new Set([job ? r.customer_email : r.email, r.lead_email, r.agent_email].map(low).filter(Boolean))], mailboxes: MAILBOXES,
    phones: [brand.phoneLabel, job ? r.customer_phone : r.phone, r.lead_phone, r.agent_phone].filter(Boolean),
    card: m ? { price: m.pricePence / 100, deposit: m.depositPence / 100, balance: m.balancePence / 100, paid: m.heldPence / 100, paidInFull: m.paidInFull } : null,
    reportReady: Boolean(job && (r.survey_sent_at || r.report_ready_at) && !r.report_held),
    access: job ? r.agent_access || null : null, pageToken: job ? r.portal_token || null : null, todo: Boolean(todo)
  };
}


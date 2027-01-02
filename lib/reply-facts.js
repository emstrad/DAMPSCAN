/**
 * Everything a reply to one customer is checked against (lib/reply-check.js),
 * read fresh from our own records each time: their card, its money, their
 * booking, how we get in, their page, whether a to-do is open, and the real
 * free times for their postcode from the engine the website picker uses.
 */
import { query, queryOne } from './db.js';
import { SIZES } from '../content/prices.js';
import { SURVEY_BRANDS } from './survey-brands.js';
import { moneyOf } from './portal-view.js';
import { dayTimes } from './web-booking.js';
import { surveyMinutes } from './travel-guard.js';
import { loadStaff } from './staff.js';
import { londonToday } from './pipeline.js';
import { EMAIL_FIRST, howOf, unanswered, typed } from './owed-reply.js';

export const MAILBOXES = Object.values(SURVEY_BRANDS).map((b) => b.mailbox).filter(Boolean);
const low = (v) => String(v || '').trim().toLowerCase();

const JOB = `select j.*, j.job_date::text as job_day, l.email as lead_email, l.phone as lead_phone, l.address_line1, l.postcode as lead_postcode, a.email as agent_email, a.phone as agent_phone, l.survey_choice, l.sched_log as lead_log,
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
  const log = [...(r.sched_log || []), ...((job && r.lead_log) || [])], leadId = job ? r.lead_id : id, seen = await contact(log, job ? id : null, leadId);
  const customerEmails = [...new Set([job ? r.customer_email : r.email, r.lead_email].map(low).filter(Boolean))], card = m ? { price: m.pricePence / 100, deposit: m.depositPence / 100, balance: m.balancePence / 100, paid: m.heldPence / 100, paidInFull: m.paidInFull } : null;
  const held = !booked && r.pencil_date && r.pencil_time ? { date: iso(r.pencil_date), time: String(r.pencil_time).slice(0, 5) } : null;
  const reportReady = Boolean(job && (r.survey_sent_at || r.report_ready_at) && !r.report_held), survey = surveyOf(job ? r : null, r.survey_choice);
  /* An enquiry from somebody we have already surveyed is about that survey, not a new quote. */
  const seenBefore = !job && customerEmails.length ? await queryOne("select 1 as x from jobs where site = $1 and lower(customer_email) = any($2::text[]) and status not in ('booked', 'quoted', 'cancelled', 'declined') limit 1", [r.site, customerEmails]) : null;
  const holder = await queryOne('select by_name from claims where key = $1 and is_person and until > now()', [leadId ? `lead-${leadId}` : `job-${id}`]);
  return {
    kind, id: Number(id), site: r.site, brand: brand.name, host: brand.host, today, free, booked, held, survey, postcode, customerEmails, customerPhones: [job ? r.customer_phone : r.phone, r.lead_phone].filter(Boolean), agentPays: Boolean(r.agent_instructs), ...seen,
    name: job ? r.customer_name : r.first_name, address: [job ? r.customer_address : null, r.address_line1].filter(Boolean).join(' '),
    emails: [...new Set([job ? r.customer_email : r.email, r.lead_email, r.agent_email].map(low).filter(Boolean))], mailboxes: MAILBOXES,
    phones: [brand.phoneLabel, job ? r.customer_phone : r.phone, r.lead_phone, r.agent_phone].filter(Boolean),
    card, reportReady,
    /* What the reply was checked against, so a change before it goes is seen (lib/reply-standing.js changedSince). */
    stamp: { status: job ? r.status : r.closed_at ? 'closed' : 'open', booked, held, price: [card && card.price, survey], paid: card && card.paid, report: reportReady, lastIn: seen.lastIn, lastOut: seen.lastOut && seen.lastOut.at, contact: customerEmails, holder: holder && holder.by_name },
    /* Still to book: their days and times are on their own page (lib/book-page.js), never in an email. */
    /* Whose house number is in their own subject line, and what we have already told them it costs. */
    subjects: log.filter((e) => e && e.dir === 'in').map((e) => e.subject).filter(Boolean).slice(-6), quoted: quotedIn(log), theirText: log.filter((e) => e && e.dir === 'in').map((e) => e.body || '').join(' '),
    surveyPage: surveyPage({ job, r, brand, card, reportReady }),
    toBook: !job && !r.closed_at && !booked && !held, surveyed: Boolean(seenBefore),
    access: job ? r.agent_access || null : null, pageToken: job ? r.portal_token || null : null, bookToken: job ? null : r.book_token || null, todo: Boolean(todo)
  };
}

/* The list prices in our latest email that named any: once told, a price is never quietly changed (the owner, 2 Jan 2027). */
const LIST = new Set(SIZES.flatMap((s) => [s.damp, s.damp + s.timber]));
function quotedIn(log) {
  const ours = log.filter((e) => e && e.how === 'email' && e.dir === 'out' && e.body).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  for (const e of ours) { const prices = [...new Set([...String(e.body).matchAll(/£\s?(\d{3})(?!\d|,\d)/g)].map((m) => Number(m[1])).filter((n) => LIST.has(n)))]; if (prices.length) return { on: String(e.at).slice(0, 10), prices }; }
  return null;
}
/* Somebody with a survey: their own page, and what is on it now, in one line. */
function surveyPage({ job, r, brand, card, reportReady }) {
  if (!job || !r.portal_token || ['cancelled', 'declined'].includes(r.status)) return null;
  const url = `https://${brand.host}/m/${r.portal_token}`, owed = card && !card.paidInFull ? card.balance : 0;
  return { url, say: reportReady ? (owed ? `Your report is ready on your own page, and opens there once the balance of £${Number.isInteger(owed) ? owed : owed.toFixed(2)} is paid: ${url}` : `Your report is on your own page, to open and download: ${url}`) : `Your own page has your survey, your payments and our messages: ${url}` };
}

const iso = (d) => (typeof d === 'string' ? d.slice(0, 10) : new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), 12)).toISOString().slice(0, 10));

/* The survey on the card: what is booked, else what they chose or was suggested. */
function surveyOf(job, choice) {
  const c = typeof choice === 'string' ? JSON.parse(choice) : choice, key = job && job.survey_type ? job.survey_type : c && !c.unsure ? c.key : null;
  if (!key || !SIZES.some((s) => s.key === key.replace(/^dt-/, ''))) return null;
  return { size: key.replace(/^dt-/, ''), timber: key.startsWith('dt-'), extras: (job && job.survey_type ? job.extras || [] : (c.addOns || []).map((a) => a.key)).map(String) };
}

/* When they were last in touch, when we last answered, and the automatic texts of the last week. */
async function contact(log, jobId, leadId) {
  const said = log.filter((e) => e && e.at && ['email', 'call', 'text', 'whatsapp'].includes(e.how)).map((e) => ({ at: new Date(e.at).toISOString(), how: howOf(e), by: e.by || null, dir: e.dir || (/^They /.test(e.note || '') ? 'in' : 'out'), note: String(e.note || ''), miss: unanswered(e), typed: typed(e) }));
  const read = await query('select at, dir from mail_items where job_id = $1 or lead_id = $2', [jobId || -1, leadId || -1]);
  const all = [...said, ...read.map((m) => ({ at: new Date(m.at).toISOString(), how: 'email', by: null, dir: m.dir }))].sort((a, b) => b.at.localeCompare(a.at));
  /* An email is answered by an email or a call they picked up; a text or WhatsApp since is a nudge, kept apart for what it said (lib/owed-reply.js). */
  const theirs = all.find((e) => e.dir === 'in'), nudge = (e) => e.dir === 'out' && theirs && theirs.how === 'email' && Date.parse(e.at) >= EMAIL_FIRST && (e.miss || (!e.typed && ['text', 'whatsapp'].includes(e.how)));
  const ours = all.find((e) => e.dir === 'out' && !nudge(e)), nudged = all.filter((e) => nudge(e) && e.at > theirs.at && !e.miss);
  const texts = await query("select kind, sent_at from sms_outbox where status in ('sent', 'delivered') and sent_at > now() - interval '7 days' and (job_id = $1 or lead_id = $2) order by sent_at desc", [jobId || -1, leadId || -1]);
  return { lastIn: theirs ? theirs.at : null, lastOut: ours ? { at: ours.at, how: ours.how, by: ours.by, dir: ours.dir } : null, nudged: nudged.map((e) => ({ at: e.at, how: e.how, by: e.by, note: e.note })), texts: texts.map((t) => ({ kind: t.kind, at: t.sent_at })) };
}

/**
 * What a customer's page shows (lib/portal.js finds the survey, this works out
 * the view), customer-safe: never staff notes, to-dos, pay or anyone else's
 * diary. One state at a time, urgent first (the owners' plan, 11 Nov 2026):
 *
 *   requested  a time picked online, not yet confirmed
 *   waiting    no date yet (or taken off the diary): we will arrange one
 *   agent      access is being arranged with the estate agent
 *   deposit    booked, less than the deposit paid
 *   booked     booked, deposit or more paid
 *   writing    surveyed, report not ready
 *   ready      report ready, balance owed (the report unlocks on the full balance)
 *   report     paid in full and reported: download, then a review
 *   cancelled  with the refund rule: full refund 48 hours or more before, else kept
 *
 * Amounts come from what has really been paid (job_payments, or the deposit
 * and paid-in-full ticks when nothing is itemised), never from the page.
 */
import { DAMP_BRANDS } from './survey-messages.js';
import { pickedExtras } from './book-extras.js';
import { onWayNow } from './on-way.js';
import { SURVEY_BRANDS } from './survey-brands.js';

const ORIGIN = Object.fromEntries(Object.entries(SURVEY_BRANDS).map(([k, b]) => [k, b.origin]));
const REVIEW = { dampscan: 'REVIEW_URL_DAMPSCAN', 'ati-london': 'REVIEW_URL_ATI', bh: 'REVIEW_URL_BH' };
/* The page roots carry a code, never a brand name (the sites never name each other). */
const CODE = Object.fromEntries(Object.entries(SURVEY_BRANDS).map(([k, b]) => [k, b.code]));
const REFUND_HOURS = 48;
/* Each brand's mark, sent with the page so the shared files name neither brand. */
const MARK = {
  dampscan: { word: ['Damp', 'Scan'], tag: 'Survey Specialists' },
  'ati-london': { img: '/assets/ati-mark.png', alt: 'ATi Damp Survey', tag: 'Independent Damp Surveys & Reports' },
  bh: { word: ['BH', 'Damp'], tag: 'Independent Damp Surveys' }
};
export const brandOf = (site) => (DAMP_BRANDS[site] ? { name: DAMP_BRANDS[site].name, phoneLabel: DAMP_BRANDS[site].phoneLabel,
  phone: DAMP_BRANDS[site].phoneLabel.replace(/\s/g, ''), origin: ORIGIN[site], mark: MARK[site] } : null);
export const codeOf = (site) => CODE[site] || null;

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : null);
export const firstName = (n) => String(n || '').trim().split(/\s+/).find((w) => !/^(mr|mrs|ms|miss|mx|dr)\.?$/i.test(w)) || null;

/** The bank reference: their first name and the survey number, nothing to mistype. */
export function referenceFor(name, id) {
  const letters = String(firstName(name) || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 6) || 'SURVEY';
  return `${letters}${String(id).padStart(4, '0')}`;
}

/** The survey's start in London as a Date (an untimed survey starts with its day). */
export function startOf(day, time) {
  if (!day) return null;
  const [y, m, d] = day.split('-').map(Number);
  const [hh, mm] = String(time || '00:00').slice(0, 5).split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  /* London is UTC or one hour ahead; find the offset that day. */
  const shown = new Date(guess).toLocaleString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hour12: false });
  const offset = (Number(shown) - hh + 24) % 24;
  return new Date(guess - offset * 3600000);
}

/** What has been paid, the deposit, what is due now and any credit. */
export function moneyOf(j) {
  const price = Number(j.survey_price_pence) || 0;
  /* A deposit once paid is what it was (the owner, 30 Nov 2026): a price rise after it, an add-on on the
     day, goes on the balance, never asks for the rest of a deposit. */
  const deposit = j.deposit_paid_at && j.tick_deposit_pence != null ? Number(j.tick_deposit_pence) : Math.ceil(price / 2);
  const ledger = Number(j.paid_pence) || 0;
  /* A tick counts for what it stood for when it was made (jobs.tick_*_pence), never today's price. */
  const frozen = (v, now) => (v == null ? now : Number(v));
  const ticks = j.paid_at ? frozen(j.tick_paid_pence, price) : j.deposit_paid_at ? frozen(j.tick_deposit_pence, deposit) : 0;
  const refunded = Number(j.refunded_pence) || 0;
  const paid = Math.max(ledger, ticks);
  /* What we still hold once refunds are taken off (the owner, 18 Dec 2026: Joe's deposit, refunded to his
     card, still read as paid). A tick stands for money only until a refund takes it back. */
  const held = Math.max(0, paid - refunded);
  const extras = pickedExtras(j.extras || []).map((x) => ({ name: x.name, pence: x.price * 100 }));
  const extrasTotal = extras.reduce((t, x) => t + x.pence, 0);
  const lines = extras.length ? [{ name: j.survey_label || 'Damp survey', pence: Math.max(0, price - extrasTotal) }, ...extras] : null;
  return {
    pricePence: price, depositPence: deposit, paidPence: paid, refundedPence: refunded, heldPence: held,
    minNowPence: Math.max(0, deposit - held), balancePence: Math.max(0, price - held), creditPence: Math.max(0, held - price),
    /* A survey priced at nothing is owed nothing: no £0 deposit asked for, the report not locked (the money audit, 16 Nov 2026). */
    depositPaid: (Boolean(j.deposit_paid_at) && !refunded) || held >= deposit, paidInFull: held >= price, lines
  };
}

/* Cancelled: was it 48 hours or more before the survey? */
export function cancelRule(j, money) {
  if (!money.paidPence) return 'none';
  if (money.refundedPence >= money.paidPence) return 'refunded';
  /* A survey with no time booked (unbooked first) had nothing to lose: a full refund. */
  const start = j.job_time ? startOf(j.job_day, j.job_time) : null;
  const at = j.cancelled_at ? new Date(j.cancelled_at) : null;
  if (!start || !at) return 'refund';
  return start.getTime() - at.getTime() >= REFUND_HOURS * 3600000 ? 'refund' : 'kept';
}

function stateOf(j, money, today) {
  if (['cancelled', 'declined', 'refunded'].includes(j.status)) return 'cancelled';
  const dated = j.date_set && j.job_day && j.job_time;
  const done = j.date_set && j.job_day && (['completed', 'paid'].includes(j.status) || j.job_day < today);
  /* Report ready (or sent) and not held back: a held report waits as if still being written. */
  const ready = (j.survey_sent_at || j.report_ready_at) && !j.report_held;
  /* Paid in full with the report done: to download when its file is here, else it was emailed. */
  if (ready && money.paidInFull) return 'report';
  if (ready) return 'ready';
  if (done) return 'writing';
  if (j.awaiting_agent) return 'agent';
  /* Put off to a date unknown with the deposit held: they book a new time from the page (the owner, 14 Dec 2026). */
  if (!dated && j.postponed_at && !j.date_set && !j.pencil_date) return 'postponed';
  if (!dated) return j.pencil_date ? 'requested' : 'waiting';
  return money.depositPaid || money.pricePence === 0 ? 'booked' : 'deposit';
}

const STEP = { requested: 0, waiting: 0, postponed: 0, agent: 0, deposit: 1, booked: 1, writing: 2, ready: 3, report: 4, cancelled: 0 };

/** What a cancellation owes back: everything 48 hours or more before, else all but the deposit. */
export function refundOwed(j, money = moneyOf(j)) {
  const rule = cancelRule(j, money);
  const paid = money.paidPence - money.refundedPence;
  if (rule === 'refund') return Math.max(0, paid);
  if (rule === 'kept') return Math.max(0, paid - money.depositPence);
  return 0;
}

const SAID = 'They wrote on their page: ';
const REPLIED = 'We replied: ';
/** Their messages from the page and our text replies (lib/text-reply.js), both kept on the card's history, newest last. */
export function sentMessages(j) {
  const log = Array.isArray(j.sched_log) ? j.sched_log : [];
  return log.filter((e) => e && ((e.by === 'Their page' && String(e.note || '').startsWith(SAID)) || String(e.note || '').startsWith(REPLIED)))
    .map((e) => (String(e.note).startsWith(REPLIED) ? { at: e.at, text: String(e.note).slice(REPLIED.length), from: 'us', who: ['Owners', 'Staff', 'Team'].includes(e.by) ? null : e.by }
      : { at: e.at, text: String(e.note).slice(SAID.length) })).slice(-20);
}

/* What a customer may send us from their page and see again there: photos and PDFs. */
export const FILE = /\.(jpe?g|png|gif|webp|heic|heif|pdf)$/i;

/** Everything the page draws, worked out once on the server. */
export function buildView(j, today = new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' })) {
  const money = moneyOf(j);
  const state = stateOf(j, money, today);
  const dated = j.date_set && j.job_day && j.job_time && !j.awaiting_agent;
  /* Only what they wrote on the website form: a card the team made (a call or an email) holds the team's own words. */
  const ours = ['phone', 'email'].includes(j.lead_source);
  const lead = { said: (!ours && j.lead_notes) || null, issues: j.lead_issues || [], files: (j.lead_files || []).filter((f) => FILE.test(f)) };
  return {
    site: j.site, code: CODE[j.site], state, step: STEP[state],
    brand: brandOf(j.site),
    firstName: firstName(j.customer_name),
    reference: referenceFor(j.customer_name, j.id),
    survey: j.survey_label || 'Damp survey',
    address: [j.customer_address || j.address_line1, j.customer_postcode].filter(Boolean).join(', ') || null,
    visit: dated ? { date: j.job_day, time: String(j.job_time).slice(0, 5), surveyor: cap(j.surveyor) } : null,
    requested: state === 'requested' ? { date: String(j.pencil_date).slice(0, 10), time: String(j.pencil_time || '').slice(0, 5) || null } : null,
    agent: j.agent_name ? [j.agent_name, j.agent_branch].filter(Boolean).join(', ') : null,
    money,
    payTo: j.payment_details || null,
    cancel: state === 'cancelled' ? { rule: cancelRule(j, money), pence: Math.max(0, money.paidPence - money.refundedPence), keptPence: Math.min(money.paidPence, money.depositPence), refundPence: refundOwed(j, money) } : null,
    enquiry: lead.said || lead.issues.length ? lead : null,
    /* What they have sent us, so the page shows it arrived: their attachments (photos, a previous report, the owner,
       25 Nov 2026) and their own messages. fileKinds says which are PDFs, so the page draws a tile instead of a picture. */
    photos: lead.files.length,
    fileKinds: lead.files.map((f) => (/\.pdf$/i.test(f) ? 'pdf' : 'img')),
    messages: sentMessages(j),
    /* A quote they sent to check, by name only (lib/portal-quotes.js). */
    quotes: (j.customer_quotes || []).map((p) => String(p).split('/').pop().replace(/^[0-9a-f-]{37}/i, '')),
    report: (j.survey_sent_at || j.report_ready_at) && !j.report_held ? { unlocked: state === 'report', file: Boolean(j.report_path), name: j.report_name || 'Survey report.pdf', ...(j.report2_path ? { file2: true, name2: j.report2_name || 'Second report.pdf' } : {}) } : null,
    reviewUrl: state === 'report' ? process.env[REVIEW[j.site]] || null : null,
    refundHours: REFUND_HOURS,
    /* On the way by itself from 30 minutes before the start, or from the surveyor's tap (lib/on-way.js). */
    onWay: dated && j.job_day === today && ['deposit', 'booked'].includes(state)
      && onWayNow({ status: j.status, dateSet: j.date_set, day: j.job_day, time: j.job_time, awaitingAgent: j.awaiting_agent, onWayAt: j.on_way_at }) ? { surveyor: cap(j.surveyor) } : null,
    payOnline: Boolean((process.env.STRIPE_SECRET_KEY || process.env.REVOLUT_MERCHANT_KEY || '').trim()) && process.env.PAY_ONLINE !== 'off',
    /* Stripe's publishable key (public by design), for the Apple Pay or Google Pay button on the page itself. */
    walletKey: process.env.PAY_ONLINE !== 'off' && (process.env.STRIPE_SECRET_KEY || '').trim() ? String(process.env.STRIPE_PUBLISHABLE_KEY || '').trim() || null : null
  };
}

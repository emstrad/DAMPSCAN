/**
 * The parts of Company, Money that explain where each pound went (the owner,
 * 20 Nov 2026: "we need to see clear stripe fees overview and tax overview and
 * who gets what"). Card payments: what Stripe took, its fees, refunds, what it
 * has paid out to Tide and what it still holds. Who gets what: each person's
 * surveyor fees and share for the period, against what they have been paid and
 * are owed now. The flow: money in, card fees, the tax pot, surveyor fees and
 * the shares, adding up to the penny. All for the company's own money only.
 */
import { query } from './db.js';
import { WHO, NAMES, CUTOVER } from './pay-book.js';
import { DAMP_GROUP, SURVEY_SITES, OWN_BUSINESSES, SURVEY_BUSINESSES } from './survey-brands.js';

const STRIPE = 'https://api.stripe.com/v1';
const DAMP = DAMP_GROUP;

/* Stripe's own figures: the balance it holds and what it has paid out to the bank since a day. Never fails the page. */
/* London midnight at the start of a day, in Stripe's seconds. */
const londonMidnight = (day) => {
  const utc = Date.parse(day + 'T00:00:00Z') / 1000;
  const h = Number(new Date(utc * 1000).toLocaleString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hour12: false }));
  return utc - (h % 24) * 3600;
};
const nextDay = (day) => new Date(Date.parse(day + 'T12:00:00Z') + 86400000).toISOString().slice(0, 10);

async function stripeFigures(from, to, fetchImpl) {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) return null;
  const get = async (path) => {
    const r = await fetchImpl(STRIPE + path, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  };
  try {
    const range = `arrival_date[gte]=${londonMidnight(from)}${to ? `&arrival_date[lt]=${londonMidnight(nextDay(to))}` : ''}`;
    const [bal, outs] = await Promise.all([get('/balance'), get(`/payouts?limit=100&${range}`)]);
    const gbp = (list) => (list || []).filter((x) => x.currency === 'gbp').reduce((t, x) => t + Number(x.amount || 0), 0);
    const paid = (outs.data || []).filter((p) => p.status === 'paid' || p.status === 'in_transit');
    return { available: gbp(bal.available), pending: gbp(bal.pending), paidOut: paid.reduce((t, p) => t + Number(p.amount || 0), 0), payouts: paid.length };
  } catch { return { error: true }; }
}

/* The Stripe account is the company's one account, BH's card payments land in it too (the audit, 21 Dec 2026). */
const OTHERS = OWN_BUSINESSES.map((b) => SURVEY_BUSINESSES[b].name);
export const SHARED_NOTE = OTHERS.length ? `Shared with ${OTHERS.join(' and ')} until ${OTHERS.length === 1 ? 'it has its own Stripe account' : 'each has its own Stripe account'}` : null;

/** The other businesses' card money still in Stripe: what their customers paid by card, less Stripe's fees, refunds and what was sent on to their people. */
export async function othersHeld() {
  const others = SURVEY_SITES.filter((s) => !DAMP.includes(s));
  if (!others.length) return 0;
  const r = await query(`select
      coalesce((select sum(p.amount_pence - coalesce(p.fee_pence, 0)) from job_payments p join jobs j on j.id = p.job_id
        where j.site = any($1::text[]) and p.external_ref like 'stripe%'), 0)
    - coalesce((select sum(t.pence) from payout_transfers t join jobs j on j.id = t.job_id where j.site = any($1::text[]) and t.status = 'sent'), 0) as held`, [others]);
  return Math.max(0, Number((r[0] || {}).held) || 0);
}

/** Stripe's balance less the other businesses' money in it, taken from what is available first, then what is on its way. */
export function ourShare(figures, held) {
  if (!figures || figures.error) return figures;
  const fromAvailable = Math.min(held, Math.max(0, figures.available));
  const fromPending = Math.min(held - fromAvailable, Math.max(0, figures.pending));
  return { ...figures, available: figures.available - fromAvailable, pending: figures.pending - fromPending, othersHeld: held, shared: Boolean(SHARED_NOTE), note: SHARED_NOTE };
}

/** Card payments in a period (London days, inclusive): taken, refunded, fees, and the fee as a share of what was taken. */
export async function cardFees(from, to, { fetchImpl = fetch } = {}) {
  const rows = await query(`select p.amount_pence, p.fee_pence, p.label from job_payments p join jobs j on j.id = p.job_id
     where j.site = any($1::text[]) and p.external_ref like 'stripe%'
       and (p.created_at at time zone 'Europe/London')::date >= $2::date and ($3::date is null or (p.created_at at time zone 'Europe/London')::date <= $3::date)`, [DAMP, from, to]).catch(() => []);
  const pays = rows.filter((r) => r.label !== 'refund');
  const taken = pays.reduce((t, r) => t + Number(r.amount_pence), 0);
  const fees = pays.reduce((t, r) => t + (Number(r.fee_pence) || 0), 0);
  const refunded = -rows.filter((r) => r.label === 'refund').reduce((t, r) => t + Number(r.amount_pence), 0);
  return {
    payments: pays.length, taken, fees, refunded, net: taken - fees - refunded,
    rate: taken ? Math.round(10000 * fees / taken) / 100 : 0,
    /* Stripe tells us the fee a moment after the payment; the hourly card check fills in any it missed. */
    feeMissing: pays.filter((r) => r.fee_pence == null).length,
    stripe: ourShare(await stripeFigures(from, to, fetchImpl), await othersHeld().catch(() => 0))
  };
}

/**
 * Who gets what for the surveys paid in a period, and where each person stands now.
 * done: the period's paid surveys; book: every new-book survey; out: every new-book payment out.
 */
export function whoGetsWhat(done, book, out, costs = {}) {
  const sum = (list, f) => list.reduce((t, s) => t + f(s), 0);
  const people = WHO.map((k) => {
    const fees = k === 'tax' ? 0 : sum(done.filter((s) => s.surveyor === k), (s) => s.surveyorFee);
    const earned = sum(done, (s) => s.share[k] || 0);
    const allEarned = sum(book.filter((s) => s.paid), (s) => s.share[k] || 0);
    const paid = sum(out.filter((p) => p.who === k), (p) => p.pence);
    const coming = sum(book.filter((s) => !s.paid), (s) => s.share[k] || 0);
    return { key: k, name: NAMES[k], surveys: k === 'tax' ? 0 : done.filter((s) => s.surveyor === k).length, fees, share: earned - fees, earned, paid, costs: k === 'tax' ? 0 : costs[k] || 0, owed: allEarned - (costs[k] || 0) - paid, coming };
  });
  const flow = {
    in: sum(done, (s) => s.price), cardFees: sum(done, (s) => s.fees), tax: sum(done, (s) => s.share.tax),
    surveyorFees: sum(people, (p) => p.fees), shared: sum(people.filter((p) => p.key !== 'tax'), (p) => p.share)
  };
  /* Proof it adds up: what came in, less card fees, is exactly tax, fees and shares. */
  flow.check = flow.in - flow.cardFees - flow.tax - flow.surveyorFees - flow.shared;
  return { people, flow };
}

/** Payments out of the new book, as { who, pence, how }. */
export async function newBookOut() {
  return (await query("select person_key, amount_pence, how, paid_on::text as day from paid_out where removed_at is null and (book = 'new' or (book is null and paid_on >= $1::date))", [CUTOVER]).catch(() => []))
    .map((r) => ({ who: r.person_key, pence: Number(r.amount_pence), how: r.how, day: r.day }));
}

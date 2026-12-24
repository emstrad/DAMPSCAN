/**
 * The money board (the owner, 24 Dec 2026: "a proper flex board that's great to
 * have on a wall, big number and sound"): what the company has right now, in
 * Tide and in Stripe, and every payment as it lands.
 *
 * Stripe is Stripe's own live balance, with any payout still on its way to the
 * bank. Tide has no feed, so it is the balance an owner typed in, moved on by
 * everything recorded since: Stripe's payouts as they arrive, transfers in,
 * pay and costs out. Until one is typed in it is worked out from the books
 * since the cut-over, and says it is an estimate. Money moved to tax savings is
 * still the company's own, so only tax paid to HMRC takes it down.
 *
 * Takings are money received by day, less refunds on theirs, on the Tide and
 * Stripe book only (lib/pay-book.js), for every survey company.
 */
import { query, queryOne } from './db.js';
import { moneyIn } from './money-in.js';
import { payBook, CUTOVER } from './pay-book.js';
import { boardStats } from './board-stats.js';
import { SURVEY_SITES } from './survey-brands.js';

const STRIPE = 'https://api.stripe.com/v1';
const DAY = 86400000;
export const london = (d) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
/* A tick by hand on the cut-over day was Revolut money caught up (lib/pay-book.js). */
const TICKS_FROM = '2026-11-16';

/** Stripe's balance and its payouts since a day; null when Stripe is not set up or does not answer. */
export async function stripeNow(from, fetchImpl = fetch) {
  const key = (process.env.STRIPE_SECRET_KEY || '').trim();
  if (!key) return null;
  const get = async (path) => {
    const r = await fetchImpl(STRIPE + path, { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(6000) });
    if (!r.ok) throw new Error(`Stripe said ${r.status}`);
    return r.json();
  };
  try {
    const since = Math.floor(Date.parse(from + 'T00:00:00Z') / 1000) - 3600;
    const [bal, payouts] = await Promise.all([get('/balance'), (async () => {
      const out = [];
      for (let page = 0, after = ''; page < 5; page += 1) {
        const d = await get(`/payouts?limit=100&arrival_date[gte]=${since}${after}`);
        out.push(...(d.data || []));
        if (!d.has_more || !d.data.length) break;
        after = `&starting_after=${d.data[d.data.length - 1].id}`;
      }
      return out;
    })()]);
    const gbp = (list) => (list || []).filter((x) => x.currency === 'gbp').reduce((t, x) => t + Number(x.amount || 0), 0);
    return { balance: gbp(bal.available) + gbp(bal.pending), payouts: payouts.map((p) => ({ id: p.id, pence: Number(p.amount) || 0, status: p.status })) };
  } catch (err) { console.warn('board: Stripe did not answer:', err.message); return null; }
}

/** Every payment on the company's own book since the cut-over, newest first, each with whether it finished the survey. */
export async function takings(now = Date.now()) {
  const days = Math.ceil((now - Date.parse(CUTOVER + 'T00:00:00Z')) / DAY) + 1;
  const { rows } = (await moneyIn(SURVEY_SITES, { days, now })) || { rows: [] };
  const jobs = new Map((await query(`select id, money_book, paid_at, survey_price_pence from jobs where id = any($1::bigint[])`, [[...new Set(rows.map((r) => r.jobId))]])).map((j) => [Number(j.id), j]));
  const seen = new Set();
  return rows.filter((r) => {
    const j = jobs.get(r.jobId);
    if (!j || j.money_book === 'old' || String(r.ref || '').startsWith('revolut') || r.day < CUTOVER) return false;
    return r.how !== 'Ticked by hand' || r.day >= TICKS_FROM;
  }).map((r) => {
    const j = jobs.get(r.jobId), last = r.kind !== 'Refund' && !seen.has(r.jobId);
    if (last) seen.add(r.jobId);
    /* The payment that settled the survey: its newest, once it is paid in full. */
    return { ...r, price: Number(j.survey_price_pence) || 0, full: Boolean(last && j.paid_at) };
  });
}

/** Tide now: what it held when last typed in, moved on by everything recorded since. Pure, for the tests. */
export function tideNow(base, { rows, paidOut, costs, payouts }) {
  const at = new Date(base.at).getTime(), day = london(base.at), had = new Set(base.payouts || []);
  /* Recorded since, and dated that day or later: an old cost logged late was already in the balance. */
  const since = (x) => new Date(x.at).getTime() > at && (x.on || x.day) >= day;
  const sum = (list) => list.reduce((t, x) => t + x.pence, 0);
  return base.pence
    + sum((payouts || []).filter((p) => p.status === 'paid' && !had.has(p.id)))
    + sum(rows.filter((r) => r.how !== 'Card' && !String(r.ref || '').startsWith('stripe') && since(r)))
    - sum(paidOut.filter((p) => !(p.who === 'tax' && p.how !== 'Paid to HMRC') && since(p)))
    - sum(costs.filter(since));
}

const REST = { pence: 0, at: CUTOVER + 'T00:00:00Z', payouts: [] };
const first = (n) => String(n || 'A customer').trim().split(/\s+/).find((w) => !/^(mr|mrs|ms|miss|mx|dr)\.?$/i.test(w)) || 'A customer';
const area = (pc) => String(pc || '').trim().toUpperCase().split(/\s+/)[0] || null;

/** What has changed since the board last looked, in one cheap read: the whole picture is only worked out when this moves. */
export async function stamp() {
  const r = await queryOne(`select concat_ws('|', (select count(*) || ':' || coalesce(max(id), 0) from job_payments),
      (select count(*) || ':' || coalesce(max(id), 0) || ':' || count(removed_at) from paid_out), (select count(*) || ':' || coalesce(max(id), 0) || ':' || count(removed_at) from expenses),
      (select count(paid_at) || ':' || count(deposit_paid_at) || ':' || coalesce(max(updated_at)::text, '') from jobs where site = any($1::text[])),
      (select coalesce(tide_at::text, '') || md5(options::text) from money_board where id = 1), (now() at time zone 'Europe/London')::date) as s`, [SURVEY_SITES]);
  return r.s;
}

/** Everything the board draws. */
export async function boardView({ now = Date.now(), fetchImpl } = {}) {
  const set = (await queryOne('select tide_pence, tide_at, tide_by, tide_payouts, options from money_board where id = 1')) || {};
  const typed = set.tide_at != null;
  const base = typed ? { pence: Number(set.tide_pence), at: set.tide_at, payouts: set.tide_payouts || [] } : REST;
  const [rows, outs, costs, stripe, book, next, ahead] = await Promise.all([
    takings(now),
    query(`select id, person_key as who, amount_pence as pence, paid_on::text as day, how, created_at as at from paid_out
        where removed_at is null and (book = 'new' or (book is null and paid_on >= $1::date)) order by paid_on desc, id desc`, [CUTOVER]),
    query('select amount_pence as pence, spent_on::text as day, created_at as at from expenses where removed_at is null and spent_on >= $1::date', [CUTOVER]),
    stripeNow(london(base.at), fetchImpl),
    payBook(),
    queryOne(`select job_date::text as day, to_char(job_time, 'HH24:MI') as time, surveyor, customer_postcode from jobs
        where site = any($1::text[]) and status = 'booked' and date_set and postponed_at is null and job_time is not null and not coalesce(awaiting_agent, false)
          and (job_date + job_time) at time zone 'Europe/London' > now() order by job_date, job_time limit 1`, [SURVEY_SITES]),
    queryOne(`select count(*)::int as n, coalesce(sum(survey_price_pence), 0)::bigint as pence from jobs
        where site = any($1::text[]) and status = 'booked' and date_set and postponed_at is null and job_date >= (now() at time zone 'Europe/London')::date`, [SURVEY_SITES])
  ]);
  const num = (list) => list.map((x) => ({ ...x, pence: Number(x.pence) }));
  const paidOut = num(outs), coming = ((stripe && stripe.payouts) || []).filter((p) => ['pending', 'in_transit'].includes(p.status)).reduce((t, p) => t + p.pence, 0);
  const tide = tideNow(base, { rows, paidOut, costs: num(costs), payouts: stripe && stripe.payouts });
  const card = (k) => book.cards.find((c) => c.key === k) || {};
  const hmrc = paidOut.filter((p) => p.who === 'tax' && p.how === 'Paid to HMRC').reduce((t, p) => t + p.pence, 0);
  const inStripe = stripe ? stripe.balance + coming : null;
  return {
    at: new Date(now).toISOString(), total: tide + (inStripe || 0), tide, stripe: inStripe, estimate: !typed, tideAt: set.tide_at || null, tideBy: set.tide_by || null,
    taxPot: (card('tax').earned || 0) - hmrc, owed: book.cards.filter((c) => c.key !== 'tax').reduce((t, c) => t + Math.max(0, c.owed), 0),
    ...boardStats(rows, london(now)),
    in: rows.filter((r) => r.pence > 0).slice(0, 20).map((r) => ({ key: r.key, at: r.at, day: r.day, name: first(r.name), area: area(r.postcode), pence: r.pence, net: r.pence - (r.fee || 0), how: r.how === 'Card' ? 'Card' : 'Bank', full: r.full, price: r.price })),
    paid: paidOut.filter((p) => p.who !== 'tax').slice(0, 4).map((p) => ({ key: `o${p.id}`, who: p.who[0].toUpperCase() + p.who.slice(1), day: p.day, pence: p.pence })),
    next: next ? { day: next.day, time: next.time, who: next.surveyor ? next.surveyor[0].toUpperCase() + next.surveyor.slice(1) : null, area: area(next.customer_postcode) } : null,
    ahead: { n: ahead.n, pence: Number(ahead.pence) }, options: set.options || {}
  };
}

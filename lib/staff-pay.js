/**
 * The Pay part of a staff card and of a surveyor's own My account (the owner, 21 Dec 2026: "they can log in,
 * set it all up quick"): for each business they work for that pays its surveyors through Stripe (lib/payouts.js),
 * whether Stripe can be set up at all, their own account's state, and their own fees: owed, coming and paid,
 * from the Payouts tab's lines (lib/payouts-view.js) cut to their key. Never another person's, never the
 * business's money, never a customer's price. An account belongs to the person's key, so a rename keeps it.
 */
import { query, queryOne } from './db.js';
import { SURVEY_BUSINESSES, businessOf, ownsBusiness } from './survey-brands.js';
import { PAYOUT_BUSINESSES, payoutsOn } from './payouts.js';
import { payoutsView } from './payouts-view.js';
import { stripeApi, stripeOn } from './stripe-pay.js';

/** The payout businesses a person works for. */
export const payBusinessesOf = (grants) => [...new Set((grants || []).map((g) => businessOf(g.slug)).filter((b) => b && PAYOUT_BUSINESSES.includes(b)))];

/** Their account's state from Stripe, checked on the spot: 'ready', 'started' (not finished) or 'none'. */
export async function accountState(key, { api = stripeApi } = {}) {
  const row = await queryOne('select stripe_account, ready from payout_accounts where person = $1', [key]);
  if (!row) return 'none';
  if (!row.ready && stripeOn()) {
    const a = await api(`/accounts/${row.stripe_account}`).catch(() => null);
    const ready = Boolean(a && a.payouts_enabled && a.capabilities && a.capabilities.transfers === 'active');
    if (ready) { await query('update payout_accounts set ready = true, updated_at = now() where person = $1', [key]); return 'ready'; }
  }
  return row.ready ? 'ready' : 'started';
}

/** One business's part for one key: what can be done, and their own fees with dates. */
async function partFor(business, key, opts) {
  const view = await payoutsView(business);
  const mine = view.people.find((x) => x.person === key) || { owed: 0, coming: 0, paid: 0, lines: [] };
  return {
    business, name: SURVEY_BUSINESSES[business].name,
    stripe: stripeOn(), on: payoutsOn(business), account: await accountState(key, opts),
    owed: mine.owed, coming: mine.coming, paid: mine.paid,
    lines: mine.lines.map((l) => ({ day: l.day, customer: l.customer, district: l.district, fee: l.fee, owed: l.owed, state: l.state, paidAt: l.paidAt, how: l.how, why: l.why }))
  };
}

/** The staff card's Pay: only the businesses the viewer owns. */
export async function payPart(scope, p, opts = {}) {
  const out = [];
  for (const b of payBusinessesOf(p.grants)) if (ownsBusiness(scope, b)) out.push(await partFor(b, p.key, opts));
  return out;
}

/** A surveyor's own Pay on My account: their businesses, their key, read from the signed-in scope only. */
export async function ownPay(scope, opts = {}) {
  const grants = Object.keys(scope.levels || {}).map((slug) => ({ slug }));
  const out = [];
  for (const b of payBusinessesOf(grants)) out.push(await partFor(b, scope.key, opts));
  return out;
}

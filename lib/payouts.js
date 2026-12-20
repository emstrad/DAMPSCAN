/**
 * Payouts for each survey company with its own books (lib/survey-brands.js `payouts`; BH Damp Survey
 * first, the owner, 20 Dec 2026): once one of its customers has paid in full, the money
 * that came in by card goes straight to the people it belongs to through Stripe Connect: the
 * surveyor's fee to the surveyor (self-employed), then Scott's and Tom's halves of what is left after
 * the card fees and the 20% tax pot, each to their own account. The tax pot stays in the company.
 *
 * Each transfer is funded from the customer's own card payment (source_transaction), so it can never
 * send money the company has not been paid. Money paid by bank transfer never passed through Stripe:
 * its part is recorded to pay by hand, as is anyone without a Stripe account set up. Each send is
 * recorded once (payout_transfers), with a line in the customer's history. Off until <BUSINESS>_PAYOUTS=on
 * (BH_PAYOUTS for BH).
 */
import { query, queryOne } from './db.js';
import { calcJob } from './splits.js';
import { stripeApi, stripeOn } from './stripe-pay.js';
import { notify } from './notify.js';
import { SURVEY_BUSINESSES, OWN_BUSINESSES, businessOf, sitesOf } from './survey-brands.js';

/** The businesses that pay out through Stripe, and whether one is switched on. */
export const PAYOUT_BUSINESSES = OWN_BUSINESSES.filter((b) => SURVEY_BUSINESSES[b].payouts);
export const payoutsOn = (business = PAYOUT_BUSINESSES[0]) => PAYOUT_BUSINESSES.includes(business)
  && process.env[`${String(business).toUpperCase()}_PAYOUTS`] === 'on' && stripeOn();
const sitesPaying = () => PAYOUT_BUSINESSES.flatMap(sitesOf);
const pounds = (p) => `£${(Number(p) / 100).toFixed(2).replace(/\.00$/, '')}`;
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** Who gets what on one survey: the surveyor's fee, then the shares of the rest after card fees and tax. */
export function splitFor(j) {
  const fees = Number(j.fees) || 0;
  const surveyor = j.surveyor ? String(j.surveyor).toLowerCase() : null;
  const c = calcJob({ surveyPence: Math.max(0, Number(j.survey_price_pence) - fees), surveyorFeePence: surveyor ? Number(j.surveyor_fee_pence) || 0 : 0,
    surveyor, taxBp: j.tax_bp, leadBp: 0, shares: j.shares });
  const out = [];
  /* The surveyor first: their fee is earned whatever the split, and they are paid before the owners. */
  if (surveyor && c.pay[surveyor] > 0) out.push({ person: surveyor, pence: c.pay[surveyor] });
  for (const [person, pence] of Object.entries(c.pay)) if (person !== surveyor && pence > 0) out.push({ person, pence });
  return { payees: out, tax: c.survey.tax };
}

/** The card payments behind a survey, each as the charge a transfer can be funded from. */
async function chargesFor(jobId, api) {
  const rows = await query(`select external_ref, amount_pence from job_payments where job_id = $1 and label <> 'refund'
      and (external_ref like 'pi_%' or external_ref like 'cs_%') order by paid_on, id`, [jobId]);
  const out = [];
  for (const r of rows) {
    let pi = r.external_ref;
    if (pi.startsWith('cs_')) pi = (await api(`/checkout/sessions/${pi}`)).payment_intent;
    const intent = await api(`/payment_intents/${pi}`);
    if (intent.latest_charge) out.push({ charge: intent.latest_charge, left: Number(r.amount_pence) });
  }
  return out;
}

/** Sends one survey's payouts, or records why a part is left to pay by hand. Returns what was done. */
export async function payOut(jobId, { api = stripeApi } = {}) {
  const j = await queryOne(`select j.id, j.site, j.customer_name, j.survey_price_pence, j.surveyor, j.surveyor_fee_pence, j.tax_bp, j.shares,
      coalesce((select sum(p.fee_pence) from job_payments p where p.job_id = j.id and p.label <> 'refund'), 0)::bigint as fees,
      exists (select 1 from job_payments p where p.job_id = j.id and p.label = 'refund') as refunded
    from jobs j where j.id = $1 and j.site = any($2) and j.paid_at is not null and j.status not in ('cancelled', 'declined', 'refunded')`, [jobId, sitesPaying()]);
  if (!j) return { skipped: 'not_paid' };
  const business = businessOf(j.site), name = SURVEY_BUSINESSES[business].name;
  if (await queryOne('select 1 from payout_transfers where job_id = $1 limit 1', [j.id])) return { skipped: 'done' };
  const { payees } = splitFor(j);
  const accounts = new Map((await query('select person, stripe_account, ready from payout_accounts')).map((a) => [a.person, a]));
  /* A refund changes what came in: a person decides that one. */
  const charges = j.refunded ? [] : await chargesFor(j.id, api);
  const sent = [], byHand = [];
  for (const { person, pence } of payees) {
    const acct = accounts.get(person);
    let owed = pence;
    if (!acct || !acct.ready) {
      byHand.push({ person, pence: owed, why: acct ? 'Their Stripe account is not ready yet' : 'No Stripe account set up' });
      continue;
    }
    for (const c of charges) {
      if (owed <= 0) break;
      const part = Math.min(owed, c.left);
      if (part <= 0) continue;
      try {
        const t = await api('/transfers', { method: 'POST', idem: `payout-${j.id}-${person}-${c.charge}`,
          body: { amount: part, currency: 'gbp', destination: acct.stripe_account, source_transaction: c.charge, transfer_group: `job-${j.id}`,
            description: `${name}, survey ${j.id}`, metadata: { job: j.id, person } } });
        await query(`insert into payout_transfers (job_id, person, pence, source, transfer_id, status) values ($1, $2, $3, $4, $5, 'sent')`, [j.id, person, part, c.charge, t.id]);
        sent.push({ person, pence: part });
        c.left -= part; owed -= part;
      } catch (err) {
        await query(`insert into payout_transfers (job_id, person, pence, source, status, why) values ($1, $2, $3, $4, 'failed', $5)`, [j.id, person, part, c.charge, String(err.message).slice(0, 200)]);
        byHand.push({ person, pence: part, why: `Stripe refused it: ${String(err.message).slice(0, 120)}` });
        owed -= part;
      }
    }
    if (owed > 0) byHand.push({ person, pence: owed, why: charges.length ? 'Paid by bank transfer, not through Stripe' : j.refunded ? 'A refund on the survey' : 'Paid by bank transfer, not through Stripe' });
  }
  for (const b of byHand) await query(`insert into payout_transfers (job_id, person, pence, status, why) values ($1, $2, $3, 'by_hand', $4)`, [j.id, b.person, b.pence, b.why]);
  /* One line a person, however many card payments it came from. */
  const each = new Map();
  for (const x of sent) each.set(x.person, (each.get(x.person) || 0) + x.pence);
  const said = [...[...each].map(([person, pence]) => `${pounds(pence)} to ${cap(person)}`), ...byHand.map((b) => `${pounds(b.pence)} for ${cap(b.person)} to pay by hand (${b.why.toLowerCase()})`)].join(', ');
  if (said) await query(`update jobs set sched_log = coalesce(sched_log, '[]'::jsonb) || $2::jsonb where id = $1`,
    [j.id, JSON.stringify([{ at: new Date().toISOString(), by: 'Payouts', how: 'note', note: `Paid out: ${said}.` }])]);
  if (byHand.length) await notify({ business, kind: 'payout', ref: j.id, tags: 'moneybag', priority: 3, path: `/company.html?area=${business}#payouts`,
    title: `${name}: payout to make by hand`, message: `${byHand.map((b) => `${pounds(b.pence)} for ${cap(b.person)}`).join(', ')} on a survey: ${byHand[0].why}.` }).catch(() => {});
  return { sent, byHand };
}

/** Every survey of a business switched on, paid in full in the last 60 days and not paid out yet (the hourly run). */
export async function runPayouts(opts = {}) {
  const on = PAYOUT_BUSINESSES.filter((b) => payoutsOn(b));
  if (!on.length) return { off: true };
  const due = await query(`select j.id from jobs j where j.site = any($1) and j.paid_at is not null and j.paid_at > now() - interval '60 days'
      and j.status not in ('cancelled', 'declined', 'refunded') and not exists (select 1 from payout_transfers t where t.job_id = j.id) order by j.paid_at limit 20`, [on.flatMap(sitesOf)]);
  let paid = 0;
  for (const r of due) { const out = await payOut(Number(r.id), opts); if (out.sent || out.byHand) paid += 1; }
  return { paid };
}

/** A link for one person to set up their own Stripe account (made the first time), for the owners to send them. */
export async function setupLink(person, origin, { api = stripeApi, business = PAYOUT_BUSINESSES[0] } = {}) {
  const key = String(person || '').trim().toLowerCase();
  if (!/^[a-z][a-z-]{1,30}$/.test(key)) return { error: 'Give their first name.' };
  if (!stripeOn()) return { error: 'Card payments are not switched on.' };
  let acct = await queryOne('select stripe_account from payout_accounts where person = $1', [key]);
  if (!acct) {
    const a = await api('/accounts', { method: 'POST', idem: `payout-account-${key}`,
      body: { type: 'express', country: 'GB', business_type: 'individual', capabilities: { transfers: { requested: true } }, metadata: { person: key } } });
    await query('insert into payout_accounts (person, stripe_account) values ($1, $2) on conflict (person) do nothing', [key, a.id]);
    acct = { stripe_account: a.id };
  }
  const back = `${origin}/staff/company.html?area=${business}#payouts`;
  const link = await api('/account_links', { method: 'POST', body: { account: acct.stripe_account, refresh_url: back, return_url: back, type: 'account_onboarding' } });
  return { url: link.url };
}

/** Each account's state from Stripe: ready once it can be paid. */
export async function refreshAccounts({ api = stripeApi } = {}) {
  const rows = await query('select person, stripe_account from payout_accounts');
  for (const r of rows) {
    const a = await api(`/accounts/${r.stripe_account}`).catch(() => null);
    if (!a) continue;
    const ready = Boolean(a.payouts_enabled && a.capabilities && a.capabilities.transfers === 'active');
    await query('update payout_accounts set ready = $2, updated_at = now() where person = $1', [r.person, ready]);
  }
  return rows.length;
}

/** One business's Payouts tab: each person's account (one each, whichever company pays them), and every amount sent or still to pay by hand. */
export async function payoutsView(business = PAYOUT_BUSINESSES[0]) {
  const [accounts, rows] = await Promise.all([
    query('select person, ready, updated_at from payout_accounts order by person'),
    query(`select t.id, t.created_at, t.job_id, t.person, t.pence, t.status, t.why, j.customer_name, j.customer_postcode
        from payout_transfers t join jobs j on j.id = t.job_id where j.site = any($1) order by t.created_at desc limit 200`, [sitesOf(business)])
  ]);
  return {
    on: payoutsOn(business),
    accounts: accounts.map((a) => ({ person: a.person, name: cap(a.person), ready: a.ready })),
    transfers: rows.map((r) => ({ id: Number(r.id), at: r.created_at, jobId: Number(r.job_id), person: r.person, name: cap(r.person), pence: Number(r.pence),
      status: r.status, why: r.why, customer: String(r.customer_name || '').split(/\s+/)[0], district: String(r.customer_postcode || '').split(' ')[0] }))
  };
}

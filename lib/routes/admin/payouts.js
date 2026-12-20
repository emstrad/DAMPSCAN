/**
 * A survey company's Payouts tab (?area=, lib/payouts.js; BH first, the owner, 20 Dec 2026), for whoever owns it.
 *
 *   GET                         each surveyor's fees: owed, coming and paid (lib/payouts-view.js), and their Stripe account
 *   POST { op: 'link', person } a link for that person to set up their own Stripe account
 *   POST { op: 'paid', jobId, person } a fee paid by hand
 */
import { json, requireMethod, readJson } from '../../http.js';
import { requireScope } from '../../access.js';
import { ownsBusiness } from '../../survey-brands.js';
import { PAYOUT_BUSINESSES } from '../../payouts.js';
import { siteBase } from '../../alert-words.js';
import { refreshAccounts, setupLink } from '../../payouts.js';
import { payoutsView, markPaid } from '../../payouts-view.js';
import { stripeOn } from '../../stripe-pay.js';

export const config = { runtime: 'nodejs' };

export default async function handler(req, res) {
  if (!requireMethod(req, res, ['GET', 'POST'])) return;
  const scope = await requireScope(req, res);
  if (!scope) return;
  const url = new URL(req.url, 'http://x');
  const business = PAYOUT_BUSINESSES.includes(url.searchParams.get('area')) ? url.searchParams.get('area') : PAYOUT_BUSINESSES[0];
  if (!business || !ownsBusiness(scope, business)) return json(res, 403, { ok: false, error: 'forbidden', message: 'Payouts are for the owners.' });
  if (req.method === 'GET') {
    if (stripeOn()) await refreshAccounts().catch((err) => console.warn('payout accounts check failed:', err.message));
    return json(res, 200, { ok: true, ...(await payoutsView(business)) });
  }
  const body = req.body && typeof req.body === 'object' ? req.body : await readJson(req);
  if (body.op === 'paid') {
    const by = String(scope.name || 'Owners').trim().split(/\s+/)[0];
    const done = await markPaid(body, business, by);
    return done.error ? json(res, 400, { ok: false, error: done.error }) : json(res, 200, { ok: true, ...(await payoutsView(business)) });
  }
  if (body.op !== 'link') return json(res, 400, { ok: false, error: 'bad_op' });
  const out = await setupLink(body.person, siteBase(), { business }).catch((err) => ({ error: `Stripe refused it: ${err.message}` }));
  return out.error ? json(res, 400, { ok: false, error: out.error }) : json(res, 200, { ok: true, url: out.url });
}

/**
 * BH Damp Survey's Payouts tab (the owner, 20 Dec 2026, lib/payouts.js), for whoever owns BH.
 *
 *   GET                         each person's Stripe account (checked with Stripe) and every payout
 *   POST { op: 'link', person } a link for that person to set up their own Stripe account
 */
import { json, requireMethod, readJson } from '../../http.js';
import { requireScope } from '../../access.js';
import { ownsBusiness } from '../../survey-brands.js';
import { siteBase } from '../../alert-words.js';
import { payoutsView, refreshAccounts, setupLink } from '../../payouts.js';
import { stripeOn } from '../../stripe-pay.js';

export const config = { runtime: 'nodejs' };

export default async function handler(req, res) {
  if (!requireMethod(req, res, ['GET', 'POST'])) return;
  const scope = await requireScope(req, res);
  if (!scope) return;
  if (!ownsBusiness(scope, 'bh')) return json(res, 403, { ok: false, error: 'forbidden', message: 'Payouts are for the owners.' });
  if (req.method === 'GET') {
    if (stripeOn()) await refreshAccounts().catch((err) => console.warn('payout accounts check failed:', err.message));
    return json(res, 200, { ok: true, ...(await payoutsView()) });
  }
  const body = req.body && typeof req.body === 'object' ? req.body : await readJson(req);
  if (body.op !== 'link') return json(res, 400, { ok: false, error: 'bad_op' });
  const out = await setupLink(body.person, siteBase()).catch((err) => ({ error: `Stripe refused it: ${err.message}` }));
  return out.error ? json(res, 400, { ok: false, error: out.error }) : json(res, 200, { ok: true, url: out.url });
}

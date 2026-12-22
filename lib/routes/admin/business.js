/**
 * /api/admin/business?site=
 *
 *   GET    the business's VAT setting and invoice details, and its work done
 *          over the last twelve months against the VAT registration threshold
 *   POST   {site, vatRegistered, vatNumber, tradingAddress, companyNumber, paymentDetails}
 *
 * Managers and admins only, both ways: this decides whether customers are
 * charged VAT, so it is not a setting for everybody who can see the jobs.
 * Switch VAT on on the day registration takes effect. From then every open
 * quote and every new invoice carries it; an invoice already issued keeps
 * what it said.
 */
import { queryOne } from '../../db.js';
import { json, requireMethod, readJson, str } from '../../http.js';
import { readCompany, saveCompany } from '../../company-details.js';
import { readControls, setControls } from '../../dot-controls.js';
import { readiness } from '../../readiness.js';
import { payOnline, connectWebhook } from '../../revolut-pay.js';
import { stripeOn } from '../../stripe-pay.js';
import { siteBase } from '../../alert-words.js';
import { SURVEY_BRANDS, SURVEY_SITES } from '../../survey-brands.js';
/* Where the customer pages live, registered with Stripe so Apple Pay shows on them. */
const WALLET_DOMAINS = SURVEY_SITES.flatMap((s) => [SURVEY_BRANDS[s].host, `www.${SURVEY_BRANDS[s].host}`]);
import { requireScope } from '../../access.js';
import { normaliseSite } from '../../site.js';
import { record } from '../../audit.js';
import { TODAY } from '../../today.js';
import { VAT_THRESHOLD_PENCE } from '../../business-details.js';

export const config = { runtime: 'nodejs' };

const COLUMNS = 'slug, name, payout_model, vat_registered, vat_number, trading_address, company_number, payment_details, old_payment_details';
const present = (b) => ({
  site: b.slug, name: b.name, vatRegistered: Boolean(b.vat_registered), vatNumber: b.vat_number, tradingAddress: b.trading_address,
  companyNumber: b.company_number, paymentDetails: b.payment_details, oldPaymentDetails: b.old_payment_details
});

/* Work finished in the last twelve months, at the price agreed: the nearest
   figure the system holds to HMRC's taxable turnover for the threshold test. */
async function turnover(site) {
  const r = await queryOne(
    `select coalesce(sum(case when b.payout_model = 'damp' then j.survey_price_pence + j.remedial_pence else j.invoice_net_pence end), 0) as total
       from jobs j join businesses b on b.slug = j.site
      where j.site = $1 and j.status in ('completed', 'paid') and j.job_date > ${TODAY} - interval '12 months'`, [site]);
  return { last12Pence: Number(r.total) || 0, thresholdPence: VAT_THRESHOLD_PENCE };
}

export default async function handler(req, res) {
  if (!requireMethod(req, res, ['GET', 'POST'])) return;
  const scope = await requireScope(req, res);
  if (!scope) return;
  try {
    const body = req.method === 'POST' ? await readJson(req) : {};
    /* Card payments (Stripe, lib/stripe-pay.js; Revolut before it), owners only: is it set up, and connect the notices. */
    const q = new URL(req.url, 'http://x').searchParams;
    if (q.get('view') === 'payments' || body.op === 'revolut-connect') {
      if (!scope.isAdmin) return json(res, 403, { ok: false, error: 'forbidden' });
      const via = stripeOn() ? 'stripe' : 'revolut';
      if (body.op === 'revolut-connect') {
        if (!payOnline()) return json(res, 400, { ok: false, error: 'Add STRIPE_SECRET_KEY in Vercel first.' });
        try { await connectWebhook(`${siteBase()}/api/quote?doc=${via}`, { domains: WALLET_DOMAINS }); } catch (err) { return json(res, 502, { ok: false, error: err.message }); }
      }
      const hook = await queryOne('select updated_at from integration_keys where name = $1', [`${via}_webhook_secret`]);
      const sandbox = via === 'stripe' ? /^(sk|rk)_test_/.test(process.env.STRIPE_SECRET_KEY.trim()) : process.env.REVOLUT_SANDBOX === 'on';
      return json(res, 200, { ok: true, key: payOnline(), via, connected: hook ? hook.updated_at : null, sandbox });
    }
    /* Ready to switch on (lib/readiness.js): owners only, set or not, never a value. */
    if (q.get('view') === 'ready') {
      if (!scope.isAdmin) return json(res, 403, { ok: false, error: 'forbidden' });
      return json(res, 200, { ok: true, ...(await readiness()) });
    }
    /* Dot's limits and pause switch (lib/dot-controls.js): owners only, and never through an assistant, which may only lower them. */
    if (q.get('view') === 'dot' || body.op === 'dot') {
      if (!scope.isAdmin || req.mcpScope || scope.viaAssistant) return json(res, 403, { ok: false, error: 'forbidden' });
      if (req.method === 'GET') return json(res, 200, { ok: true, ...(await readControls()) });
      const out = await setControls({ caps: body.caps, paused: body.paused, why: body.why, reviewAsks: body.reviewAsks }, String(scope.name || 'Owners').split(/\s+/)[0]);
      if (out.error) return json(res, 400, { ok: false, error: out.error });
      await record({ scope, business: null, entity: 'company', entityId: null, action: 'dot_controls', before: null, after: { caps: out.caps, paused: out.paused, reviewAsks: out.reviewAsks } });
      return json(res, 200, out);
    }
    /* The company's own details (lib/company-details.js): owners only. */
    if (q.get('view') === 'company' || body.op === 'company') {
      if (!scope.isAdmin) return json(res, 403, { ok: false, error: 'forbidden' });
      if (req.method === 'GET') return json(res, 200, { ok: true, ...(await readCompany()) });
      const out = await saveCompany(body.values, scope.name);
      if (out.errors) return json(res, 400, { ok: false, errors: out.errors });
      await record({ scope, business: null, entity: 'company', entityId: null, action: 'company_details', before: null, after: { keys: Object.keys(body.values || {}) } });
      return json(res, 200, { ok: true, ...out });
    }
    const site = normaliseSite(req.method === 'POST' ? body.site : new URL(req.url, 'http://x').searchParams.get('site'));
    if (!site || !scope.businesses.includes(site) || !(scope.isAdmin || scope.levels[site] === 'manage')) return json(res, 403, { ok: false, error: 'forbidden' });
    const before = await queryOne(`select ${COLUMNS} from businesses where slug = $1`, [site]);
    if (!before) return json(res, 404, { ok: false, error: 'not_found' });
    if (req.method === 'GET') return json(res, 200, { ok: true, business: present(before), turnover: await turnover(site) });

    const vatRegistered = body.vatRegistered === true;
    const vatNumber = str(body.vatNumber, 20) ? str(body.vatNumber, 20).toUpperCase().replace(/\s+/g, '') : null;
    if (vatNumber && !/^(GB)?(\d{9}|\d{12}|GD\d{3}|HA\d{3})$/.test(vatNumber)) {
      return json(res, 400, { ok: false, errors: { vatNumber: 'A UK VAT number is GB followed by 9 digits.' } });
    }
    if (vatRegistered && !vatNumber) return json(res, 400, { ok: false, errors: { vatNumber: 'Add the VAT number to switch VAT on.' } });
    const after = await queryOne(
      `update businesses set vat_registered = $2, vat_number = $3, trading_address = $4, company_number = $5, payment_details = $6,
        old_payment_details = case when $7::boolean then $8 else old_payment_details end
        where slug = $1 returning ${COLUMNS}`,
      [site, vatRegistered, vatNumber, str(body.tradingAddress, 300) || null, str(body.companyNumber, 20) || null, str(body.paymentDetails, 300) || null,
       typeof body.oldPaymentDetails === 'string', str(body.oldPaymentDetails, 300) || null]);
    await record({ scope, business: site, entity: 'business', entityId: null, action: 'business_details', before: present(before), after: present(after) });
    return json(res, 200, { ok: true, business: present(after), turnover: await turnover(site) });
  } catch (err) {
    console.error('business request failed:', err.message);
    json(res, 500, { ok: false, error: 'business_failed' });
  }
}

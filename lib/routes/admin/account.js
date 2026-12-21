/**
 * My account (the owner, 21 Dec 2026: "they can log in, set it all up quick, do what they need to do, see
 * their hours, nice and slick"): a signed-in person's own details, hours and pay, and their own Stripe set-up.
 * Every read and write takes the person from the signed-in scope, never from the request, so nothing here can
 * reach another person's card, the business's money or a customer's price. The owners' code is not a person
 * who is paid, so it has none.
 *
 *   GET                              their name, key, businesses, patch and home area (words), the next fortnight's hours, their pay
 *   POST { op: 'stripe', business? }  a fresh link to set up their own Stripe account, back to My account
 */
import { json, requireMethod, readJson } from '../../http.js';
import { requireScope } from '../../access.js';
import { query, queryOne } from '../../db.js';
import { listHours } from '../../hours-store.js';
import { londonToday } from '../../pipeline.js';
import { loadStaff, patchesOf, homeOf, patchName } from '../../staff.js';
import { ownPay, payBusinessesOf } from '../../staff-pay.js';
import { setupLink } from '../../payouts.js';
import { siteBase } from '../../alert-words.js';
import { SURVEY_BUSINESSES, businessOf } from '../../survey-brands.js';

export const config = { runtime: 'nodejs' };
const plusDays = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);

async function mine(scope) {
  await loadStaff({ fresh: true });
  const today = londonToday();
  const [row, names, hours] = await Promise.all([
    queryOne('select home_postcode from people where id = $1', [scope.personId]),
    query('select slug, name from businesses'),
    scope.key ? listHours(scope.key, today, plusDays(today, 13)) : []
  ]);
  const n = new Map(names.map((b) => [b.slug, b.name]));
  const businesses = [...new Set(Object.keys(scope.levels || {}).map((s) => (businessOf(s) ? SURVEY_BUSINESSES[businessOf(s)].name : n.get(s) || s)))];
  const home = homeOf(scope.key);
  const district = String((row && row.home_postcode) || '').toUpperCase().split(/\s+/)[0];
  return {
    name: scope.name, key: scope.key, businesses,
    /* Where their hours page opens: a survey business they work for. */
    area: Object.keys(scope.levels || {}).map(businessOf).find(Boolean) || 'damp',
    patches: patchesOf(scope.key).map(patchName),
    /* The area in words, never the full postcode. */
    home: home ? [district, home.area].filter((x, i, a) => x && a.indexOf(x) === i).join(', ') : null,
    hours: hours.reduce((days, h) => {
      const d = days.find((x) => x.date === h.date) || (days.push({ date: h.date, windows: [] }), days[days.length - 1]);
      d.windows.push(`${h.start} to ${h.end}`); return days;
    }, []),
    pay: scope.key ? await ownPay(scope) : []
  };
}

export default async function handler(req, res) {
  if (!requireMethod(req, res, ['GET', 'POST'])) return;
  const scope = await requireScope(req, res);
  if (!scope) return;
  if (scope.personId == null) return json(res, 404, { ok: false, error: 'no_account', message: 'The owners\' code has no account of its own.' });
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') return json(res, 200, { ok: true, ...(await mine(scope)) });
  const body = req.body && typeof req.body === 'object' ? req.body : await readJson(req);
  if (body.op !== 'stripe') return json(res, 400, { ok: false, error: 'bad_op' });
  const list = payBusinessesOf(Object.keys(scope.levels || {}).map((slug) => ({ slug })));
  const business = list.includes(body.business) ? body.business : list[0];
  if (!business) return json(res, 400, { ok: false, error: 'None of your businesses pays through Stripe.' });
  if (!scope.key) return json(res, 400, { ok: false, error: 'Ask the owners to finish your staff card first.' });
  const out = await setupLink(scope.key, siteBase(), { business, back: '/staff/account.html' }).catch((err) => ({ error: `Stripe refused it: ${err.message}` }));
  return out.error ? json(res, 400, { ok: false, error: out.error }) : json(res, 200, { ok: true, url: out.url });
}

/**
 * /api/admin/board: the money board (lib/money-board.js), Scott and Tom only, or
 * the wall screen's own private link, which opens this and nothing else.
 *
 *   GET  ?v=STAMP          the board, or { same: true } when nothing has moved
 *        X-Board-Key       the wall screen's key, instead of a sign-in
 *   POST {op:'tide', pence}        what Tide holds right now (owners)
 *   POST {op:'options', options}   the switches (owners)
 *   POST {op:'link'}               a new wall link, shown once; the old one stops (owners)
 *   POST {op:'unlink'}             switch the wall link off (owners)
 *
 * The key is 24 random bytes, kept only as a hash.
 */
import { createHash, randomBytes } from 'node:crypto';
import { query, queryOne } from '../../db.js';
import { json, requireMethod, readJson } from '../../http.js';
import { requireScope } from '../../access.js';
import { ownsBusiness } from '../../survey-brands.js';
import { boardView, stamp, stripeNow, london } from '../../money-board.js';

const hash = (k) => createHash('sha256').update('board:' + k).digest('hex');
/* What can be switched: anything else sent is dropped. */
const SWITCHES = ['sound', 'records', 'payday', 'rain', 'roundup', 'tumbleweed', 'replay', 'pay'];

export default async function board(req, res) {
  if (!requireMethod(req, res, ['GET', 'POST'])) return;
  const key = String((req.headers || {})['x-board-key'] || '').slice(0, 80);
  const url = new URL(req.url || '/', 'http://x');
  if (key) {
    const ok = req.method === 'GET' && await queryOne(`update money_board set link_seen_at = case when link_seen_at > now() - interval '5 minutes' then link_seen_at else now() end
        where id = 1 and link_hash = $1 returning id`, [hash(key)]);
    if (!ok) return json(res, 403, { ok: false, error: 'link_off', message: 'This link has been switched off.' });
    return send(res, url, false);
  }
  const scope = await requireScope(req, res);
  if (!scope) return;
  if (!ownsBusiness(scope, 'damp')) return json(res, 403, { ok: false, error: 'forbidden', message: 'The money board is for the owners.' });
  if (req.method === 'GET') return send(res, url, true);

  const body = req.body && typeof req.body === 'object' ? req.body : await readJson(req);
  const by = String(scope.name || 'Owners').trim().split(/\s+/)[0];
  if (body.op === 'tide') {
    const pence = Math.round(Number(body.pence));
    if (body.pence == null || body.pence === '' || !Number.isFinite(pence) || Math.abs(pence) > 1e10) return json(res, 400, { ok: false, error: 'Type what Tide shows now.' });
    /* The payouts already in that balance, so none is counted into it twice. */
    const s = await stripeNow(london(Date.now() - 60 * 86400000));
    if (!s && (process.env.STRIPE_SECRET_KEY || '').trim()) return json(res, 503, { ok: false, error: 'Stripe did not answer. Try again in a minute.' });
    const had = ((s && s.payouts) || []).filter((p) => p.status === 'paid').map((p) => p.id);
    await query('update money_board set tide_pence = $1, tide_at = now(), tide_by = $2, tide_payouts = $3::jsonb where id = 1', [pence, by, JSON.stringify(had)]);
    return json(res, 200, { ok: true });
  }
  if (body.op === 'options') {
    const o = body.options || {}, clean = {};
    for (const k of SWITCHES) if (typeof o[k] === 'boolean') clean[k] = o[k];
    if (Number.isFinite(o.volume)) clean.volume = Math.min(1, Math.max(0, o.volume));
    await query('update money_board set options = options || $1::jsonb where id = 1', [JSON.stringify(clean)]);
    return json(res, 200, { ok: true });
  }
  if (body.op === 'link') {
    const k = randomBytes(24).toString('base64url');
    await query('update money_board set link_hash = $1, link_at = now(), link_seen_at = null where id = 1', [hash(k)]);
    return json(res, 200, { ok: true, path: `/staff/money-board.html#k=${k}` });
  }
  if (body.op === 'unlink') { await query('update money_board set link_hash = null where id = 1'); return json(res, 200, { ok: true }); }
  return json(res, 400, { ok: false, error: 'bad_op' });
}

async function send(res, url, owner) {
  /* The build too, so a screen left on for weeks picks up a new version by itself. */
  const v = `${(process.env.VERCEL_GIT_COMMIT_SHA || 'dev').slice(0, 7)}|${await stamp()}`;
  if (url.searchParams.get('v') === v) return json(res, 200, { ok: true, same: true });
  const view = await boardView();
  /* Everyone's pay hidden: the amounts never leave the server. */
  if (view.options.pay === false) { view.owed = null; view.paid = view.paid.map((p) => ({ ...p, pence: null })); }
  const link = owner ? await queryOne('select link_hash is not null as on, link_at as at, link_seen_at as seen from money_board where id = 1') : null;
  return json(res, 200, { ok: true, v, ...view, ...(owner ? { owner: true, link } : {}) });
}

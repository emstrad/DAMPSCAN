/**
 * /api/admin/pay: the pay logbook (lib/pay-book.js), Scott and Tom only: the
 * owners' code, or someone who manages both ATi and DampScan.
 *
 *   GET  ?from=YYYY-MM-DD&to=YYYY-MM-DD&book=old   the cards, every survey done in that period, the split settings
 *                                         (book=old: the Revolut book before 15 Nov 2026; default the Tide and Stripe one)
 *   GET  ?who=tom                         that person's statement
 *   POST {op:'pay', who, pence, day, how, note, book}  record a payment to them (or into the tax pot); book old settles a Revolut balance
 *   POST {op:'remove', id}                          a payment entered by mistake
 *   POST {op:'split', taxBp, shares:{scott,tom,ben}}   the split new surveys book with
 *   GET  ?view=money&from&to                  the Money tab (lib/company-money.js)
 *   GET  ?view=bank                         how far the bank check reaches
 *   GET  ?view=dashboard                      the dashboard Company opens on (lib/company-dashboard.js)
 *   GET  ?view=overview                       the same business figures alone (lib/company-overview.js)
 *   GET  ?view=growth                         the Growth tab (lib/company-growth.js)
 *   GET  ?view=agents&site=dampscan            one brand's estate agents, links and statements (lib/agent-referrals.js)
 *   POST {op:'agent', site, name, branch, email, phone}   an agent added before they have sent anyone
 *   GET  ?job=ID                              one survey's split and the money moved on it (lib/pay-moves.js)
 *   POST {op:'move', jobId, from, to, pence, reason} | {op:'unmove', id}   money moved between people on one survey
 *   GET  ?view=week                           the Monday briefing (lib/company-week.js)
 *   GET  ?view=leaderboard                    Scott against Tom, month by month (lib/leaderboard.js)
 *   GET  ?view=accountant                     the Accountant tab (lib/accountant.js)
 *   GET  ?view=self                           Paying yourselves on Pay (lib/pay-self.js)
 *   GET  ?view=accounts&from&to               the records for the accountant, as CSV (lib/accountant-csv.js)
 *   POST {op:'expense', day, pence, category, what, receipt, bankRef} | {op:'unexpense', id}
 *   POST {op:'decide_add', what, why} | {op:'decide_agree', id, agreed} | {op:'decide_reopen', id}   what Scott and Tom need to decide (lib/decisions.js)
 *   POST ?op=tide  a Tide statement (CSV) as the body: the bank check (lib/tide-check.js)
 *   POST {op:'reconcile', line:{ref,day,pence,reference,what}, jobId} | {op:'unreconcile', ref}   a transfer matched to a survey, or undone
 */
import { findLogo, uploadLogo, approveLogo, sendLogo } from '../../agent-logo.js';
import { queryOne } from '../../db.js';
import { json, requireMethod, readJson, readText } from '../../http.js';
import { requireScope } from '../../access.js';
import { payBook, statement, recordPayout, removePayout, setSplit } from '../../pay-book.js';
import { moneyIn } from '../../money-in.js';
import { moneyView, addExpense, removeExpense } from '../../company-money.js';
import { tideCheck } from '../../tide-check.js';
import { reconcile, unreconcile } from '../../tide-reconcile.js';
import { overview } from '../../company-overview.js';
import { dashboard } from '../../company-dashboard.js';
import { accountantView } from '../../accountant.js';
import { accountsCsv } from '../../accountant-csv.js';
import { paySelf } from '../../pay-self.js';
import { growth } from '../../company-growth.js';
import { agentsView, addAgent } from '../../agent-referrals.js';
import { week } from '../../company-week.js';
import { addDecision, agreeDecision, reopenDecision } from '../../decisions.js';
import { leaderboard } from '../../leaderboard.js';
import { jobSplit, addMove, removeMove } from '../../pay-moves.js';
import { ownsBusiness, sitesOf, isOwnBusiness } from '../../survey-brands.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const owner = (scope) => ownsBusiness(scope, 'damp');

export default async function handler(req, res) {
  if (!requireMethod(req, res, ['GET', 'POST'])) return;
  const scope = await requireScope(req, res);
  if (!scope) return;
  /* A survey company's own Company tab (?area=bh and those after it, the owner, 20 Dec 2026): its own Growth
     and Week for whoever owns it; the company's money, tax and bank check stay on ATi and DampScan's, the
     company's books. */
  const asked = new URL(req.url || '/', 'http://x').searchParams;
  const own = isOwnBusiness(asked.get('area')) ? asked.get('area') : null;
  if (own) {
    if (!ownsBusiness(scope, own)) return json(res, 403, { ok: false, error: 'forbidden', message: 'Company is for the owners.' });
    const v = asked.get('view');
    if (req.method === 'GET' && v === 'growth') return json(res, 200, { ok: true, ...(await growth({ sites: sitesOf(own) })) });
    if (req.method === 'GET' && v === 'week') return json(res, 200, { ok: true, ...(await week({ sites: sitesOf(own) })) });
    /* Its estate agents, on its Agents tab, as ATi's are; their logos too. */
    if (req.method === 'GET' && v !== 'agents' && v !== 'logo') return json(res, 404, { ok: false, error: 'not_found', message: 'Growth and Week are here.' });
  }
  if (!own && !owner(scope)) return json(res, 403, { ok: false, error: 'forbidden', message: 'Pay is for the owners.' });
  const by = String(scope.name || 'Owners').trim().split(/\s+/)[0];

  if (req.method === 'GET') {
    const q = asked;
    if (q.get('view') === 'dashboard') return json(res, 200, { ok: true, ...(await dashboard(scope)) });
    if (q.get('view') === 'overview') return json(res, 200, { ok: true, ...(await overview()) });
    if (q.get('view') === 'growth') return json(res, 200, { ok: true, ...(await growth()) });
    if (q.get('view') === 'week') return json(res, 200, { ok: true, ...(await week()) });
    if (q.get('view') === 'leaderboard') return json(res, 200, { ok: true, ...(await leaderboard()) });
    if (q.get('view') === 'accountant') return json(res, 200, { ok: true, ...(await accountantView()) });
    if (q.get('view') === 'self') return json(res, 200, { ok: true, ...(await paySelf()) });
    if (q.get('view') === 'accounts') {
      const from = DATE.test(q.get('from') || '') ? q.get('from') : null, to = DATE.test(q.get('to') || '') ? q.get('to') : null;
      res.statusCode = 200;
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="damp-surveying-${from || 'start'}-to-${to || 'today'}.csv"`);
      res.setHeader('Cache-Control', 'no-store');
      return res.end('\ufeff' + (await accountsCsv({ from, to })));
    }
    if (q.get('job')) {
      const sp = await jobSplit(Number(q.get('job')) || 0);
      return sp.error ? json(res, 400, { ok: false, error: sp.error }) : json(res, 200, { ok: true, ...sp });
    }
    /* An agent's logo, found or approved, for the Agents tab's preview (lib/agent-logo.js). */
    if (q.get('view') === 'logo') {
      const a = await queryOne('select logo_path, logo_type, logo_found_path, logo_found_type from estate_agents where id = $1', [Number(q.get('id')) || 0]);
      if (!a) return json(res, 404, { ok: false });
      return sendLogo(res, a, q.get('which') === 'found' ? 'found' : 'live');
    }
    if (q.get('view') === 'agents') {
      const a = await agentsView(q.get('site'));
      return a.error ? json(res, 400, { ok: false, error: a.error }) : json(res, 200, { ok: true, ...a });
    }
    if (q.get('view') === 'money') {
      const [view, payments] = await Promise.all([moneyView({ from: DATE.test(q.get('from') || '') ? q.get('from') : null, to: DATE.test(q.get('to') || '') ? q.get('to') : null }), moneyIn().catch(() => null)]);
      return json(res, 200, { ok: true, ...view, moneyIn: payments });
    }
    /* How far the Tide statements checked reach, and the last month still to check. */
    if (q.get('view') === 'bank') {
      const r = await queryOne("select (at at time zone 'Europe/London')::date::text as day from cron_beats where name = 'bank_check_to'").catch(() => null);
      return json(res, 200, { ok: true, checkedTo: r?.day || null });
    }
    if (q.get('who')) {
      const s = await statement(q.get('who'));
      return s.error ? json(res, 400, { ok: false, error: s.error }) : json(res, 200, { ok: true, ...s });
    }
    const from = DATE.test(q.get('from') || '') ? q.get('from') : null;
    const to = DATE.test(q.get('to') || '') ? q.get('to') : null;
    return json(res, 200, { ok: true, ...(await payBook({ from, to, book: q.get('book') === 'old' ? 'old' : 'new' })) });
  }

  if (own && asked.get('op') === 'tide') return json(res, 404, { ok: false, error: 'not_found' });
  if (new URL(req.url || '/', 'http://x').searchParams.get('op') === 'tide') {
    const text = await readText(req, 2 * 1024 * 1024);
    if (text === null) return json(res, 413, { ok: false, error: 'That file is too large. Export one month.' });
    const out = await tideCheck(text, by);
    return out.error ? json(res, 400, { ok: false, error: out.error }) : json(res, 200, { ok: true, ...out });
  }
  /* A logo upload is bigger than an ordinary request allows: read on its own, up to 3MB. */
  if (new URL(req.url || '/', 'http://x').searchParams.get('op') === 'logo') {
    let b = req.body && typeof req.body === 'object' ? req.body : null;
    if (!b) { const text = await readText(req, 4.5 * 1024 * 1024); try { b = JSON.parse(text || ''); } catch { b = null; } }
    if (!b) return json(res, 413, { ok: false, error: 'That file is too big to send. Try a smaller copy.' });
    const up = await uploadLogo(Number(b.id) || 0, b.data, b.type);
    return up.error ? json(res, 400, { ok: false, error: up.error }) : json(res, 200, { ok: true, ...up });
  }
  const body = req.body && typeof req.body === 'object' ? req.body : await readJson(req);
  if (own && !['agent', 'logo_find', 'logo_ok'].includes(body.op)) return json(res, 404, { ok: false, error: 'not_found' });
  const out = body.op === 'pay' ? await recordPayout(body, by)
    : body.op === 'remove' ? await removePayout(body.id, by)
    : body.op === 'reconcile' ? await reconcile(body.line || {}, body.jobId, by)
    : body.op === 'unreconcile' ? await unreconcile(body.ref, by)
    : body.op === 'agent' ? await addAgent(body, body.site)
    : body.op === 'logo_find' ? await findLogo(Number(body.id) || 0, body.website)
    : body.op === 'logo_ok' ? await approveLogo(Number(body.id) || 0, body.on !== false)
    : body.op === 'move' ? await addMove({ jobId: Number(body.jobId) || 0, from: body.from, to: body.to, pence: body.pence, reason: body.reason }, by)
    : body.op === 'unmove' ? await removeMove(Number(body.id) || 0, by)
    : body.op === 'expense' ? await addExpense(body, by)
    : body.op === 'unexpense' ? await removeExpense(body.id, by)
    : body.op === 'decide_add' ? await addDecision(body, by)
    : body.op === 'decide_agree' ? await agreeDecision(body.id, body.agreed, by)
    : body.op === 'decide_reopen' ? await reopenDecision(body.id)
    : body.op === 'split' ? await setSplit(body.shares ? { taxBp: Number(body.taxBp), shares: body.shares } : { taxBp: Number(body.taxBp), leadBp: Number(body.leadBp), leadEarner: body.leadEarner, partnerA: body.partnerA, partnerB: body.partnerB })
    : { error: 'bad_op' };
  return out.error ? json(res, 400, { ok: false, error: out.error }) : json(res, 200, { ok: true, ...out });
}

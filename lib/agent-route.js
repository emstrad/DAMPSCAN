/**
 * The estate agent's page through /api/quote (doc=agent), here rather than a
 * new api file: the plan allows twelve. GET draws their properties (and, with
 * file=report&job=N, a report that has opened); POST is Quick book, confirming
 * access or asking for another time (lib/agent-book.js).
 */
import { json, ipHash, str } from './http.js';
import { rateLimit, LIMITS } from './ratelimit.js';
import { agentByToken, agentView, agentJob } from './agent-portal.js';
import { quickBook, confirmAccess, askAnother, tellAccess } from './agent-book.js';
import { agentTimes, agentPick, tenantLinkFor, tenantView, tenantTimes, tenantPick } from './tenant-link.js';
import { setNotify } from './agent-alerts.js';
import { checksFor, sendCheck, addToCheck, checkLink } from './agent-checks.js';
import { shareView, shareSend, shareAgent, stopShare } from './check-share.js';
import { sendLogo } from './agent-logo.js';
import { findPortal, portalReport } from './portal.js';
import { logEvent } from './portal-events.js';

export async function agentGet(req, res, params) {
  const a = await agentByToken(params.get('t'));
  if (!a) { json(res, 404, { ok: false, error: 'not_found' }); return; }
  /* Their own logo, once the owners approved it (lib/agent-logo.js). */
  if (params.get('file') === 'logo') return sendLogo(res, a, 'live');
  if (params.get('file') === 'report' || params.get('file') === 'report2') {
    const j = await agentJob(Number(a.id), a.site, params.get('job'));
    const found = j && j.portal_token ? await findPortal(j.portal_token) : null;
    if (!found || !found.job) { json(res, 404, { ok: false, error: 'not_ready' }); return; }
    await logEvent(found.job.id, 'agent_report', { detail: a.name }).catch(() => {});
    return portalReport(req, res, found.job, { agent: true, second: params.get('file') === 'report2' });
  }
  /* A refresh on coming back to the tab (again=1) is not another open. */
  json(res, 200, { ok: true, page: { ...(await agentView(a, undefined, { opened: params.get('again') !== '1' })), checks: await checksFor(a.id) } });
}

export async function agentPost(req, res, body) {
  const limit = await rateLimit({ ...LIMITS.quote, ipHash: ipHash(req) });
  if (!limit.ok) { json(res, 429, { ok: false, error: 'too_many_requests' }); return; }
  const a = await agentByToken(str(body.t, 80));
  if (!a) { json(res, 404, { ok: false, error: 'not_found' }); return; }
  const out = body.op === 'book' ? await quickBook(a, body)
    : body.op === 'confirm' ? await confirmAccess(a, body.job)
    : body.op === 'another' ? await askAnother(a, body.job, { note: body.note })
    : body.op === 'access' ? await tellAccess(a, body.job, { way: str(body.way, 20), name: str(body.name, 80), phone: str(body.phone, 30) })
    : body.op === 'times' ? await agentTimes(a, body.lead, body.days)
    : body.op === 'pick' ? await agentPick(a, body.lead, { date: str(body.date, 10), time: str(body.time, 5), ticket: str(body.ticket, 80) })
    : body.op === 'tenant_link' ? await tenantLinkFor(a, body.lead)
    : body.op === 'check' ? await sendCheck(a, body)
    : body.op === 'check_more' ? await addToCheck(a, body.check, body)
    : body.op === 'check_link' ? await checkLink(a, body)
    : body.op === 'check_stop' ? await stopShare(a, body.check)
    : body.op === 'notify' ? await setNotify(a, { texts: body.texts, phone: str(body.phone, 30) })
    : { error: 'bad_op' };
  if (out.errors) { json(res, 400, { ok: false, errors: out.errors }); return; }
  json(res, out.error ? 400 : 200, out.error ? { ok: false, error: out.error } : { ok: true, ...out });
}

/* The tenant's own link (/t/<token>, lib/tenant-link.js): picking a time and nothing else. */
export async function tenantGet(req, res, params) {
  const view = await tenantView(params.get('t'));
  if (!view) { json(res, 404, { ok: false, error: 'not_found' }); return; }
  json(res, 200, { ok: true, page: view });
}
export async function tenantPost(req, res, body) {
  const limit = await rateLimit({ ...LIMITS.booking, ipHash: ipHash(req) });
  if (!limit.ok) { json(res, 429, { ok: false, error: 'too_many_requests' }); return; }
  const out = body.op === 'times' ? await tenantTimes(str(body.t, 60), body.days)
    : body.op === 'pick' ? await tenantPick(str(body.t, 60), { date: str(body.date, 10), time: str(body.time, 5), ticket: str(body.ticket, 80) })
    : { error: 'bad_op' };
  json(res, out.error ? (out.error === 'not_found' ? 404 : 409) : 200, out.error ? { ok: false, error: out.error } : { ok: true, ...out });
}

/* The buyer's link for a free check (/c/<token>, lib/check-share.js): sending their survey, then reading the answer. */
export async function checkGet(req, res, params) {
  if (params.get('file') === 'logo') { const a = await shareAgent(params.get('t')); return a ? sendLogo(res, a, 'live') : json(res, 404, { ok: false, error: 'not_found' }); }
  const view = await shareView(params.get('t'));
  if (!view) { json(res, 404, { ok: false, error: 'not_found' }); return; }
  json(res, 200, { ok: true, page: view });
}
export async function checkPost(req, res, body) {
  const limit = await rateLimit({ ...LIMITS.booking, ipHash: ipHash(req) });
  if (!limit.ok) { json(res, 429, { ok: false, error: 'too_many_requests' }); return; }
  const out = await shareSend(str(body.t, 60), body);
  json(res, out.error ? 400 : 200, out.error ? { ok: false, error: out.error } : { ok: true });
}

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
import { bookView, bookWhere, bookTimes, bookPick, bookLeave, bookAnswer } from './book-page.js';
import { setNotify } from './agent-alerts.js';
import { maySee } from './agent-share.js';
import { addSurvey } from './agent-surveys.js';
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
    /* Not theirs to open until the customer says so (lib/agent-share.js). */
    if (j && !maySee(j, a)) { json(res, 403, { ok: false, error: 'not_shared' }); return; }
    const found = j && j.portal_token ? await findPortal(j.portal_token) : null;
    if (!found || !found.job) { json(res, 404, { ok: false, error: 'not_ready' }); return; }
    await logEvent(found.job.id, 'agent_report', { detail: a.name }).catch(() => {});
    return portalReport(req, res, found.job, { agent: true, second: params.get('file') === 'report2' });
  }
  /* A refresh on coming back to the tab (again=1) is not another open. */
  json(res, 200, { ok: true, page: await agentView(a, undefined, { opened: params.get('again') !== '1' }) });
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
    : body.op === 'survey_file' ? await addSurvey(a, body)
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

/* A customer's own page before they book (/b/<token>, lib/book-page.js). quiet=1: drawn again, not another open. */
export async function bookGet(req, res, params) {
  const view = await bookView(params.get('t'), { quiet: params.get('quiet') === '1' });
  if (!view) { json(res, 404, { ok: false, error: 'not_found' }); return; }
  json(res, 200, { ok: true, page: view });
}
export async function bookPost(req, res, body) {
  const limit = await rateLimit({ ...LIMITS.booking, ipHash: ipHash(req) });
  if (!limit.ok) { json(res, 429, { ok: false, error: 'too_many_requests' }); return; }
  const t = str(body.t, 60);
  const out = body.op === 'times' ? await bookTimes(t, body.survey, body.days)
    : body.op === 'where' ? await bookWhere(t, { address: str(body.address, 120), postcode: str(body.postcode, 12) })
    : body.op === 'pick' ? await bookPick(t, { survey: body.survey, date: str(body.date, 10), time: str(body.time, 5), ticket: str(body.ticket, 80), phone: str(body.phone, 30), access: str(body.access, 20), agent: str(body.agent, 120), agentPhone: str(body.agentPhone, 30) })
    : body.op === 'answer' ? await bookAnswer(t, { rooms: body.rooms, beds: body.beds })
    : body.op === 'leave' ? await bookLeave(t)
    : { error: 'bad_op' };
  json(res, out.error ? (['where', 'fields'].includes(out.error) ? 400 : 409) : 200, out.error ? { ok: false, ...out } : { ok: true, ...out });
}

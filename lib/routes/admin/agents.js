/**
 * /api/admin/agents: the Agents page's own work, for whoever owns the business (Scott and Tom).
 *   GET  ?view=checks&area=damp      free checks, waiting first (lib/check-answers.js)
 *   GET  ?view=outreach              who to ring, every email and call (lib/outreach-board.js)
 *   POST {op:'call', key, outcome, note, date} | {op:'tps', key, tps}
 *   POST {op:'answer', id, ...five lines}   send it to their page, or correct one already there
 *   POST {op:'draft', id, ...}       keep it for later
 *   POST {op:'clearer', id, need}    ask them for a clearer copy
 */
import { json, requireMethod, readJson } from '../../http.js';
import { requireScope } from '../../access.js';
import { ownsBusiness, sitesOf, SURVEY_BUSINESSES } from '../../survey-brands.js';
import { outreachBoard, logCall, setTps } from '../../outreach-board.js';
import { checksList, sendAnswer, saveDraft, askClearer } from '../../check-answers.js';

const POSTS = { answer: sendAnswer, draft: saveDraft, clearer: (s, id, b) => askClearer(s, id, b.need), call: (s, id, b) => logCall(s, b.key, b), tps: (s, id, b) => setTps(s, b.key, b.tps) };

export default async function handler(req, res) {
  if (!requireMethod(req, res, ['GET', 'POST'])) return;
  const scope = await requireScope(req, res);
  if (!scope) return;
  const p = new URL(req.url || '/', 'http://x').searchParams;
  const area = SURVEY_BUSINESSES[p.get('area')] ? p.get('area') : 'damp';
  if (!ownsBusiness(scope, area)) { json(res, 403, { ok: false, error: 'forbidden', message: 'This is for the owners.' }); return; }
  if (req.method === 'GET' && p.get('view') === 'outreach') { json(res, 200, { ok: true, ...(await outreachBoard(sitesOf(area))) }); return; }
  if (req.method === 'GET') { json(res, 200, { ok: true, checks: await checksList(sitesOf(area)) }); return; }
  const b = await readJson(req);
  if (!POSTS[b.op]) { json(res, 400, { ok: false, error: 'bad_op' }); return; }
  const out = await POSTS[b.op](scope, b.id, b);
  json(res, out.error ? 400 : 200, out.error ? { ok: false, error: out.error, message: out.error } : { ok: true, ...out });
}

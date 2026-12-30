/**
 * /api/admin/replies: the assistant's replies to customers, for whoever
 * manages the survey brands (lib/replies.js). Never through an assistant: a
 * yes here is a person's own.
 *   GET   what is waiting, practice to mark, sent this week, and where it stands
 *   POST  {op: approve | back | drop | mark | wrong | live | trust, id, ...}
 */
import { json, requireMethod, readJson } from '../../http.js';
import { requireScope } from '../../access.js';
import { SURVEY_SITES, SURVEY_BUSINESSES, ownsBusiness } from '../../survey-brands.js';
import { replyBoard, decide } from '../../replies.js';

const MAIN = Object.keys(SURVEY_BUSINESSES).find((k) => SURVEY_BUSINESSES[k].main);

export default async function handler(req, res) {
  if (!requireMethod(req, res, ['GET', 'POST'])) return;
  const scope = await requireScope(req, res);
  if (!scope) return;
  const sites = SURVEY_SITES.filter((s) => scope.businesses.includes(s) && (scope.isAdmin || (scope.levels || {})[s] === 'manage'));
  const owner = ownsBusiness(scope, MAIN);
  if (!sites.length || req.mcpScope || scope.viaAssistant) { json(res, 403, { ok: false, error: 'forbidden' }); return; }
  if (req.method === 'GET') { json(res, 200, { ok: true, owner, ...(await replyBoard(sites)) }); return; }
  const out = await decide(scope, sites, (await readJson(req)) || {}, { owner });
  json(res, out.error ? 400 : 200, out.error ? { ok: false, error: out.error } : out);
}

/**
 * /api/admin/seo: Company's SEO tab (lib/seo.js, lib/seo-changes.js), for
 * whoever owns the survey business. Never through an assistant: a yes here is
 * a person's own.
 *   GET   ?area=bh   each site's search figures and every change
 *   POST  {op: yes | no | cancel | keep | undo, id}
 */
import { json, requireMethod, readJson } from '../../http.js';
import { requireScope } from '../../access.js';
import { ownsBusiness, isOwnBusiness, sitesOf } from '../../survey-brands.js';
import { seoSites } from '../../seo.js';
import { changes, decide } from '../../seo-changes.js';

export default async function handler(req, res) {
  if (!requireMethod(req, res, ['GET', 'POST'])) return;
  const scope = await requireScope(req, res);
  if (!scope) return;
  const area = new URL(req.url || '/', 'http://x').searchParams.get('area');
  const business = isOwnBusiness(area) ? area : 'damp';
  if (!ownsBusiness(scope, business) || req.mcpScope || scope.viaAssistant) { json(res, 403, { ok: false, error: 'forbidden' }); return; }
  const sites = sitesOf(business);
  if (req.method === 'GET') { json(res, 200, { ok: true, sites: await seoSites(sites), changes: await changes(sites) }); return; }
  const out = await decide(sites, (await readJson(req)) || {}, String(scope.name || 'Owners').split(/\s+/)[0]);
  json(res, out.error ? 400 : 200, out.error ? { ok: false, error: out.error } : out);
}

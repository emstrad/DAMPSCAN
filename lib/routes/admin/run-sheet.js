/** GET /api/admin/run-sheet: everything that runs by itself (lib/run-sheet.js), for Scott and Tom. ?rules=1: the Dots' rules in full. */
import { json, requireMethod } from '../../http.js';
import { requireScope } from '../../access.js';
import { ownsBusiness } from '../../survey-brands.js';
import { runSheet, dotRules } from '../../run-sheet.js';

export default async function handler(req, res) {
  if (!requireMethod(req, res, 'GET')) return;
  const scope = await requireScope(req, res);
  if (!scope) return;
  if (!ownsBusiness(scope, 'damp')) { json(res, 403, { ok: false, error: 'forbidden' }); return; }
  if (new URL(req.url || '/', 'http://x').searchParams.get('rules')) { json(res, 200, { ok: true, rules: await dotRules() }); return; }
  json(res, 200, { ok: true, ...(await runSheet()) });
}

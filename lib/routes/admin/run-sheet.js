/** GET /api/admin/run-sheet: everything that runs by itself (lib/run-sheet.js), for Scott and Tom. ?rules=1: the Dots' rules in full; ?view=did: what the
    assistants did this week (lib/assistants-did.js); ?view=checks: what anyone found wrong or could be better (lib/audits.js).
    POST {op:'answer', id, status: yes|no|done|open, answer}: an owner's answer to a check, never through an assistant. */
import { json, requireMethod, requireSameOrigin, readJson } from '../../http.js';
import { requireScope } from '../../access.js';
import { ownsBusiness } from '../../survey-brands.js';
import { runSheet, dotRules } from '../../run-sheet.js';
import { assistantsDid } from '../../assistants-did.js';
import { ownersName } from '../../assistant-signins.js';
import { audits, answerAudit } from '../../audits.js';

export default async function handler(req, res) {
  if (!requireMethod(req, res, ['GET', 'POST'])) return;
  const scope = await requireScope(req, res);
  if (!scope) return;
  if (!ownsBusiness(scope, 'damp')) { json(res, 403, { ok: false, error: 'forbidden' }); return; }
  if (req.method === 'POST') {
    if (req.mcpScope || scope.viaAssistant) { json(res, 403, { ok: false, error: 'forbidden' }); return; }
    if (!requireSameOrigin(req, res)) return;
    const b = (await readJson(req)) || {}, r = b.op === 'answer' ? await answerAudit(b.id, b.status, b.answer, scope.personId == null ? ownersName() : String(scope.name || 'Tom').split(/\s+/)[0]) : { error: 'Nothing to do.' };
    json(res, r.error ? 400 : 200, r.error ? { ok: false, error: r.error } : { ok: true, ...(await audits()) }); return;
  }
  if (new URL(req.url || '/', 'http://x').searchParams.get('view') === 'checks') { json(res, 200, { ok: true, ...(await audits()) }); return; }
  if (new URL(req.url || '/', 'http://x').searchParams.get('rules')) { json(res, 200, { ok: true, rules: await dotRules() }); return; }
  if (new URL(req.url || '/', 'http://x').searchParams.get('view') === 'did') { json(res, 200, { ok: true, ...(await assistantsDid(scope)) }); return; }
  json(res, 200, { ok: true, ...(await runSheet()) });
}

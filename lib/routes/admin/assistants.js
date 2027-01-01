/**
 * /api/admin/assistants: the ChatGPT and Claude connections on Settings, and whose each one is
 * (lib/assistant-signins.js). For Scott (the owners' code) and whoever manages both damp brands (Tom), as a person
 * signed in to the staff area. Never through an assistant, whatever it is asked: a yes here is a person's own.
 *   GET                              the connections still working
 *   POST {op: 'mine', id, code}      this one is mine: whose it becomes is read from the sign in, never the request
 *   POST {op: 'remove', id}          ends it at once
 */
import { json, requireMethod, requireSameOrigin, readJson } from '../../http.js';
import { requireScope } from '../../access.js';
import { lastRefused } from '../../oauth-refused.js';
import { ownerSide, connections, approve, remove } from '../../assistant-signins.js';

export default async function handler(req, res) {
  if (!requireMethod(req, res, ['GET', 'POST'])) return;
  const scope = await requireScope(req, res);
  if (!scope) return;
  if (req.mcpScope || scope.viaAssistant || !ownerSide(scope)) { json(res, 403, { ok: false, error: 'forbidden' }); return; }
  const list = async () => ({ ok: true, connections: await connections(scope), refused: await lastRefused().catch(() => null) });
  if (req.method === 'GET') { json(res, 200, await list()); return; }
  if (!requireSameOrigin(req, res)) return;
  const { op, id, code } = (await readJson(req)) || {};
  const run = { mine: () => approve(scope, id, code), remove: () => remove(scope, id) }[op];
  if (!run) { json(res, 400, { ok: false, error: 'Nothing to do.' }); return; }
  const out = await run();
  json(res, out.error ? out.status || 400 : 200, out.error ? { ok: false, error: out.error } : await list());
}

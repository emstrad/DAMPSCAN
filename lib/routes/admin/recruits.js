/**
 * The Recruits page (the owner, 20 Dec 2026; for every business, 21 Dec 2026): surveyor applications from
 * the jobs site, for the owners' code and whoever manages a business (lib/recruits.js, lib/staff-rights.js).
 *
 *   GET                                         every application
 *   POST { id, stage, reason? }                 moved on (a reason for Not going ahead)
 *   POST { id, note }                           a note in its history
 */
import { json, requireMethod, readJson } from '../../http.js';
import { requireScope } from '../../access.js';
import { mayUseTeam } from '../../staff-rights.js';
import { listRecruits, changeRecruit, areasOf, STAGES, STAGE_NAMES } from '../../recruits.js';

export const config = { runtime: 'nodejs' };

export default async function handler(req, res) {
  if (!requireMethod(req, res, ['GET', 'POST'])) return;
  const scope = await requireScope(req, res);
  if (!scope) return;
  if (!mayUseTeam(scope)) return json(res, 403, { ok: false, error: 'forbidden', message: 'Recruits are for whoever runs a business.' });
  if (req.method === 'GET') { const recruits = await listRecruits(); return json(res, 200, { ok: true, recruits, areas: areasOf(recruits), stages: STAGES.map((k) => ({ key: k, name: STAGE_NAMES[k] })) }); }
  const body = req.body && typeof req.body === 'object' ? req.body : await readJson(req);
  const by = String(scope.name || 'Owners').trim().split(/\s+/)[0];
  const out = await changeRecruit(body, by);
  return out.error ? json(res, 400, { ok: false, error: out.error }) : json(res, 200, { ok: true, ...(await listRecruits().then((recruits) => ({ recruits, areas: areasOf(recruits) }))) });
}

/**
 * "I've got this" from a staff page or an assistant: checks the card is one
 * this person manages (or the to-do one they can see), then lib/claims.js.
 */
import { queryOne } from './db.js';
import { getTodo } from './todos.js';
import { claim, letGo, claimView } from './claims.js';

const no = (status, error, more = {}) => ({ status, data: { ok: false, error, ...more } });
const manages = (scope, site) => scope.businesses.includes(site) && (scope.isAdmin || (scope.levels || {})[site] === 'manage');

export async function claimCard(scope, { kind, id, on = true, take = false, what = null, forPerson = false }) {
  if (!['lead', 'job', 'todo'].includes(kind) || !Number.isInteger(id) || id <= 0) return no(400, 'bad_card');
  const row = kind === 'todo' ? await getTodo(scope, id) : await queryOne(`select site from ${kind === 'job' ? 'jobs' : 'leads'} where id = $1`, [id]);
  if (!row || (kind !== 'todo' && !manages(scope, row.site))) return no(404, 'No such customer in the businesses you manage.');
  if (!on) {
    const out = await letGo(scope, { kind, id }, { forPerson });
    return out.error ? no(400, out.error) : { status: 200, data: { ok: true, claim: null } };
  }
  const out = await claim(scope, { kind, id }, { what, take, forPerson });
  if (out.error) return no(409, out.error, { claim: claimView(out.held, scope) });
  return { status: 200, data: { ok: true, claim: claimView(out.claim, scope) } };
}

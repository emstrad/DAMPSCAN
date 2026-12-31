/**
 * /api/admin/todos
 *
 *   GET   ?view=open|mine|set|failed|done|all   the to-dos this person may see,
 *                                               plus the people they can set one for
 *   GET   ?view=next                            What's next: every open customer, one next step each
 *                                               (managers; lib/next-up.js), plus loose to-dos
 *   POST  {op, ...}
 *     add     {text, forPersonId?, site?, dueOn?, jobId?, leadId?}   forPersonId null is everyone,
 *                                                 "owners" the owners' own list
 *     done    {id}
 *     reopen  {id}
 *     claim   {kind: lead|job|todo, id, take?}   "I've got this" (lib/claims.js); take: over from whoever has it
 *     unclaim {kind, id}   give it back
 *     ask     {id, yes}   answer the brain's question (lib/brain-asks.js): yes does it, no lets it go
 *
 * The staff screen for the shared to-do list. The assistant's tools in
 * lib/mcp/todo-tools.js call the same functions in lib/todos.js, so the
 * scoping and audit rows are the same whichever way a to-do arrives.
 */
import { json, requireMethod, readJson, str } from '../../http.js';
import { requireScope, surveySites } from '../../access.js';
import { normaliseSite } from '../../site.js';
import { listTodos, teamFor, addTodo, setDone, ownerNames, VIEWS } from '../../todos.js';
import { nextUp } from '../../next-up.js';
import { toRing } from '../../outreach-board.js';
import { areasWaiting } from '../../area-findings.js';
import { otherRows } from '../../next-up-other.js';
import { answerAsk } from '../../brain-asks.js';
import { overnight } from '../../overnight.js';
import { moneyIn } from '../../money-in.js';
import { DAMP_GROUP, SURVEY_SITES, ownsBusiness, businessOf } from '../../survey-brands.js';
import { claimCard } from '../../claim-card.js';
import { todaysEnquiries } from '../../end-of-day.js';

export const config = { runtime: 'nodejs' };

export default async function handler(req, res) {
  if (!requireMethod(req, res, ['GET', 'POST'])) return;
  const scope = await requireScope(req, res);
  if (!scope) return;
  try {
    if (req.method === 'GET') {
      const view = new URL(req.url, 'http://localhost').searchParams.get('view') || 'open';
      if (view === 'next') {
        /* Only the businesses this person manages: What's next shows money owed. */
        /* One survey business at a time (ATi and DampScan, or BH with ?area=bh); Verge and CoolRight join as ever. */
        const asked = surveySites(scope, new URL(req.url, 'http://localhost').searchParams);
        const managed = (scope.businesses || []).filter((s) => (scope.isAdmin || (scope.levels || {})[s] === 'manage') && (!SURVEY_SITES.includes(s) || asked.includes(s)));
        const [out, other, team, last24, money, areas, ring, today] = await Promise.all([nextUp(scope, managed), otherRows(scope, managed), teamFor(scope), overnight(managed).catch(() => null), /* ATi and DampScan's is on Money, In and out, for their owners. */
          ownsBusiness(scope, 'damp') && managed.some((x) => DAMP_GROUP.includes(x)) ? null : moneyIn(managed).catch(() => null),
          managed.some((x) => SURVEY_SITES.includes(x)) ? areasWaiting().catch(() => []) : [],
          toRing(managed.filter((s) => ownsBusiness(scope, businessOf(s)))).catch(() => 0), todaysEnquiries(managed, scope).catch(() => null)]);
        const owners = scope.personId ? null : ownerNames().join(' and ') || 'Owners';
        return json(res, 200, { ok: true, view, ...out, rows: [...out.rows, ...other], counts: { ...out.counts, us: out.counts.us + other.length },
          last24, moneyIn: money, areas, ring, enquiries: today, me: scope.personId, owners, people: team.map((p) => ({ id: Number(p.id), name: p.name })) });
      }
      if (!VIEWS.includes(view)) return json(res, 400, { ok: false, error: 'bad_view' });
      const [todos, team] = await Promise.all([listTodos(scope, view), teamFor(scope)]);
      /* The owners' code has no people row, so it is not in the team list;
         this names its own list so the form can offer "Scott (me)". */
      const owners = scope.personId ? null : ownerNames().join(' and ') || 'Owners';
      return json(res, 200, { ok: true, view, me: scope.personId, owners, todos, people: team.map((p) => ({ id: Number(p.id), name: p.name })) });
    }
    const body = await readJson(req);
    let out;
    if (body.op === 'add') {
      const forPersonId = Number(body.forPersonId) > 0 ? Number(body.forPersonId) : null;
      const forOwners = body.forPersonId === 'owners';
      out = await addTodo(scope, { text: str(body.text, 2000), forPersonId, forOwners, site: normaliseSite(body.site) || null, dueOn: str(body.dueOn, 10), jobId: Number(body.jobId) > 0 ? Number(body.jobId) : null, leadId: Number(body.leadId) > 0 ? Number(body.leadId) : null, source: 'manual' });
    } else if (body.op === 'claim' || body.op === 'unclaim') {
      const c = await claimCard(scope, { kind: body.kind, id: Number(body.id), on: body.op === 'claim', take: body.take === true });
      return json(res, c.status, c.data);
    } else if (body.op === 'ask') {
      const a = await answerAsk(scope, Number(body.id), body.yes === true);
      return json(res, a.error ? 400 : 200, a.error ? { ok: false, error: a.error } : { ok: true, ...a });
    } else if (body.op === 'done' || body.op === 'reopen') {
      out = await setDone(scope, Number(body.id), body.op === 'done');
    } else {
      return json(res, 400, { ok: false, error: 'bad_op' });
    }
    if (out.error) return json(res, out.error.startsWith('No such') ? 404 : 400, { ok: false, error: out.error });
    return json(res, 200, { ok: true, todo: out.todo });
  } catch (err) {
    console.error('todos request failed:', err.message);
    return json(res, 500, { ok: false, error: 'todos_failed' });
  }
}

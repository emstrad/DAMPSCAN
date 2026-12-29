/**
 * set_site_checks: what the surveyor should check at the property, drawn from
 * the emails ChatGPT already reads with the customer (the owner, 10 Dec 2026,
 * lib/site-checks.js). Read back first and saved only on the person's yes, as
 * every change here. For a booked survey, or an enquiry not booked yet (the
 * list goes onto the survey when it is booked). Managers only; never shown to
 * the customer or the agent.
 */
import { record } from '../audit.js';
import { setChecks } from '../site-checks.js';
import { cardFor } from './sched-tools.js';
import { write, fail, canManage, ID } from './shared.js';
import { byName } from '../actor.js';

async function save(scope, { id, enquiry, items }) {
  const card = await cardFor(scope, { id, enquiry });
  if (card.error) return card.error;
  if (!canManage(scope, card.site)) return fail('Only a manager sets what to check.');
  const out = await setChecks(card.id, items || [], byName(scope), card.kind);
  if (out.error) return fail(out.error);
  await record({ scope, business: card.site, entity: card.kind, entityId: card.id, action: 'site_checks', after: { points: out.items.length, customer: card.name } });
  const said = out.items.length
    ? `What to check saved for ${card.name}: ${out.items.length} point${out.items.length === 1 ? '' : 's'}, in the Visit part of their card${card.kind === 'lead' ? ' once they are booked' : ''}.`
    : `What to check cleared for ${card.name}.`;
  return { status: 200, data: { ok: true, said, items: out.items } };
}

export const SITE_CHECK_TOOLS = [
  write('set_site_checks', 'Set what to check at the property',
    'ATi and DampScan: the short list of what the surveyor must look at on the visit, so they need not read back through the emails. Whenever you draft or file an email that settles what the survey should cover (their own survey or report, the problems they describe, the options agreed), offer the list: read the whole conversation with that customer, then give 3 to 8 plain points, each naming the room or part of the house, what to look at and why (with page numbers when they sent a report), and any limit agreed (such as invasive checks only where the seller allows). Facts from the emails only, never advice or prices. Read it back and save only on their yes. Calling it again replaces the list (the old one stays in their history); an empty list clears it. Booked extras add their own line, so leave those out. For a survey (id) or an enquiry not booked yet (enquiry words).',
    { id: ID, enquiry: { type: 'string', description: 'Name and/or postcode of an enquiry with no job yet, or its number from find_enquiry.' },
      items: { type: 'array', items: { type: 'string' }, description: 'One point each, plain words, at most 20.' } },
    ['items'], save, { idempotent: true })
];

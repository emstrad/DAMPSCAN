/**
 * Two Dots, Scott and Tom, one customer each at a time (lib/claims.js, the
 * owner, 29 Dec 2026). claim before answering, booking or writing for a
 * customer: the first gets it, the next is told who has it. for_person puts it
 * in the name of the person this assistant works for ("Tom's got this"), and
 * the other owner's phone hears. todays_enquiries is the 5pm list, any time.
 */
import { read, write, fail, canManage, ID } from './shared.js';
import { cardFor } from './sched-tools.js';
import { claimCard } from '../claim-card.js';
import { todaysEnquiries } from '../end-of-day.js';
import { dueFollowUps } from '../next-contact.js';

const ENQUIRY = { type: 'string', description: 'Name and/or postcode of an enquiry with no job yet, or its number from find_enquiry.' };
const TODO = { type: 'integer', description: 'A to-do about no customer, by its id from list_todos.' };
const FOR = { type: 'boolean', description: 'true when the person you work for is taking it themselves ("I\'ve got this one").' };

async function cardOf(scope, { id, enquiry, todo_id: todo }) {
  if (Number.isInteger(todo)) return { kind: 'todo', id: todo, name: 'that to-do' };
  if (id == null && !enquiry) return { error: fail('Say which customer: name and postcode.') };
  return cardFor(scope, { id, enquiry });
}
const until = (t) => new Date(t).toLocaleString('en-GB', { timeZone: 'Europe/London', weekday: 'short', hour: '2-digit', minute: '2-digit' });

async function take(scope, args) {
  const card = await cardOf(scope, args);
  if (card.error) return card.error;
  const out = await claimCard(scope, { kind: card.kind, id: card.id, what: args.what, forPerson: args.for_person === true, take: args.take_over === true });
  if (out.status >= 400) return { status: out.status, data: { ...out.data, tip: 'Leave them alone and tell your person who has it. Only claim with take_over true when your person says so.' } };
  return { status: 200, data: { ok: true, claim: out.data.claim, said: `${out.data.claim.by} has ${card.name} until ${until(out.data.claim.until)}.` } };
}

async function giveBack(scope, args) {
  const card = await cardOf(scope, args);
  if (card.error) return card.error;
  const out = await claimCard(scope, { kind: card.kind, id: card.id, on: false, forPerson: args.for_person === true });
  return out.status >= 400 ? out : { status: 200, data: { ok: true, said: `${card.name[0].toUpperCase()}${card.name.slice(1)} is free to pick up.` } };
}

async function today(scope) {
  const sites = scope.businesses.filter((s) => canManage(scope, s));
  if (!sites.length) return fail('Today\'s enquiries are for managers.');
  const [t, due] = await Promise.all([todaysEnquiries(sites, scope), dueFollowUps(sites)]);
  const line = (r) => ({ ref: `lead:${r.leadId}`, customer: r.name, postcode: r.postcode, business: r.site, cameIn: r.at, state: { not: 'not contacted', contacted: 'contacted', booked: 'booked' }[r.state],
    contactedBy: r.contactedBy, how: r.how, contactedAt: r.contactedAt, whoHasIt: r.claim ? r.claim.by : null });
  return { status: 200, data: { ok: true, counts: { notContacted: t.not, contacted: t.contacted, booked: t.booked, toGetBackTo: due.length }, enquiries: t.rows.map(line),
    toGetBackTo: due.map((d) => ({ ref: `${d.kind}:${d.id}`, customer: d.name, postcode: d.postcode, business: d.site, why: d.why, due: d.on })),
    tip: 'Not contacted first, each with who has it. For any nobody has, ask your person "Are you taking this one?" and claim it with for_person true on a yes.' } };
}

export const CLAIM_TOOLS = [
  write('claim', 'Take a customer', 'Before you answer, book or write a report for an ATi, DampScan or BH customer, take them, so the other Dot and the other owner leave them alone. The first gets it; if somebody has them you are told who, and you leave them. Yours lasts two hours (claim again to keep it), a person\'s 24. what says why in a few words ("replying to their email"). Do it without asking first.',
    { id: ID, enquiry: ENQUIRY, todo_id: TODO, what: { type: 'string' }, for_person: FOR, take_over: { type: 'boolean', description: 'Over from whoever has it: only when the person you work for says so.' } }, [], take, { idempotent: true, records: true }),
  write('let_go', 'Give a customer back', 'You have finished with a customer, or your person cannot take them after all: free for anyone to pick up. Do it as soon as you are done.',
    { id: ID, enquiry: ENQUIRY, todo_id: TODO, for_person: FOR }, [], giveBack, { idempotent: true, records: true }),
  read('todays_enquiries', 'Today\'s enquiries: contacted or not', 'Every enquiry since 5pm yesterday (and any older one still untouched): contacted or not, by whom, and who has each; then who is due a follow-up. The same list as What\'s next and the 5pm alert. Use it for the 5pm update to your person.', {}, today)
];

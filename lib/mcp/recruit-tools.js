/**
 * Recruiting and the staff card from the assistant (Dot's build list W1 and W2, the owner, 21 Dec 2026: Dot
 * runs the surveyor side, from an application to a surveyor customers can book). Every tool goes through the
 * Recruits and Team routes in-process, so the rules are the page's own (lib/staff-rights.js): the owners' code
 * and whoever manages a business, never a work-level person; a manager only the people of businesses they run.
 *
 * Changes reach only the person exactly named (full name, key, email or phone), as for customers
 * (lib/mcp/exact.js): nothing exact changes nothing and lists the near matches; two asks which.
 * A passcode from give_login is in that one answer and nowhere else.
 */
import recruitsRoute from '../routes/admin/recruits.js';
import teamRoute from '../routes/admin/team.js';
import { callRoute, read, write, fail, reasonOf } from './shared.js';
import { peopleRows } from '../staff-view.js';
import { canSee, mayUseTeam } from '../staff-rights.js';
import { STAGES, STAGE_NAMES } from '../recruits.js';
import { allPatches } from '../staff.js';

const WHO = { type: 'string', description: 'Their full name, key (for a surveyor), email or mobile. Exact for a change; a first name works when only one person has it.' };
const APPLICANT = { type: 'string', description: 'The applicant\'s full name, email or mobile, exactly.' };
const refused = () => ({ status: 403, data: { ok: false, error: 'Recruits and the team are for whoever runs a business.' } });
const low = (v) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
const digits = (v) => String(v || '').replace(/[^\d]/g, '').replace(/^44(?=7)/, '0');
const routeFail = (r) => ({ status: r.status || 400, data: { ok: false, error: reasonOf(r.data) } });

/** One record exactly named among the list, or why not: { hit } or { error, near }. */
export function exactOne(list, words, label) {
  const w = low(words);
  if (!w) return { error: `Say which ${label}.` };
  const phone = digits(words);
  const exact = list.filter((x) => low(x.name) === w || (x.key && low(x.key) === w) || (x.email && low(x.email) === w)
    || (phone.length >= 10 && x.phone && digits(x.phone) === phone));
  /* A first name alone is enough when nobody else shares it. */
  const firsts = exact.length ? exact : list.filter((x) => low(x.name).split(' ')[0] === w);
  if (firsts.length === 1) return { hit: firsts[0] };
  if (firsts.length > 1) return { error: `More than one ${label} is called that: say which.`, code: 'ambiguous', near: firsts.slice(0, 5).map((x) => x.name) };
  const near = list.filter((x) => low(x.name).includes(w.split(' ')[0])).slice(0, 5).map((x) => x.name);
  return { error: `No ${label} is exactly "${String(words).trim()}".`, code: 'no_exact_match', near };
}

async function recruitsOf(scope) {
  const r = await callRoute(recruitsRoute, scope, { url: '/api/admin/recruits' });
  return r.status === 200 ? { list: r.data.recruits || [], areas: r.data.areas || [] } : { err: routeFail(r) };
}

async function applicant(scope, words) {
  const got = await recruitsOf(scope);
  if (got.err) return got;
  const found = exactOne(got.list, words, 'applicant');
  return found.hit ? { hit: found.hit } : { err: { status: 404, data: { ok: false, ...found } } };
}

export async function person(scope, words) {
  if (!mayUseTeam(scope)) return { err: refused() };
  const found = exactOne((await peopleRows()).filter((p) => canSee(scope, p)), words, 'person on the team');
  return found.hit ? { hit: found.hit } : { err: { status: 404, data: { ok: false, ...found } } };
}

const short = (r) => ({ name: r.name, district: r.district, region: r.region, quals: r.quals, capacity: r.capacity, stage: r.stageName,
  applied: r.at, closedReason: r.closedReason || undefined, onTheTeam: r.personId != null, next: r.next || undefined, phone: r.phone, email: r.email });

async function recruitsList(scope, { stage, area }) {
  if (!mayUseTeam(scope)) return refused();
  const got = await recruitsOf(scope);
  if (got.err) return got.err;
  const a = String(area || '').trim().toUpperCase();
  const list = got.list.filter((r) => (!stage || r.stage === stage) && (!a || String(r.district || '').startsWith(a)));
  return { status: 200, data: { ok: true, count: list.length, applicants: list.map(short), areas: got.areas,
    tip: 'Stages in order: New, Contacted, Interview, Trial, Hired, Not going ahead. A hired applicant with no login: give_login.' } };
}

async function change(scope, args, body, said) {
  const a = await applicant(scope, args.applicant);
  if (a.err) return a.err;
  const r = await callRoute(recruitsRoute, scope, { method: 'POST', url: '/api/admin/recruits', body: { id: a.hit.id, ...body } });
  if (r.status !== 200) return routeFail(r);
  return { status: 200, data: { ok: true, said: said(a.hit), applicant: a.hit.name } };
}

const recruitMove = (scope, args) => (!STAGES.includes(args.stage) ? Promise.resolve(fail(`Stage is one of ${STAGES.join(', ')}.`))
  : change(scope, args, { stage: args.stage, reason: args.reason }, (h) => `${h.name}: ${STAGE_NAMES[h.stage]} to ${STAGE_NAMES[args.stage]}${args.stage === 'closed' ? ` (${args.reason})` : ''}.`));
const recruitNote = (scope, args) => change(scope, args, { note: args.note }, (h) => `Noted on ${h.name}'s application.`);

async function cardOf(scope, id) {
  const r = await callRoute(teamRoute, scope, { url: `/api/admin/team?id=${id}` });
  return r.status === 200 ? r.data.card : null;
}

async function staffCardTool(scope, { person: words }) {
  const p = await person(scope, words);
  if (p.err) return p.err;
  const card = await cardOf(scope, p.hit.id);
  return card ? { status: 200, data: { ok: true, card } } : { status: 404, data: { ok: false, error: 'Not yours to see.' } };
}

/** Runs a Team route change on the named person and gives back the card as it now is. */
async function teamOp(scope, words, body, said) {
  const p = await person(scope, words);
  if (p.err) return p.err;
  const r = await callRoute(teamRoute, scope, { method: 'POST', url: '/api/admin/team', body: { id: p.hit.id, ...body } });
  if (r.status !== 200) return routeFail(r);
  const { card, ...rest } = r.data;
  return { status: 200, data: { ...rest, ok: true, said: rest.said || said(p.hit), next: card && card.next ? card.next.label : 'Ready to book.', missing: card ? card.missing : [] } };
}

/* A patch by its key or its name ("Bournemouth"); one not known is passed on for the route to refuse. */
const patchKeys = (list) => (Array.isArray(list) ? list : []).map((w) => (allPatches().find((p) => low(p.key) === low(w) || low(p.name) === low(w)) || { key: String(w) }).key);
const setPatch = (scope, a) => teamOp(scope, a.person, { op: 'patches', patches: patchKeys(a.patches) }, (p) => `${p.name}'s patch is now ${patchKeys(a.patches).join(', ') || 'none'}.`);
const setHome = (scope, a) => teamOp(scope, a.person, { op: 'home', postcode: a.postcode || '' }, (p) => `${p.name}'s home postcode is set.`);
const stripeSetup = (scope, a) => teamOp(scope, a.person, { op: 'stripe', business: a.business }, (p) => `A fresh Stripe set-up link for ${p.name}. Pass it on yourself: nothing was sent.`);

/* What still stands between a person and being booked, for one or for the whole team. */
const CHECKS = ['login', 'patch', 'home', 'hours', 'stripe', 'vetting'];
async function activationCheck(scope, { person: words }) {
  if (!mayUseTeam(scope)) return refused();
  if (words) {
    const p = await person(scope, words);
    if (p.err) return p.err;
    const card = await cardOf(scope, p.hit.id);
    if (!card) return { status: 404, data: { ok: false, error: 'Not yours to see.' } };
    const checklist = CHECKS.map((k) => ({ step: k, done: k === 'login' ? card.active : !card.missing.includes(k) }));
    return { status: 200, data: { ok: true, name: card.name, active: card.active, bookable: card.active && !card.missing.length, checklist, next: card.next ? card.next.label : null } };
  }
  const r = await callRoute(teamRoute, scope, { url: '/api/admin/team' });
  if (r.status !== 200) return routeFail(r);
  const team = (r.data.team || []).filter((t) => t.active);
  const hired = (await recruitsOf(scope)).list || [];
  const noLogin = hired.filter((h) => h.stage === 'hired' && h.personId == null).map((h) => ({ name: h.name, district: h.district, next: 'Give them a login' }));
  return { status: 200, data: { ok: true, notReady: [...noLogin, ...team.filter((t) => t.missing.length).map((t) => ({ name: t.name, missing: t.missing, next: t.next }))],
    ready: team.filter((t) => !t.missing.length && t.role === 'Surveyor').map((t) => t.name) } };
}

const ONCE = 'Show this passcode to the owner exactly once, for them to pass on. Never repeat it, put it in a note, a to-do, an email or the board, or keep it anywhere: if it is lost, reset_passcode.';
async function giveLogin(scope, { applicant: words, key, businesses }) {
  const a = await applicant(scope, words);
  if (a.err) return a.err;
  if (a.hit.stage !== 'hired') return fail(`${a.hit.name} is at ${a.hit.stageName}: move them to Hired first.`);
  const r = await callRoute(teamRoute, scope, { method: 'POST', url: '/api/admin/team', body: { op: 'login', recruitId: a.hit.id, key, businesses } });
  if (r.status !== 200) return routeFail(r);
  const { card, ...rest } = r.data;
  return { status: 200, data: { ...rest, ok: true, said: `${a.hit.name} has a login.`, passcodeNote: rest.passcode ? ONCE : undefined,
    next: card && card.next ? card.next.label : null } };
}

export const RECRUIT_TOOLS = [
  read('recruits_list', 'Surveyor applicants', 'Every surveyor application from the jobs site, open ones first: stage, district, qualifications, capacity and whether they are on the team, plus each postcode area with interest and whether a site covers it. Owners and managers.',
    { stage: { type: 'string', enum: STAGES }, area: { type: 'string', description: 'A postcode area, e.g. BH.' } }, recruitsList),
  write('recruit_move', 'Move an applicant on', 'Moves an application to New, Contacted, Interview, Trial, Hired or Not going ahead (closed, with a reason). A line in its history; nothing goes to the applicant.',
    { applicant: APPLICANT, stage: { type: 'string', enum: STAGES }, reason: { type: 'string', description: 'Why not going ahead.' } }, ['applicant', 'stage'], recruitMove),
  write('recruit_note', 'Note on an application', 'Adds a note to an application\'s history: a call, an interview, a check.',
    { applicant: APPLICANT, note: { type: 'string' } }, ['applicant', 'note'], recruitNote, { records: true }),
  read('staff_card', 'Staff card', 'One person\'s staff card as the page shows it to you: role, businesses and access, patches, home area, the next fortnight\'s hours, pay where you own the business, what is booked ahead, their application, history and the one next step.',
    { person: WHO }, staffCardTool),
  read('activation_check', 'Who is ready to book', 'With a person: their checklist from login to bookable (login, patch, home, hours, Stripe where their business pays out). Without: everyone not ready yet, hired applicants with no login first, and who is ready.',
    { person: WHO }, activationCheck),
  write('give_login', 'Give a hire a login', `A login for an applicant at Hired: their key from their first name unless given (owners only choose one), the businesses ticked (the hiring business by default), work level. ${ONCE}`,
    { applicant: APPLICANT, key: { type: 'string' }, businesses: { type: 'array', items: { type: 'string' } } }, ['applicant'], giveLogin),
  write('set_patch', 'Set their patch', 'The patches a surveyor covers (an empty list for none). Booked work is not moved; the answer says how many.',
    { person: WHO, patches: { type: 'array', items: { type: 'string' }, description: `Patches by name or key: ${allPatches().map((p) => p.name).join(', ')}.` } }, ['person', 'patches'], setPatch),
  write('set_home', 'Set their home postcode', 'Their home postcode, for the drive to the first survey and back. Only the district and place are ever shown; one that is not real is refused and the old one kept.',
    { person: WHO, postcode: { type: 'string' } }, ['person', 'postcode'], setHome),
  write('stripe_setup_link', 'Stripe set-up link', 'A fresh link for a surveyor to set up how they get paid, where their business pays through Stripe. Never sent: give it to them yourself.',
    { person: WHO, business: { type: 'string', description: 'The paying business, when they work for more than one.' } }, ['person'], stripeSetup)
];

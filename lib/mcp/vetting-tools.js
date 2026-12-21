/**
 * Vetting from the assistant (Dot's W3, the owner, 21 Dec 2026): what each surveyor's vetting holds, a check
 * recorded with its evidence's reference and expiry, and who must be vetted. A surveyor marked vetting_required is
 * never offered a time until every check is in and in date (lib/vetting.js, mayGo in lib/patches.js).
 *
 * The staff card's rules (lib/staff-rights.js): whoever may change a person's card records their checks; only the
 * owners choose who must be vetted. A surveyor's own assistant sees none of it.
 */
import { query } from '../db.js';
import { record } from '../audit.js';
import { read, write, fail } from './shared.js';
import { person } from './recruit-tools.js';
import { peopleRows } from '../staff-view.js';
import { canSee, canEditWork, mayUseTeam } from '../staff-rights.js';
import { loadStaff, forgetStaff } from '../staff.js';
import { noteOn, byOf } from '../staff-change.js';
import { londonToday } from '../pipeline.js';
import { ownsBusiness } from '../survey-brands.js';
import { CHECKS, KINDS, statusOf, validateCheck, recordCheck } from '../vetting.js';

const WHO = { type: 'string', description: 'Their full name, key, email or mobile.' };
const refused = () => ({ status: 403, data: { ok: false, error: 'Vetting is for whoever runs a business.' } });
const owners = (scope) => Boolean(scope && (scope.isAdmin || ownsBusiness(scope, 'damp')));

async function vettingStatus(scope, { person: words }) {
  if (!mayUseTeam(scope)) return refused();
  const today = londonToday();
  if (words) {
    const p = await person(scope, words);
    if (p.err) return p.err;
    if (!p.hit.key) return fail(`${p.hit.name} has no surveyor key, so no vetting.`);
    const s = await statusOf(p.hit.key, p.hit.vetting_required, today);
    return { status: 200, data: { ok: true, name: p.hit.name, ...s,
      said: !s.required ? `${p.hit.name} is not gated by vetting (worked before it began).` : s.vetted ? `${p.hit.name} is vetted and may be offered.` : `${p.hit.name} is not offered until: ${s.gaps.map((k) => CHECKS[k].name).join('; ')}.` } };
  }
  const people = (await peopleRows()).filter((p) => p.active && p.key && canSee(scope, p));
  const out = [];
  for (const p of people) {
    const s = await statusOf(p.key, p.vetting_required, today);
    if (s.gaps.length && s.required) out.push({ name: p.name, blocked: true, gaps: s.gaps });
    else if (s.expiringSoon.length) out.push({ name: p.name, blocked: false, expiringSoon: s.checks.filter((c) => c.state === 'expiring').map((c) => ({ kind: c.kind, expiresOn: c.expiresOn })) });
  }
  return { status: 200, data: { ok: true, needsYou: out, checks: KINDS.map((k) => ({ kind: k, name: CHECKS[k].name, expires: CHECKS[k].expires })),
    tip: out.length ? 'Blocked ones are never offered a time. Expiring ones are blocked the day after.' : 'Everyone gated is vetted and in date.' } };
}

async function recordCheckTool(scope, args) {
  const p = await person(scope, args.person);
  if (p.err) return p.err;
  if (!canEditWork(scope, p.hit)) return { status: 403, data: { ok: false, error: 'You cannot change this card.' } };
  if (!p.hit.key) return fail(`${p.hit.name} has no surveyor key.`);
  const today = londonToday();
  const v = validateCheck(args, today);
  if (v.error) return fail(v.error);
  const by = byOf(scope);
  await recordCheck(p.hit.key, v.value, by);
  await noteOn(p.hit.id, by, `Vetting: ${CHECKS[v.value.kind].name} recorded by ${by}${v.value.ends ? `, runs out ${v.value.ends}` : ''}.`);
  await record({ scope, entity: 'person', entityId: p.hit.id, action: 'vetting_check', before: null, after: { kind: v.value.kind, done: v.value.done, ends: v.value.ends } });
  forgetStaff();
  await loadStaff({ fresh: true });
  const s = await statusOf(p.hit.key, p.hit.vetting_required, today);
  return { status: 200, data: { ok: true, said: `${CHECKS[v.value.kind].name} recorded for ${p.hit.name}.`, vetted: s.vetted, stillNeeded: s.gaps } };
}

async function setRequired(scope, { person: words, required }) {
  if (!owners(scope)) return { status: 403, data: { ok: false, error: 'Only the owners choose who must be vetted.' } };
  const p = await person(scope, words);
  if (p.err) return p.err;
  const want = required !== false;
  if (Boolean(p.hit.vetting_required) === want) return { status: 200, data: { ok: true, said: `No change: ${p.hit.name} ${want ? 'is already' : 'is not'} gated by vetting.` } };
  await query('update people set vetting_required = $2 where id = $1', [p.hit.id, want]);
  await noteOn(p.hit.id, byOf(scope), `Vetting ${want ? 'required before they are offered' : 'no longer required'}, by ${byOf(scope)}.`);
  forgetStaff();
  return { status: 200, data: { ok: true, said: `${p.hit.name} ${want ? 'must now be vetted before being offered' : 'is no longer gated by vetting'}.` } };
}

export const VETTING_TOOLS = [
  read('vetting_status', 'Vetting', `With a person: each check (${KINDS.join(', ')}) done, missing, expired or expiring within 30 days, and whether they may be offered. Without: everyone blocked or with a check running out soon.`,
    { person: WHO }, vettingStatus),
  write('record_check', 'Record a vetting check', 'Records one check for a surveyor: when it was done, when it runs out (insurance must say), and where the evidence is kept (a certificate number, the email it came in or the file name; never the document). The latest of each kind counts; the answer says what is still needed.',
    { person: WHO, kind: { type: 'string', enum: KINDS }, done_on: { type: 'string', description: 'YYYY-MM-DD, today if left out.' }, expires_on: { type: 'string', description: 'YYYY-MM-DD.' },
      reference: { type: 'string' }, note: { type: 'string' } }, ['person', 'kind', 'reference'], recordCheckTool),
  write('vetting_required', 'Must be vetted', 'Owners only. Whether this person must be vetted before they are offered a time. Every hire given a login from Recruits is, from the start.',
    { person: WHO, required: { type: 'boolean' } }, ['person', 'required'], setRequired)
];

/**
 * A staff card's login: given to a hired applicant, a new passcode, turned off and back on, and the Stripe
 * set-up link (the owner, 21 Dec 2026: "they'll need their login where they set hours").
 *
 * A passcode is made by lib/people-admin.js (six random digits, unique, stored only as its hash) and handed
 * back once in the answer for the owner to pass on: never in a history line, an audit row or a log, so a lost
 * one is reset, not recovered, and a reset ends every sign in made with the old one. Each person's key (who
 * they are on the diary and payouts) is never shared: a second Tom is given "tomb" before he can sign in.
 * Turning a login off never deletes: with surveys or holds still to come it is refused with the list until
 * the owner says go ahead; once off they drop off every list for new bookings, their sessions end, and their
 * history, past surveys and fees owed stay, as they were.
 */
import { query, queryOne } from './db.js';
import { record } from './audit.js';
import { newPasscode, hashPasscode, createPerson, setPasscodeHash, endConnectors, keyTaken, keyFromName, describe, LEVELS } from './people-admin.js';
import { KEY_RE, forgetStaff } from './staff.js';
import { grantsAllowed } from './staff-rights.js';
import { aheadOf } from './staff-view.js';
import { noteOn } from './staff-change.js';
import { setupLink } from './payouts.js';
import { payBusinessesOf } from './staff-pay.js';
import { RECRUITING, sitesOf, ownsBusiness } from './survey-brands.js';
import { siteBase } from './alert-words.js';

const phoneOf = (v) => String(v || '').replace(/[^\d+]/g, '').replace(/^\+44/, '0').replace(/^44(?=7)/, '0');

/** The person already on the team with this applicant's phone or email, if any. */
export async function teamMatch(r) {
  return queryOne(`select id, name from people where (phone is not null and phone = $1) or (email is not null and lower(email) = lower($2)) order by active desc, id limit 1`,
    [phoneOf(r.phone), String(r.email || '')]);
}

/** A login for a hired applicant: their own key and passcode, the businesses the viewer gives them, work level. */
export async function giveLogin(scope, { recruitId, key, businesses, level = 'work' } = {}, by) {
  const r = await queryOne('select id, name, phone, email, stage, person_id from recruits where id = $1', [Number(recruitId) || 0]);
  if (!r) return { error: 'No such applicant.', status: 404 };
  if (r.person_id) return { error: 'They already have a login.', personId: Number(r.person_id) };
  if (r.stage !== 'hired') return { error: 'Move them to Hired first.' };
  const same = await teamMatch(r);
  if (same) return { error: `${same.name} is already on the team with that phone or email.`, personId: Number(same.id) };
  /* Only the owners choose a key; a manager's hire takes the one from their first name, so nobody can be handed
     another surveyor's diary and pay by typing it. A key already on the diary is refused unless the owners name it. */
  if (key && !scope.isAdmin) return { error: 'Only the owners choose a key.', status: 403, field: 'key' };
  const k = String(key || keyFromName(r.name)).trim().toLowerCase();
  if (!KEY_RE.test(k)) return { error: 'Their key is letters only, like "tomb".' };
  const held = await keyTaken(k, { diary: !(key && scope.isAdmin) });
  if (held) return { error: `${held.name} is already "${k}" on the diary. Give them their own, like "${k}b".`, field: 'key' };
  const list = [...new Set((Array.isArray(businesses) && businesses.length ? businesses : sitesOf(RECRUITING)).map(String))];
  if (!LEVELS.includes(level)) return { error: 'Level is work or manage.' };
  if (!grantsAllowed(scope, Object.fromEntries(list.map((s) => [s, level])))) return { error: 'You can only give access to the businesses you manage.', status: 403 };
  const passcode = await newPasscode();
  const id = await createPerson({ name: r.name, grants: list, level, passcodeHash: await hashPasscode(passcode), key: k, phone: phoneOf(r.phone) || null, email: r.email || null });
  /* A hire is vetted before any customer is offered them (lib/vetting.js). */
  await query('update people set vetting_required = true where id = $1', [id]);
  await query('update recruits set person_id = $2, history = history || $3::jsonb, updated_at = now() where id = $1',
    [r.id, id, JSON.stringify([{ at: new Date().toISOString(), by, note: 'Given a login.' }])]);
  await noteOn(id, by, `Login given by ${by}, as "${k}" for ${list.join(', ')} (${level}).`);
  await record({ scope, entity: 'person', entityId: id, action: 'person_create', before: null, after: await describe(id) });
  return { ok: true, personId: id, passcode, said: `${r.name} can sign in now. Their passcode shows once: copy it before you close this.` };
}

/** A new passcode, shown once; every sign in with the old one ends now. */
export async function resetLogin(scope, p, by) {
  if (!p.active) return { error: 'Their login is off. Turn it on first.' };
  const passcode = await newPasscode();
  await setPasscodeHash(p.id, await hashPasscode(passcode));
  await noteOn(p.id, by, `Passcode reset by ${by}.`);
  await record({ scope, entity: 'person', entityId: p.id, action: 'person_passcode_reset', before: null, after: { id: p.id, name: p.name } });
  return { ok: true, passcode, said: `New passcode for ${p.name}. It shows once, and their old one has stopped working.` };
}

/** Off (never deleted): refused with what is still booked for them, unless the owner says go ahead. */
export async function turnOff(scope, p, { force = false } = {}, by) {
  if (!p.active) return { ok: true, said: 'Already off.' };
  const ahead = await aheadOf(p.key);
  if (ahead.length && force !== true) {
    return { error: `${p.name} still has ${ahead.length} booked or held to come. Hand them over first, or turn the login off anyway.`, ahead: ahead.map(({ postcode, ...a }) => a), needsForce: true };
  }
  const before = await describe(p.id);
  await noteOn(p.id, by, `Login turned off by ${by}${ahead.length ? `, with ${ahead.length} still booked or held` : ''}.`, 'active = false');
  await endConnectors(p.id);
  forgetStaff();
  await record({ scope, entity: 'person', entityId: p.id, action: 'person_deactivate', before, after: await describe(p.id) });
  return { ok: true, said: `${p.name} can no longer sign in, and is not offered for new bookings. Their history and fees stay.` };
}

export async function turnOn(scope, p, by) {
  if (p.active) return { ok: true, said: 'Already on.' };
  await noteOn(p.id, by, `Login turned back on by ${by}.`, 'active = true');
  await record({ scope, entity: 'person', entityId: p.id, action: 'person_reactivate', before: null, after: await describe(p.id) });
  forgetStaff();
  return { ok: true, said: `${p.name} can sign in again with their passcode.` };
}

/** A fresh Stripe set-up link for this person's key (links expire fast), for the owners to send: never sent here. */
export async function stripeLink(scope, p, business, back) {
  const list = payBusinessesOf(p.grants);
  const b = list.includes(business) ? business : list[0];
  if (!b) return { error: 'None of their businesses pays through Stripe.' };
  if (!ownsBusiness(scope, b)) return { error: 'Their pay is for the owners.', status: 403 };
  if (!p.key) return { error: 'Give them a key first.' };
  const out = await setupLink(p.key, siteBase(), { business: b, back }).catch((err) => ({ error: `Stripe refused it: ${err.message}` }));
  if (out.error) return out;
  return { ok: true, url: out.url };
}

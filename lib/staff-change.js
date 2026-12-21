/**
 * Changes on a staff card: where they work (patches, home), how to reach them, their name, what they hold.
 * Each change writes only its own fields and adds its line to the card's history in the same statement, so
 * two owners on one card at once each keep their change and both lines (the owner, 21 Dec 2026). Nothing
 * booked ever moves: a patch or home changed under surveys and holds already booked says how many, and
 * leaves them. Who may do what is lib/staff-rights.js; the route checks it before calling here.
 */
import { query } from './db.js';
import { places } from './travel.js';
import { patchOf } from './patches.js';
import { LEVELS } from './people-admin.js';
import { forgetStaff, allPatches, patchName } from './staff.js';
import { grantsAllowed } from './staff-rights.js';
import { aheadOf } from './staff-view.js';

const FULL = /^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const tidy = (pc) => String(pc || '').toUpperCase().replace(/\s+/g, '');
const pretty = (pc) => `${pc.slice(0, -3)} ${pc.slice(-3)}`;
const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;

/** The first name of whoever is signed in, for the history: "Scott", or the owners' code's own name. */
export const byOf = (scope) => String((scope && scope.name) || 'Owners').trim().split(/\s+/)[0];

/** Adds one line to a person's history (and sets what else is given, in the same statement). */
export async function noteOn(id, by, note, sets = '', params = []) {
  const line = JSON.stringify([{ at: new Date().toISOString(), by, note }]);
  await query(`update people set history = history || $2::jsonb${sets ? `, ${sets}` : ''} where id = $1`, [id, line, ...params]);
  forgetStaff();
}

/* Surveys and holds already booked that a change leaves where they are, in words, or ''. */
function leftAsTheyAre(list) {
  if (!list.length) return '';
  const s = list.filter((a) => a.kind === 'survey').length, h = list.length - s;
  return ` ${[s ? plural(s, 'survey') : '', h ? plural(h, 'hold') : ''].filter(Boolean).join(' and ')} already booked stay as they are.`;
}

/** The patches they cover, any of the registry's; none is an empty list. */
export async function setPatches(p, list, by) {
  const known = allPatches().map((x) => x.key);
  const want = [...new Set((Array.isArray(list) ? list : []).map(String))];
  if (want.some((k) => !known.includes(k))) return { error: 'Pick from the patches listed.' };
  const outside = (await aheadOf(p.key)).filter((a) => { const pc = patchOf(a.postcode); return pc && !want.includes(pc); });
  const words = want.length ? want.map(patchName).join(' and ') : 'no patch';
  await noteOn(p.id, by, `Patch set to ${words} by ${by}.`, 'patches = $3::text[]', [want]);
  return { ok: true, said: `Patch: ${words}.${leftAsTheyAre(outside)}` };
}

/* Where a postcode is: postcodes.io's parish or ward, else the district alone. Never in tests. */
async function placeName(pc, fetchImpl = fetch) {
  if (process.env.NODE_TEST_CONTEXT) return null;
  try {
    const r = await fetchImpl(`https://api.postcodes.io/postcodes/${encodeURIComponent(pc)}`, { signal: AbortSignal.timeout(3000) });
    const x = r.ok ? (await r.json()).result : null;
    return x ? String(x.parish || x.admin_ward || x.admin_district || '').replace(/,? unparished area$/i, '').trim() || null : null;
  } catch { return null; }
}

/** Their home postcode, looked up into a place; refused plainly (the old one kept) when it is not real. '' removes it. */
export async function setHome(p, postcode, by, { fetchImpl } = {}) {
  const pc = tidy(postcode);
  if (!pc) {
    await noteOn(p.id, by, `Home postcode taken off by ${by}.`, "home_postcode = '', home_area = null, home_lat = null, home_lon = null");
    return { ok: true, said: 'Home taken off: their day starts at their first survey.' };
  }
  if (!FULL.test(pc)) return { error: 'Give their full home postcode, like ME19 4AA.' };
  const at = (await places([pc], fetchImpl ? { fetchImpl } : undefined)).get(pc);
  if (!at) return { error: `We could not find ${pretty(pc)}. Check it and try again.` };
  const district = pc.slice(0, -3);
  const area = (await placeName(pc, fetchImpl)) || district;
  const ahead = (await aheadOf(p.key)).filter((a) => a.kind === 'survey');
  await noteOn(p.id, by, `Home set to ${district}, ${area} by ${by}.`, 'home_postcode = $3, home_area = $4, home_lat = $5, home_lon = $6', [pretty(pc), area, at.lat, at.lon]);
  return { ok: true, said: `Home: ${district}, ${area}.${ahead.length ? ` ${plural(ahead.length, 'survey')} already booked keep their times.` : ''}` };
}

/** Their phone and email, for the Call, Text and Email chips. */
export async function setContact(p, { phone, email }, by) {
  const ph = String(phone || '').replace(/[^\d+]/g, '').replace(/^\+44/, '0').replace(/^44(?=7)/, '0');
  const em = String(email || '').trim().toLowerCase().slice(0, 160);
  if (ph && !/^0\d{10}$/.test(ph)) return { error: 'Give a UK number, 11 digits.' };
  if (em && !EMAIL.test(em)) return { error: 'Give an email address.' };
  await noteOn(p.id, by, `Contact details changed by ${by}.`, 'phone = $3, email = $4', [ph || null, em || null]);
  return { ok: true, said: 'Contact details saved.' };
}

/** A new name; their key never changes, so their diary, hours and payouts stay theirs. */
export async function rename(p, name, by) {
  const clean = String(name || '').trim().replace(/\s+/g, ' ').slice(0, 80);
  if (clean.length < 2) return { error: 'Give their name.' };
  if (clean === p.name) return { ok: true, said: 'No change.' };
  await noteOn(p.id, by, `Renamed from ${p.name} to ${clean} by ${by}. Still "${p.key}" on the diary.`, 'name = $3', [clean]);
  return { ok: true, said: `Now ${clean}, still "${p.key}" on the diary.` };
}

/** What they hold, one business at a time ({ slug: 'work' | 'manage' | null }); businesses not named are left. */
export async function setAccess(scope, p, changes, by) {
  const entries = Object.entries(changes && typeof changes === 'object' ? changes : {});
  if (!entries.length) return { error: 'Nothing to change.' };
  if (!grantsAllowed(scope, changes)) return { error: 'You can only give access to the businesses you manage.', status: 403 };
  if (entries.some(([, l]) => l !== null && !LEVELS.includes(l))) return { error: 'Each is work, manage or none.' };
  const after = new Map(p.grants.map((g) => [g.slug, g.level]));
  for (const [slug, level] of entries) { if (level) after.set(slug, level); else after.delete(slug); }
  if (!after.size) return { error: 'They would hold nothing: turn their login off instead.' };
  for (const [slug, level] of entries) {
    if (level) await query(`insert into grants (person_id, business_slug, level) values ($1, $2, $3) on conflict (person_id, business_slug) do update set level = excluded.level`, [p.id, slug, level]);
    else await query('delete from grants where person_id = $1 and business_slug = $2', [p.id, slug]);
  }
  const words = entries.map(([slug, level]) => `${slug} ${level || 'taken away'}`).join(', ');
  await noteOn(p.id, by, `Access changed by ${by}: ${words}.`);
  return { ok: true, said: 'Access saved. It takes effect on their next tap.' };
}

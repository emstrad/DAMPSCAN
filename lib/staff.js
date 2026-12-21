/**
 * Who surveys, where they cover and where their day starts, read from the staff card (the owner,
 * 21 Dec 2026: "instead of adding the patch and area in different places, create a staff card").
 * Each person is known by their surveyor key (people.surveyor_key: "tom", or "tomb" for a second Tom),
 * the key jobs.surveyor, hours, holds and payouts already use, so a rename never moves their diary.
 *
 * The booking engine asks these questions synchronously, many times a request, so the table is read once
 * (loadStaff, kept a minute) and the answers come from memory. Every async caller awaits loadStaff() first.
 * Before it has been read, or when the table cannot be reached (a unit test without a database), the
 * owners' rule from before the card stands: Tom London, Ben and Ronnie Kent, their home areas below. A
 * person whose patches were never set keeps that rule too; set on the card, the card wins.
 */
import { query } from './db.js';
import { VETTED_SQL, KINDS } from './vetting.js';
import { SURVEY_SITES, SURVEY_BRANDS, DAMP_GROUP, siteOfPatch } from './survey-brands.js';

/* The owners' rule before the staff card, kept as the fallback (areas only: the repo is public). */
export const FALLBACK_PATCHES = { tom: ['london'], ben: ['kent'], ronnie: ['kent'] };
export const FALLBACK_HOMES = {
  ben: { area: 'West Malling', lat: 51.2937, lon: 0.4104 },
  ronnie: { area: 'West Malling', lat: 51.2937, lon: 0.4104 },
  tom: { area: "Shooter's Hill", lat: 51.4685, lon: 0.0730 }
};
export const FALLBACK_SURVEYORS = ['scott', 'tom', 'ben', 'ronnie'];
const TTL_MS = 60 * 1000;
export const KEY_RE = /^[a-z][a-z-]{1,30}$/;

let cache = null;
let readAt = 0;

/** Every patch a surveyor can be given, from the registry: London and Kent, then each survey company's own. */
export function allPatches() {
  const seen = [];
  for (const s of [...DAMP_GROUP, ...SURVEY_SITES]) { const p = SURVEY_BRANDS[s].patch; if (p && !seen.includes(p)) seen.push(p); }
  return seen.map((key) => ({ key, name: SURVEY_BRANDS[siteOfPatch(key)].label }));
}
export const patchName = (key) => (allPatches().find((p) => p.key === key) || { name: key }).name;

/** Reads the staff table (once a minute). Never throws: unreachable, the fallback stands. */
export async function loadStaff({ fresh = false } = {}) {
  if (!fresh && cache && Date.now() - readAt < TTL_MS) return cache;
  try {
    const rows = await query(`select p.surveyor_key as key, p.active, p.is_admin, p.patches, p.home_area, p.home_postcode, p.home_lat, p.home_lon,
        exists (select 1 from grants g where g.person_id = p.id and g.business_slug = any($1::text[])) as surveys, ${VETTED_SQL} as vetted
      from people p where p.surveyor_key is not null`, [SURVEY_SITES, KINDS]);
    const by = new Map();
    for (const r of rows) by.set(r.key, { key: r.key, active: Boolean(r.active), surveys: Boolean(r.surveys || r.is_admin), vetted: r.vetted !== false, patches: r.patches,
      home: r.home_lat != null && r.home_lon != null ? { area: r.home_area || String(r.home_postcode || '').split(' ')[0], lat: Number(r.home_lat), lon: Number(r.home_lon) }
        : r.home_postcode === '' ? 'none' : null });
    cache = by;
  } catch {
    cache = new Map();
  }
  readAt = Date.now();
  return cache;
}

/** After a card is changed, the next question reads the table again. */
export function forgetStaff() { cache = null; readAt = 0; }

const row = (key) => (cache && key ? cache.get(String(key).toLowerCase()) : null) || null;

/** The patches this surveyor covers: the card's list, else the old rule, else none. */
export function patchesOf(key) {
  const r = row(key);
  if (r && Array.isArray(r.patches)) return r.patches;
  return FALLBACK_PATCHES[String(key || '').toLowerCase()] || [];
}

/** Where their day starts: { area, lat, lon }, the area only ever shown. */
export function homeOf(key) {
  const r = row(key);
  if (r && r.home === 'none') return null;
  if (r && r.home) return r.home;
  return FALLBACK_HOMES[String(key || '').toLowerCase()] || null;
}

/** Whether this key may be offered and booked: a person turned off never is. */
export function isActiveSurveyor(key) {
  const k = String(key || '').toLowerCase();
  const r = row(k);
  if (r) return r.active && (r.surveys || FALLBACK_SURVEYORS.includes(k));
  return FALLBACK_SURVEYORS.includes(k);
}

/** Whether this surveyor's vetting is complete and in date (lib/vetting.js); true for anyone not gated. */
export function isVetted(key) { const r = row(key); return !r || r.vetted !== false; }

/** Every surveyor who can be booked now, the old four first. */
export function surveyorKeys() {
  const out = FALLBACK_SURVEYORS.filter(isActiveSurveyor);
  for (const r of (cache || new Map()).values()) if (r.active && r.surveys && !out.includes(r.key)) out.push(r.key);
  return out;
}

/** Every home in use, for learning the road times from them. */
export const allHomes = () => surveyorKeys().map(homeOf).filter(Boolean);

/** Each patch somebody active covers. */
export const coveredPatches = () => new Set(surveyorKeys().filter(isVetted).flatMap(patchesOf));

/** The key a signed-in person answers to: their card's, else their first name (a scope made by hand). */
export const keyOf = (scope) => (!scope || scope.personId == null ? null
  : scope.key !== undefined ? scope.key : String(scope.name || '').trim().split(/\s+/)[0].toLowerCase() || null);

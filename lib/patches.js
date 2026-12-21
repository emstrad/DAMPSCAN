/**
 * Who covers where, set on each surveyor's staff card (lib/staff.js; Tom
 * London, Ben and Ronnie Kent until changed there; a surveyor may cover
 * more than one). Anyone can still go anywhere (the team confirms every website
 * request and can hand it over), so this only decides who is tried first.
 * Areas from the postcode alone: the London districts, and Kent's ME, TN,
 * CT and its DA towns (Dartford, Swanley, Gravesend); Bexley's DA districts
 * count as London.
 */
import { SURVEY_BRANDS, SURVEY_SITES, DAMP_GROUP } from './survey-brands.js';
import { patchesOf, isActiveSurveyor, isVetted, coveredPatches } from './staff.js';
const LONDON = new Set(['E', 'EC', 'N', 'NW', 'SE', 'SW', 'W', 'WC', 'BR', 'CR', 'EN', 'HA', 'IG', 'KT', 'RM', 'SM', 'TW', 'UB']);
const KENT = new Set(['ME', 'TN', 'CT']);
const KENT_DA = new Set([1, 2, 3, 4, 9, 10, 11, 12, 13]);
/* Each survey company's own patch from its postcode areas (lib/survey-brands.js: BH Damp Survey, every BH
   postcode). Nobody covers one until a surveyor there has hours, so its enquiries are confirmed by phone. */
const OWN_PATCH = new Map(SURVEY_SITES.flatMap((s) => (SURVEY_BRANDS[s].postcodes || []).map((a) => [a, SURVEY_BRANDS[s].patch])));

/** 'london', 'kent', a survey company's own patch ('bournemouth') or null for a postcode. */
export function patchOf(postcode) {
  const m = /^([A-Z]{1,2})(\d{1,2})/.exec(String(postcode || '').toUpperCase().replace(/\s+/g, ''));
  if (!m) return null;
  if (m[1] === 'DA') return KENT_DA.has(Number(m[2])) ? 'kent' : 'london';
  return LONDON.has(m[1]) ? 'london' : KENT.has(m[1]) ? 'kent' : OWN_PATCH.get(m[1]) || null;
}

/**
 * A survey company's own work goes only to its own surveyors (the owner, 20 Dec 2026: a BH enquiry was
 * offered a Kent surveyor's 11am): for one of its sites, or a postcode in its patch, the patches that may
 * go, else null (anyone, patch first). With nobody in that patch no time is offered, and the customer
 * is called instead.
 */
export function patchesOnly(postcode, sites = []) {
  const own = new Set(sites.length && sites.every((s) => !DAMP_GROUP.includes(s)) ? sites.map((s) => (SURVEY_BRANDS[s] || {}).patch).filter(Boolean) : []);
  const p = patchOf(postcode);
  if (p && [...OWN_PATCH.values()].includes(p)) own.add(p);
  return own.size ? own : null;
}
/** Whether this surveyor may be offered here: turned off never; else any of their patches, or anyone where nothing is only its own. */
export const mayGo = (surveyor, postcode, sites) => {
  /* Never offered until their vetting is in and in date (lib/vetting.js). */
  if (!isActiveSurveyor(surveyor) || !isVetted(surveyor)) return false;
  const only = patchesOnly(postcode, sites);
  return !only || patchesOf(surveyor).some((p) => only.has(p));
};

/** Whether this surveyor covers this postcode (true when the area is unknown). */
export const covers = (surveyor, postcode) => { const p = patchOf(postcode); return !p || patchesOf(surveyor).includes(p); };

/** The patch nobody covers yet among these sites' own patches ('bournemouth' until a surveyor there has one), or null. */
export const uncovered = (sites) => { const have = coveredPatches(); return (sites || []).map((s) => (SURVEY_BRANDS[s] || {}).patch).find((p) => p && !have.has(p)) || null; };


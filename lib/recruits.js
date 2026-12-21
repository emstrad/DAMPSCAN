/**
 * Surveyor applications (the owner, 20 Dec 2026): the apply form on dampsurveyorjobs.co.uk, a site in
 * its own branding that names none of ours, lands here, and the owners work each one on the Recruits
 * page, reached from every business (the owner, 21 Dec 2026: "a Recruits tab that links to all
 * businesses"): New, Contacted, Interview, Trial, Hired, Not going ahead; hired, a login on their staff card. One alert per
 * application, first name and district only; nothing is ever sent to the applicant by itself.
 */
import { query, queryOne } from './db.js';
import { notify } from './notify.js';
import { RECRUITING } from './survey-brands.js';
import { patchOf } from './patches.js';

export const STAGES = ['new', 'contacted', 'interview', 'trial', 'hired', 'closed'];
export const STAGE_NAMES = { new: 'New', contacted: 'Contacted', interview: 'Interview', trial: 'Trial', hired: 'Hired', closed: 'Not going ahead' };
export const QUALS = ['CSRT', 'CSSW', 'FODCS', 'Other'];
export const CAPACITY = { spare: 'Spare days only', part: '2 to 3 days a week', full: 'Full week' };
export const REGIONS = ['Hampshire and Dorset', 'Kent', 'London', 'Surrey and Sussex', 'Essex and Herts', 'East Anglia', 'South West', 'Midlands', 'North', 'Wales or Scotland'];

const clip = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Checks an application; { value } or { errors } by field, in the words the form shows. */
export function validateApply(body = {}) {
  const errors = {};
  const name = clip(body.name, 80);
  /* UK numbers as typed (spaces, +44), stored as 07... so the same person is found again. */
  const phone = String(body.phone || '').replace(/[^\d+]/g, '').replace(/^\+44/, '0').replace(/^44(?=7)/, '0');
  const email = clip(body.email, 160).toLowerCase();
  const district = clip(body.district, 8).toUpperCase().replace(/\s+/g, '');
  if (name.length < 2) errors.name = 'Give your full name.';
  if (!/^0\d{10}$/.test(phone)) errors.phone = 'Give a UK mobile, 11 digits.';
  if (!EMAIL.test(email)) errors.email = 'Give an email address.';
  if (!/^[A-Z]{1,2}\d[A-Z\d]?$/.test(district)) errors.district = 'Give your postcode district, like BH8.';
  if (body.consent !== true) errors.consent = 'Tick to confirm your insurance and that we may keep these details.';
  if (Object.keys(errors).length) return { errors };
  const quals = (Array.isArray(body.quals) ? body.quals : []).map(String).filter((q) => QUALS.includes(q));
  return { value: {
    name, phone, email, district,
    region: REGIONS.includes(body.region) ? body.region : null,
    quals,
    capacity: Object.hasOwn(CAPACITY, body.capacity) ? body.capacity : null
  } };
}

/** Saves an application and tells the owners once. The same email or phone within a day is one application. */
export async function apply(body, ipHash = null) {
  const { value, errors } = validateApply(body);
  if (errors) return { errors };
  const again = await queryOne(`select id from recruits where (lower(email) = $1 or phone = $2) and created_at > now() - interval '1 day'`, [value.email, value.phone]);
  if (again) return { id: Number(again.id), again: true };
  const r = await queryOne(`insert into recruits (name, phone, email, district, region, quals, capacity, ip_hash, history)
      values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb) returning id`,
    [value.name, value.phone, value.email, value.district, value.region, value.quals, value.capacity, ipHash,
      JSON.stringify([{ at: new Date().toISOString(), by: 'Website', note: 'Applied on the jobs site.' }])]);
  const first = value.name.split(/\s+/)[0];
  const quals = value.quals.length ? value.quals.join(', ') : 'no qualification ticked';
  await notify({ business: RECRUITING, kind: 'recruit', ref: Number(r.id), tags: 'construction_worker', priority: 4, path: '/recruits.html',
    title: 'New surveyor application', message: `${first}, ${value.district}: ${quals}${value.capacity ? `, ${CAPACITY[value.capacity].toLowerCase()}` : ''}.` })
    .catch((err) => console.warn('recruit alert failed:', err.message));
  return { id: Number(r.id) };
}

/** Every application, newest first, open ones before the closed and hired. */
export async function listRecruits() {
  /* Already on the team: given a login from here, or a person with the same phone or email (their card opens instead). */
  const rows = await query(`select r.id, r.created_at, r.updated_at, r.name, r.phone, r.email, r.district, r.region, r.quals, r.capacity, r.stage, r.closed_reason, r.history,
        coalesce(r.person_id, (select p.id from people p where p.phone = r.phone or lower(p.email) = lower(r.email) order by p.active desc, p.id limit 1)) as person_id
      from recruits r order by (r.stage in ('hired', 'closed')), r.created_at desc limit 300`);
  return rows.map((r) => ({
    id: Number(r.id), at: r.created_at, name: r.name, phone: r.phone, email: r.email, district: r.district, region: r.region,
    quals: r.quals || [], capacity: r.capacity ? CAPACITY[r.capacity] : null, stage: r.stage, stageName: STAGE_NAMES[r.stage],
    closedReason: r.closed_reason, history: r.history || [], personId: r.person_id == null ? null : Number(r.person_id),
    next: r.person_id == null && r.stage === 'hired' ? 'Give them a login' : null
  }));
}

/** Where interest is coming from (the owner, 20 Dec 2026: "it only takes one surveyor" to open an area):
    each postcode area with its applicants still in play, how many hired, and whether a site covers it yet. */
export function areasOf(recruits) {
  const by = new Map();
  for (const r of recruits) {
    if (r.stage === 'closed') continue;
    const area = (/^[A-Z]{1,2}/.exec(r.district || '') || [''])[0];
    if (!area) continue;
    const a = by.get(area) || { area, region: r.region, count: 0, hired: 0, covered: Boolean(patchOf(r.district)) };
    a.count += 1; if (r.stage === 'hired') a.hired += 1; if (!a.region) a.region = r.region;
    by.set(area, a);
  }
  return [...by.values()].sort((a, b) => Number(a.covered) - Number(b.covered) || b.count - a.count || a.area.localeCompare(b.area));
}

/** Moves an application on (a reason for Not going ahead), or adds a note; each a line in its history. */
export async function changeRecruit({ id, stage, note, reason }, by) {
  const r = await queryOne('select id, stage from recruits where id = $1', [Number(id) || 0]);
  if (!r) return { error: 'not_found' };
  if (stage != null && !STAGES.includes(stage)) return { error: 'bad_stage' };
  if (stage === 'closed' && !clip(reason, 200)) return { error: 'Give a reason.' };
  const line = stage && stage !== r.stage
    ? `Moved to ${STAGE_NAMES[stage]}${stage === 'closed' ? `: ${clip(reason, 200)}` : ''}.`
    : clip(note, 500);
  if (!line) return { error: 'Nothing to save.' };
  await query(`update recruits set stage = coalesce($2, stage), closed_reason = case when $2 = 'closed' then $3 when $2 is not null then null else closed_reason end,
      history = history || $4::jsonb, updated_at = now() where id = $1`,
    [r.id, stage && stage !== r.stage ? stage : null, clip(reason, 200) || null, JSON.stringify([{ at: new Date().toISOString(), by: by || 'Staff', note: line }])]);
  return { ok: true };
}

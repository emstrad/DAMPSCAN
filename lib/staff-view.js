/**
 * The team and each person's staff card, as the Recruits page reads them (the owner, 21 Dec 2026: "a staff
 * card, similar to the client card, where we cover everything on that staff member"). Everyone with a login,
 * those with something missing first: no patch, no home postcode, no hours in the next fortnight, Stripe not
 * ready where their business pays its surveyors. Only what the viewer may see (lib/staff-rights.js): a home is
 * its district and place, the full postcode to whoever may change it; pay to the business's owners alone.
 */
import { query, queryOne } from './db.js';
import { listHours } from './hours-store.js';
import { londonToday } from './pipeline.js';
import { SURVEY_SITES, SURVEY_BUSINESSES, RECRUITING, businessOf, sitesOf } from './survey-brands.js';
import { loadStaff, patchesOf, homeOf, allPatches, patchName, isVetted } from './staff.js';
import { canSee, canEditAccess, canEditWork, grantable, managedSlugs } from './staff-rights.js';
import { payPart } from './staff-pay.js';

const plusDays = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const district = (pc) => String(pc || '').trim().toUpperCase().split(/\s+/)[0].replace(/^([A-Z]{1,2}\d[A-Z\d]?)\d[A-Z]{2}$/, '$1');
const first = (name) => String(name || '').trim().split(/\s+/)[0];
export const NEXT = { login: 'Give them a login', patch: 'Set their patch', home: 'Add their home postcode', hours: 'Waiting on their hours', stripe: 'Send Stripe set-up', vetting: 'Finish their vetting' };

/** Every person, or one, with their grants. */
export async function peopleRows(id = null) {
  const rows = await query(`select p.id, p.name, p.surveyor_key as key, p.is_admin, p.active, p.phone, p.email, p.patches, p.home_postcode, p.home_area,
      p.history, p.created_at, p.last_login_at, p.vetting_required,
      coalesce((select json_agg(json_build_object('slug', g.business_slug, 'level', g.level) order by g.business_slug) from grants g where g.person_id = p.id), '[]'::json) as grants
    from people p where ($1::bigint is null or p.id = $1) order by p.active desc, lower(p.name), p.id`, [id]);
  return rows.map((r) => ({ ...r, id: Number(r.id), isAdmin: Boolean(r.is_admin), active: Boolean(r.active), grants: r.grants || [], history: r.history || [] }));
}

/** Owner, Manager or Surveyor: the tag beside their name. */
export const roleOf = (p) => (p.isAdmin ? 'Owner' : p.grants.some((g) => g.level === 'manage') ? 'Manager' : p.grants.some((g) => SURVEY_SITES.includes(g.slug)) ? 'Surveyor' : 'Staff');

/** The businesses they work for, a survey company once however many of its brands. */
async function businessNames(p) {
  const names = new Map((await query('select slug, name from businesses')).map((b) => [b.slug, b.name]));
  const out = [];
  for (const g of p.grants) {
    const b = businessOf(g.slug);
    const name = b ? SURVEY_BUSINESSES[b].name : names.get(g.slug) || g.slug;
    if (!out.includes(name)) out.push(name);
  }
  return out;
}

/** What a surveyor still needs, in the order the next step takes them. */
function missingFor(p, hoursKeys, ready) {
  if (!p.active || !p.grants.some((g) => SURVEY_SITES.includes(g.slug)) || !p.key) return [];
  const out = [];
  if (!patchesOf(p.key).length) out.push('patch');
  if (!homeOf(p.key)) out.push('home');
  if (!hoursKeys.has(p.key)) out.push('hours');
  const pays = [...new Set(p.grants.map((g) => businessOf(g.slug)).filter((b) => b && SURVEY_BUSINESSES[b].payouts))];
  if (pays.length && !ready.get(p.key)) out.push('stripe');
  if (!isVetted(p.key)) out.push('vetting');
  return out;
}

async function context() {
  const today = londonToday();
  const [hours, accounts] = await Promise.all([listHours(null, today, plusDays(today, 13)), query('select person, ready from payout_accounts'), loadStaff({ fresh: true })]);
  return { today, hours, hoursKeys: new Set(hours.map((h) => h.surveyor)), ready: new Map(accounts.map((a) => [a.person, Boolean(a.ready)])), accounts };
}

/** The Team view: everyone the viewer may see, something missing first, turned off last. */
export async function teamList(scope) {
  const [people, ctx] = await Promise.all([peopleRows(), context()]);
  const out = [];
  for (const p of people.filter((x) => canSee(scope, x))) {
    const missing = missingFor(p, ctx.hoursKeys, ctx.ready);
    const home = homeOf(p.key);
    out.push({ id: p.id, name: p.name, key: p.key, role: roleOf(p), active: p.active, businesses: await businessNames(p),
      patches: patchesOf(p.key).map(patchName), area: home ? home.area : null, missing, next: missing.length ? NEXT[missing[0]] : null });
  }
  return out.sort((a, b) => Number(!a.active) - Number(!b.active) || Number(!a.missing.length) - Number(!b.missing.length) || a.name.localeCompare(b.name));
}

/** The businesses this viewer may give a login for, by name, and the hiring business's own (ticked to start). */
export async function grantableNames(scope) {
  const names = new Map((await query('select slug, name from businesses where active order by slug')).map((b) => [b.slug, b.name]));
  return { grantable: grantable(scope).filter((s) => names.has(s)).map((s) => ({ slug: s, name: names.get(s) })), hiring: sitesOf(RECRUITING) };
}

/** Their surveys and holds still to come: what turning them off or moving their patch would leave behind. */
/* sites: a manager's card shows only what is booked in businesses they run (null for the owners). */
export async function aheadOf(key, today = londonToday(), sites = null) {
  if (!key) return [];
  const rows = await query(`select 'survey' as kind, job_date::text as date, to_char(job_time, 'HH24:MI') as time, customer_name as name, customer_postcode as postcode
      from jobs where lower(surveyor) = $1 and ($3::text[] is null or site = any($3)) and status = 'booked' and date_set and job_date >= $2::date
    union all
    select 'hold', l.pencil_date::text, to_char(l.pencil_time, 'HH24:MI'), l.first_name, l.postcode from leads l
      where lower(l.pencil_surveyor) = $1 and ($3::text[] is null or l.site = any($3)) and l.pencil_date >= $2::date and l.closed_at is null and not exists (select 1 from jobs j where j.lead_id = l.id)
    union all
    select 'hold', pencil_date::text, to_char(pencil_time, 'HH24:MI'), customer_name, customer_postcode from jobs
      where lower(pencil_surveyor) = $1 and ($3::text[] is null or site = any($3)) and pencil_date >= $2::date and status = 'booked' and (not date_set or job_time is null)
    order by 2, 3 nulls first`, [key, today, sites]);
  return rows.map((r) => ({ kind: r.kind, date: r.date, time: r.time, who: `${first(r.name) || 'A customer'}, ${district(r.postcode) || 'no postcode'}`, postcode: r.postcode }));
}

/** One person's card, or null when it is not the viewer's to see. */
export async function staffCard(scope, id) {
  const [p] = await peopleRows(Number(id) || 0);
  if (!p || !canSee(scope, p)) return null;
  const ctx = await context();
  const work = canEditWork(scope, p);
  const missing = missingFor(p, ctx.hoursKeys, ctx.ready);
  const home = homeOf(p.key);
  const names = new Map((await query('select slug, name from businesses where active')).map((b) => [b.slug, b.name]));
  const application = await queryOne(`select id, created_at, name, phone, email, district, region, quals, capacity, stage, history from recruits
      where person_id = $1 order by id desc limit 1`, [p.id]);
  return {
    id: p.id, name: p.name, key: p.key, role: roleOf(p), active: p.active, phone: p.phone, email: p.email, lastLoginAt: p.last_login_at,
    businesses: await businessNames(p),
    grants: p.grants.map((g) => ({ ...g, name: names.get(g.slug) || g.slug })),
    may: { work, access: canEditAccess(scope, p) },
    grantable: canEditAccess(scope, p) ? grantable(scope).filter((s) => names.has(s)).map((s) => ({ slug: s, name: names.get(s) })) : [],
    patches: patchesOf(p.key), patchOptions: allPatches(),
    home: home ? { area: home.area, district: district(p.home_postcode) || null, postcode: work ? p.home_postcode || null : null } : null,
    hours: ctx.hours.filter((h) => h.surveyor === p.key).reduce((days, h) => {
      const d = days.find((x) => x.date === h.date) || (days.push({ date: h.date, windows: [] }), days[days.length - 1]);
      d.windows.push(`${h.start} to ${h.end}`); return days;
    }, []),
    pay: p.key ? await payPart(scope, p) : [],
    ahead: (await aheadOf(p.key, ctx.today, scope.isAdmin ? null : managedSlugs(scope))).map(({ postcode, ...a }) => a),
    application: application && { id: Number(application.id), at: application.created_at, district: application.district, region: application.region,
      quals: application.quals || [], capacity: application.capacity, stage: application.stage },
    history: [...p.history, ...(application ? (application.history || []).map((h) => ({ ...h, note: `Application: ${h.note}` })) : [])]
      .sort((a, b) => String(b.at).localeCompare(String(a.at))),
    missing, next: !p.active ? null : missing.length ? { key: missing[0], label: NEXT[missing[0]] } : null
  };
}

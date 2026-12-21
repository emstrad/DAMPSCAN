/**
 * What we have found in each area, from the findings saved off our own reports
 * (lib/findings.js), for a "What we've found" section on its area page (the
 * owner, 16 Dec 2026: richer area pages rather than thin postcode pages).
 *
 * A survey counts towards every area page that lists its postcode district, so
 * one in DA6 counts for Bexley and Bexleyheath alike (the owner's choice). An
 * area is ready once three surveys sit in it, so no single home can be picked
 * out; the owners get one alert then, and it goes on the page only once they
 * approve it in the Lab (after three days unapproved it is on What's next).
 * Once approved, the section keeps itself up to date. Never a name, a street,
 * a price or a reading tied to one home: counts, causes and rooms only.
 */
import { query } from './db.js';
import { notify } from './notify.js';
import { AREAS } from './generated/area-districts.js';
import { band, MIN_IN_DISTRICT } from './findings.js';
import { put } from '@vercel/blob';
import { blobConfigured } from './blob.js';
import { SNAPSHOT } from './area-page.js';
import { BUILD_KEYS, SURVEY_IN, siteOfBuild } from './survey-brands.js';

export const MIN_IN_AREA = MIN_IN_DISTRICT;
/* The page build's key to the site key (ati is ati-london), from the registry. */
const BRAND = Object.fromEntries(BUILD_KEYS.map((k) => [k, siteOfBuild(k)]));
export const areaBySlug = (slug) => AREAS.find((a) => a.slug === slug) || null;

/** The postcode district (outcode) of a full or part postcode. */
export function outcode(pc) {
  const t = String(pc || '').toUpperCase().replace(/\s+/g, ' ').trim();
  if (!t) return null;
  if (t.includes(' ')) return t.split(' ')[0];
  return t.length > 4 ? t.slice(0, -3) : t;
}

/** Every area page that lists this district. */
export const areasFor = (postcode) => { const d = outcode(postcode); return d ? AREAS.filter((a) => a.districts.includes(d)) : []; };

/* The rooms damp showed up in most, by name ("Kitchen", "Rear bedroom" read as kitchen and bedroom). */
const ROOMS = ['kitchen', 'bathroom', 'bedroom', 'living room', 'lounge', 'hall', 'dining room', 'cellar', 'basement', 'loft', 'utility', 'conservatory', 'extension', 'stairs', 'landing', 'wc'];
const roomKind = (name) => { const n = String(name || '').toLowerCase(); return ROOMS.find((r) => n.includes(r)) || null; };

/** One area's figures from its surveys' findings. */
export function summarise(rows) {
  const causes = {};
  const rooms = {};
  for (const r of rows) {
    const c = r.findings.mainCause || 'other';
    causes[c] = (causes[c] || 0) + 1;
    for (const x of r.findings.rooms || []) {
      const b = band(x.readingPct);
      const k = roomKind(x.name);
      if (k && (b === 'damp' || b === 'watch')) rooms[k] = (rooms[k] || 0) + 1;
    }
  }
  const sorted = (o) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n }));
  const months = rows.map((r) => r.day).filter(Boolean).sort();
  return { count: rows.length, causes: sorted(causes), rooms: sorted(rooms).filter((x) => x.n >= 2).slice(0, 4), from: months[0] || null, to: months[months.length - 1] || null };
}

/** Every area with at least one survey, its figures, and where it stands. */
export async function areaFigures() {
  const rows = await query(`select id, customer_postcode as postcode, job_date::text as day, findings from jobs
    where findings is not null and site in ${SURVEY_IN} and status <> 'cancelled' and coalesce(customer_postcode, '') <> ''`);
  const state = new Map((await query('select slug, ready_at, notified_at, approved_at, approved_by from area_findings')).map((r) => [r.slug, r]));
  const by = new Map();
  for (const r of rows) for (const a of areasFor(r.postcode)) { const l = by.get(a.slug) || []; l.push(r); by.set(a.slug, l); }
  return [...by.entries()].map(([slug, list]) => {
    const a = areaBySlug(slug);
    const s = state.get(slug) || {};
    return { slug, name: a.name, site: a.site, districts: a.districts, ...summarise(list), ready: list.length >= MIN_IN_AREA,
      readyAt: s.ready_at || null, notifiedAt: s.notified_at || null, approvedAt: s.approved_at || null, approvedBy: s.approved_by || null };
  }).sort((x, y) => y.count - x.count || x.name.localeCompare(y.name));
}

/** Tells the owners once when an area first has enough surveys (hourly, and after findings are saved). */
export async function checkAreas() {
  let told = 0;
  for (const a of await areaFigures()) {
    if (!a.ready || a.notifiedAt || a.approvedAt) continue;
    await query(`insert into area_findings (slug, ready_at, notified_at) values ($1, now(), now())
      on conflict (slug) do update set ready_at = coalesce(area_findings.ready_at, now()), notified_at = now()`, [a.slug]);
    await notify({ business: BRAND[a.site], kind: 'area_ready', title: `${a.name}: what we've found is ready`, priority: 3, path: `/staff/lab.html#area-${a.slug}`,
      message: `${a.name} now has ${a.count} surveys with findings. Check its section and approve it for the area page.` });
    told += 1;
  }
  await publishAreas().catch((e) => console.warn('area findings copy not written:', e.message));
  return told;
}

export async function setApproved(slug, on, by) {
  if (!areaBySlug(slug)) return { error: 'No area page by that name.' };
  await query(`insert into area_findings (slug, approved_at, approved_by) values ($1, case when $2 then now() end, case when $2 then $3 end)
    on conflict (slug) do update set approved_at = case when $2 then now() end, approved_by = case when $2 then $3 end`, [slug, Boolean(on), by || 'Owners']);
  const live = await publishAreas().catch((e) => { console.warn('area findings copy not written:', e.message); return false; });
  return { ok: true, live };
}

/** Ready, told and still not approved after three days: for What's next. */
export async function areasWaiting() {
  return (await areaFigures()).filter((a) => a.ready && !a.approvedAt && a.notifiedAt && Date.now() - Date.parse(a.notifiedAt) > 3 * 86400000)
    .map((a) => ({ slug: a.slug, name: a.name, site: a.site, count: a.count, since: a.notifiedAt }));
}

const CAUSE_WORDS = { condensation: 'condensation', 'rising damp': 'rising damp', 'penetrating damp': 'penetrating damp', leak: 'a leak', 'timber decay': 'timber decay', 'none found': 'no damp problem', other: 'another cause' };
function sectionOf(a) {
  if (!a || !a.approvedAt || !a.ready) return null;
  return {
    name: a.name, site: a.site, count: a.count,
    causes: a.causes.map((c) => ({ label: CAUSE_WORDS[c.name] || c.name, n: c.n, pct: Math.round((100 * c.n) / a.count) })),
    rooms: a.rooms.map((r) => r.name),
    updated: a.to ? a.to.slice(0, 7) : null
  };
}

/** What the area page shows, once approved and still with enough surveys; otherwise null. */
export async function publicSection(slug) {
  return sectionOf((await areaFigures()).find((x) => x.slug === slug));
}

/* Every approved section, written to Blob for the area pages to read (lib/area-page.js), so a page
   served overnight never wakes the database (Neon bills awake time). Written only when a page would
   change: approved, taken off, or new surveys counted. */
export async function publishAreas(force = false) {
  const out = {};
  for (const a of await areaFigures()) { const s = sectionOf(a); if (s) out[a.slug] = s; }
  const was = new Map((await query('select slug, published from area_findings')).map((r) => [r.slug, r.published]));
  const changed = force || Object.keys(out).some((k) => was.get(k) !== JSON.stringify(out[k])) || [...was].some(([k, v]) => v && !out[k]);
  if (!changed || !blobConfigured()) return false;
  await put(SNAPSHOT, JSON.stringify(out), { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json' });
  await query('update area_findings set published = ($1::jsonb ->> slug)', [JSON.stringify(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, JSON.stringify(v)])))]);
  return true;
}

/**
 * A survey's findings as data, beside its report (the owner, 8 Dec 2026, a Lab
 * trial first): the main cause and each room (floor, highest reading, what was
 * found, the fix, a cost band). ChatGPT reads them from the report Tom brings it
 * and saves them with save_findings after his yes (lib/mcp/findings-tools.js);
 * the Lab shows what was caught, as the house picture the customer's page would
 * draw and as main causes by postcode district. Nothing here reaches a customer
 * until the owners choose it, and it only takes findings while the Lab switch
 * report_findings is on.
 */
import { query } from './db.js';
import { labFlag } from './availability.js';
import { SURVEY_IN } from './survey-brands.js';

export const FLAG = 'report_findings';
export const CAUSES = ['condensation', 'rising damp', 'penetrating damp', 'leak', 'timber decay', 'none found', 'other'];
/* A moisture meter reading in % (wood moisture equivalent): dry, worth watching, damp. */
export const band = (pct) => (pct == null ? null : pct < 17 ? 'dry' : pct <= 20 ? 'watch' : 'damp');
/* A district is shown only once enough surveys sit in it that no home can be picked out. */
export const MIN_IN_DISTRICT = 3;

const text = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n) || null;

/** The findings tidied, or { error } in words. */
export function clean(input) {
  const f = input && typeof input === 'object' ? input : {};
  const cause = String(f.main_cause || '').trim().toLowerCase();
  if (!CAUSES.includes(cause)) return { error: `The main cause must be one of: ${CAUSES.join(', ')}.` };
  const rooms = Array.isArray(f.rooms) ? f.rooms.slice(0, 30) : [];
  const out = [];
  for (const r of rooms) {
    const name = text(r && r.name, 60);
    if (!name) continue;
    const pct = r.reading_pct == null || r.reading_pct === '' ? null : Number(r.reading_pct);
    if (pct != null && !(pct >= 0 && pct <= 100)) return { error: `The reading for ${name} must be a percentage from 0 to 100.` };
    out.push({ name, floor: text(r.floor, 30), readingPct: pct == null ? null : Math.round(pct * 10) / 10, finding: text(r.finding, 240), fix: text(r.fix, 240), costBand: text(r.cost_band, 60) });
  }
  return { mainCause: cause, summary: text(f.summary, 400), rooms: out };
}

/** Saved on the job, with who and when; a second save replaces the first. */
export async function saveFindings(jobId, input, by) {
  if (!(await labFlag(FLAG))) return { error: 'Report findings are a Lab trial and switched off. Turn them on in the Lab first.' };
  const f = clean(input);
  if (f.error) return f;
  const saved = { ...f, by: text(by, 40) || 'Owners', at: new Date().toISOString() };
  await query('update jobs set findings = $2::jsonb, updated_at = now() where id = $1', [jobId, JSON.stringify(saved)]);
  return { ok: true, findings: saved };
}

const cap = (c) => (c ? c[0].toUpperCase() + c.slice(1) : c);
/* What a postcode page would say, once a district has enough surveys (never a street, a name or a single home). */
export function districtLine(d) {
  const order = Object.entries(d.causes).filter(([c]) => c !== 'none found').sort((a, b) => b[1] - a[1]);
  const none = d.causes['none found'] || 0;
  if (!order.length) return `We've surveyed ${d.total} homes in ${d.district} and found no damp problem in any of them.`;
  const [top, ...rest] = order;
  return `We've surveyed ${d.total} homes in ${d.district}. The most common cause was ${top[0]} (${top[1]})`
    + (rest.length ? `, then ${rest.map(([c, n]) => `${c} (${n})`).join(', ')}` : '') + (none ? `, and ${none} had no damp problem` : '') + '.';
}

/**
 * For the Lab (the owner, 16 Dec 2026: "so I can actually see what goes on"): where the trial stands, the
 * reports still to be read, the surveys with findings saved, and main causes by postcode district with what a
 * postcode page would say once a district has enough surveys.
 */
export async function labFindings({ limit = 12 } = {}) {
  const live = `site in ${SURVEY_IN} and status <> 'cancelled'`;
  const rows = await query(`select id, site, customer_name as name, customer_postcode as postcode, job_date::text as day, findings
      from jobs where findings is not null and ${live} order by (findings->>'at') desc nulls last limit $1`, [limit]);
  const waiting = await query(`select id, site, customer_name as name, customer_postcode as postcode, job_date::text as day
      from jobs where report_path is not null and findings is null and ${live} order by job_date desc nulls last limit $1`, [limit]);
  const [tally] = await query(`select count(*) filter (where report_path is not null)::int as reports, count(*) filter (where findings is not null)::int as saved,
      count(*) filter (where report_path is not null and findings is null)::int as waiting from jobs where ${live}`);
  const counts = await query(`select upper(split_part(trim(customer_postcode), ' ', 1)) as district, findings->>'mainCause' as cause, count(*)::int as n
      from jobs where findings is not null and ${live} and coalesce(customer_postcode, '') <> '' group by 1, 2`);
  const byDistrict = {};
  for (const c of counts) (byDistrict[c.district] = byDistrict[c.district] || { district: c.district, total: 0, causes: {} }).causes[c.cause] = c.n;
  const districts = Object.values(byDistrict).map((d) => ({ ...d, total: Object.values(d.causes).reduce((t, n) => t + n, 0) }))
    .map((d) => ({ ...d, shown: d.total >= MIN_IN_DISTRICT, line: d.total >= MIN_IN_DISTRICT ? districtLine(d) : null })).sort((a, b) => b.total - a.total);
  return {
    on: await labFlag(FLAG),
    tally: { reports: tally.reports, saved: tally.saved, waiting: tally.waiting },
    minInDistrict: MIN_IN_DISTRICT,
    waiting: waiting.map((w) => ({ id: Number(w.id), site: w.site, name: w.name, postcode: w.postcode, day: w.day })),
    surveys: rows.map((r) => ({ id: Number(r.id), site: r.site, name: r.name, postcode: r.postcode, day: r.day, ...r.findings, mainCause: cap(r.findings.mainCause),
      rooms: (r.findings.rooms || []).map((x) => ({ ...x, band: band(x.readingPct) })) })),
    districts
  };
}

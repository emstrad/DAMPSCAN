/**
 * Changes to the websites for search (the owner, 30 Dec 2026): an assistant
 * proposes one in full, an owner says yes or no on Company's SEO tab, Claude
 * Code makes it, and four weeks later Google's figures say whether it worked,
 * beside how the whole site moved, so Christmas or a Google update is never
 * mistaken for the change. Then Keep or Undo, the owner's again. Three
 * proposals a week at most, and one open change a page, or nobody could tell
 * which one did it.
 */
import { query, queryOne } from './db.js';
import { figures, pathOf } from './seo-google.js';
import { searchConsoleConfigured } from './search-console.js';
import { dayBack, total, LAG, WINDOW } from './seo.js';
import { SURVEY_BRANDS, businessOf } from './survey-brands.js';
import { notify } from './notify.js';
import { page } from './alert-words.js';

export const A_WEEK = 3;
const clean = (v, n) => String(v || '').trim().slice(0, n);
const plus = (day, n) => dayBack(-n, day + 'T12:00:00Z');
const london = (d = new Date()) => new Date(d).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });

/* One alert a day however many came, to that business's owners. */
async function tell(site, what, message) {
  const mine = await query(`insert into cron_beats (name, at) values ($1, now()) on conflict (name) do update set at = now()
      where (cron_beats.at at time zone 'Europe/London')::date < (now() at time zone 'Europe/London')::date returning name`, [`seo_${what}_${businessOf(site)}`]);
  if (mine.length) await notify({ business: site, kind: 'seo', ref: Number(london().replace(/-/g, '')), tags: 'mag', priority: 3, path: page('company.html', site, '#seo'), title: SURVEY_BRANDS[site].name, message });
}

/** An assistant's idea, whole and ready, for an owner to say yes or no to. */
export async function propose(sites, { site, path, title, what, why }, by) {
  if (!sites.includes(site)) return { error: `site is one of ${sites.join(', ')}.` };
  const p = pathOf('/' + clean(path, 200).replace(/^https?:\/\/[^/]+/i, '').replace(/^\/+/, ''));
  if (!/^\/[a-z0-9/-]*$/.test(p)) return { error: 'path is the page on the site, like /damp-survey/havering.' };
  const t = clean(title, 100), w = clean(what, 12000), y = clean(why, 1000);
  if (!t || w.length < 20 || y.length < 20) return { error: 'Give title (a few words), what (the change in full, every word that goes on the page) and why (the figures from seo_view behind it).' };
  const open = await queryOne("select status from seo_changes where site = $1 and path = $2 and status in ('proposed', 'approved', 'live', 'undo')", [site, p]);
  if (open) return { error: `${p} already has a change ${{ proposed: 'waiting for a yes', approved: 'waiting to go live', live: 'being measured', undo: 'being taken back' }[open.status]}. One at a time, so we can tell what worked. Pick another page.` };
  const { n } = await queryOne("select count(*)::int as n from seo_changes where status <> 'declined' and created_at > now() - interval '7 days' and site = any($1::text[])", [sites]);
  if (n >= A_WEEK) return { error: `${A_WEEK} changes were proposed in the last seven days, which is the most. Keep this one for next week, or if it is better than one still waiting, tell Scott.` };
  const known = await queryOne('select 1 as x from seo_pages where site = $1 and path = $2', [site, p]);
  const row = await queryOne('insert into seo_changes (site, path, title, what, why, new_page, by_name) values ($1, $2, $3, $4, $5, $6, $7) on conflict do nothing returning id', [site, p, t, w, y, !known, by]);
  if (!row) return { error: `${p} already has a change open.` };
  await tell(site, 'new', `An SEO change to say yes or no to: ${t}.`);
  return { id: Number(row.id), newPage: !known };
}

/** An owner's own tap on the SEO tab. Never an assistant's. */
export async function decide(sites, { id, op }, by) {
  const [from, to] = { yes: ['proposed', 'approved'], no: ['proposed', 'declined'], keep: ['live', 'kept'], undo: ['live', 'undo'], cancel: ['approved', 'declined'] }[op] || [];
  if (!from) return { error: 'Not understood.' };
  const row = await queryOne(`update seo_changes set status = $3, decided_by = $4, decided_at = now()
     where id = $1 and status = $2 and site = any($5::text[]) and ($3 not in ('kept', 'undo') or measured_at is not null) returning id`, [Number(id) || 0, from, to, by, sites]);
  return row ? { ok: true } : { error: 'That one has moved on. Refresh.' };
}

/** Claude Code, once it can be seen on the site: an approved change is live, or one is taken back. */
export async function markLive(sites, { id, on }) {
  const day = /^\d{4}-\d{2}-\d{2}$/.test(on || '') && on <= london() ? on : london();
  const row = await queryOne(`update seo_changes set status = case status when 'undo' then 'undone' else 'live' end, live_on = case status when 'undo' then live_on else $2::date end
     where id = $1 and status in ('approved', 'undo') and site = any($3::text[]) returning status, title`, [Number(id) || 0, day, sites]);
  return row ? { status: row.status, title: row.title, measuredOn: row.status === 'live' ? plus(day, WINDOW + LAG + 1) : null } : { error: 'Only a change an owner has said yes to (or Undo) can go live.' };
}

/** What the figures say: the page's move with the whole site's taken off. */
export function verdict({ before, after, siteBefore, siteAfter }) {
  if (after.seen < 10 && before.seen < 10) return 'too few';
  /* A page nobody saw before: it is seen now. */
  if (before.seen < 10) return after.position <= 20 || after.clicks ? 'better' : 'no change';
  if (after.seen < 10) return siteAfter.seen < siteBefore.seen / 3 ? 'too few' : 'worse';
  const moved = (before.position - after.position) - (siteBefore.seen && siteAfter.seen ? siteBefore.position - siteAfter.position : 0);
  /* Clicks we would have had if the page had only moved with the site. */
  const expected = before.clicks * (siteBefore.clicks ? siteAfter.clicks / siteBefore.clicks : 1);
  const more = after.clicks - expected;
  const up = moved >= 2 || (more >= 3 && after.clicks >= expected * 1.5), down = moved <= -2 || (more <= -3 && after.clicks <= expected * 0.67);
  return up === down ? 'no change' : up ? 'better' : 'worse';
}

/* Enquiries from visits that landed on the page from a Google search. */
async function enquiries(site, path, from, to) {
  const r = await queryOne(`select count(*)::int as n from (
      select session_id, (array_agg(coalesce(landing_page, path) order by created_at) filter (where type = 'page_view'))[1] as landing, bool_or(type = 'form_submit') as sent
        from events where site = $1 and channel = 'organic' and created_at >= $2::date and created_at < $3::date + 1 group by session_id) s
     where sent and coalesce(nullif(regexp_replace(regexp_replace(landing, '^https?://[^/]+', ''), '/*([?#].*)?$', ''), ''), '/') = $4`, [site, from, to, path]);
  return r ? r.n : 0;
}

/** Every change live for four weeks, measured once. Hourly. */
export async function measureChanges({ now = Date.now() } = {}) {
  if (!searchConsoleConfigured()) return 0;
  const due = await query("select id, site, path, title, live_on::text as day from seo_changes where status = 'live' and measured_at is null and live_on <= $1::date order by live_on limit 5", [dayBack(WINDOW + LAG, now)]);
  let n = 0;
  for (const c of due) {
    const b = { from: plus(c.day, -WINDOW), to: plus(c.day, -1) }, a = { from: plus(c.day, 1), to: plus(c.day, WINDOW) };
    try {
      const [before, after, siteBefore, siteAfter] = (await Promise.all([figures(c.site, { ...b, path: c.path }), figures(c.site, { ...a, path: c.path }), figures(c.site, b), figures(c.site, a)])).map(total);
      const result = { before: { ...before, enquiries: await enquiries(c.site, c.path, b.from, b.to) }, after: { ...after, enquiries: await enquiries(c.site, c.path, a.from, a.to) }, siteBefore, siteAfter };
      result.verdict = verdict(result);
      await query("update seo_changes set result = $2, measured_at = now() where id = $1 and status = 'live'", [c.id, JSON.stringify(result)]);
      await tell(c.site, 'done', `Four weeks on, an SEO change has its result: ${c.title}.`);
      n += 1;
    } catch (err) { console.warn(`measuring change ${c.id}:`, err.message); }
  }
  return n;
}

/** How many wait for an owner: a yes or no, or Keep or Undo. */
export async function seoWaiting(sites) {
  return (await queryOne("select count(*)::int as n from seo_changes where site = any($1::text[]) and (status = 'proposed' or (status = 'live' and measured_at is not null))", [sites])).n;
}

/** Every change of these sites, newest first. */
export async function changes(sites) {
  const rows = await query(`select *, live_on::text as day from seo_changes where site = any($1::text[]) order by created_at desc limit 100`, [sites]);
  return rows.map((r) => ({ id: Number(r.id), site: r.site, brand: SURVEY_BRANDS[r.site].name, path: r.path, title: r.title, what: r.what, why: r.why, newPage: r.new_page, status: r.status, by: r.by_name,
    decidedBy: r.decided_by, at: r.created_at, liveOn: r.day, measuredOn: r.day ? plus(r.day, WINDOW + LAG + 1) : null, result: r.result, url: SURVEY_BRANDS[r.site].origin + r.path }));
}

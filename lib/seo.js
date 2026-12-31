/**
 * The SEO tool (the owner, 30 Dec 2026: "what will make us better?"). For
 * every survey site, by itself: the pages just off page one with the searches
 * they are nearly there for, the pages seen on page one and not clicked, the
 * pages Google has not listed and why, and a new site's sitemap handed over.
 * Read from Google once a day by the hourly run and kept, so the screen and
 * the assistants never wait on Google. A site in the registry (lib/survey-brands.js)
 * is picked up by itself once it is shared in Search Console. Changes to make
 * from it are lib/seo-changes.js.
 */
import { logRun } from './run-log.js';
import { query } from './db.js';
import { searchConsoleConfigured } from './search-console.js';
import { figures, inspect, handSitemap, sitePages, pathOf } from './seo-google.js';
import { SURVEY_BRANDS, SURVEY_SITES } from './survey-brands.js';

export const LAG = 3, WINDOW = 28;
const BATCH = 16, AT_ONCE = 8;
export const dayBack = (n, from = Date.now()) => new Date(new Date(from).getTime() - n * 86400000).toISOString().slice(0, 10);
const r1 = (n) => Math.round(Number(n || 0) * 10) / 10;

/* What we do, so "asbestos survey bexley" is never chased. */
const OURS = /damp|mou?ld|condensation|moisture|\brot\b|woodworm|timber|leak|water (damage|ingress)|drone roof|cavity wall/i;
/** A search worth winning: about our work, and not already our own name. */
export function worth(site, q) {
  const name = SURVEY_BRANDS[site].name.split(' ')[0].toLowerCase();
  const stem = SURVEY_BRANDS[site].host.split('.')[0];
  return OURS.test(q) && !new RegExp(`\\b${name}\\b`, 'i').test(q) && !q.toLowerCase().replace(/\W/g, '').includes(stem);
}

const group = (rows) => {
  const by = new Map();
  for (const r of rows) { if (!by.has(r.path)) by.set(r.path, []); by.get(r.path).push(r); }
  return by;
};
const sum = (rows, k) => rows.reduce((t, r) => t + r[k], 0);
const words = (rows) => rows.sort((a, b) => b.seen - a.seen).slice(0, 6).map((r) => ({ q: r.q, seen: r.seen, clicks: r.clicks, position: r1(r.position) }));

/** Google's page and search rows as the two lists worth acting on, best chance first. */
export function sift(site, raw) {
  const rows = raw.map((r) => ({ path: pathOf(r.keys[0]), q: String(r.keys[1] || ''), clicks: Number(r.clicks || 0), seen: Number(r.impressions || 0), position: Number(r.position || 0) }))
    .filter((r) => worth(site, r.q));
  const near = [...group(rows.filter((r) => r.position > 10 && r.position <= 20.5))].map(([path, rs]) => ({ path, seen: sum(rs, 'seen'), clicks: sum(rs, 'clicks'),
    score: rs.reduce((t, r) => t + r.seen * (21 - r.position) / 10, 0), words: words(rs) }))
    .filter((p) => p.seen >= 5).sort((a, b) => b.score - a.score).slice(0, 12).map(({ score, ...p }) => p);
  const unclicked = [...group(rows.filter((r) => r.position <= 10))].map(([path, rs]) => ({ path, seen: sum(rs, 'seen'), clicks: sum(rs, 'clicks'), words: words(rs) }))
    .filter((p) => p.seen >= 20 && p.clicks / p.seen < 0.01).sort((a, b) => b.seen - a.seen).slice(0, 8);
  return { near, unclicked };
}

/** Clicks, times seen and average position from Google's rows (none is a zero, not a gap). */
export const total = (rows) => ({ clicks: Number((rows[0] || {}).clicks || 0), seen: Number((rows[0] || {}).impressions || 0), position: r1((rows[0] || {}).position) });

async function readSite(site, now) {
  const to = dayBack(LAG, now), from = dayBack(LAG + WINDOW - 1, now);
  const [raw, cur, was] = await Promise.all([figures(site, { from, to, by: ['page', 'query'] }), figures(site, { from, to }),
    figures(site, { from: dayBack(LAG + 2 * WINDOW - 1, now), to: dayBack(LAG + WINDOW, now) })]);
  const map = await handSitemap(site).catch((e) => { console.warn(`sitemap for ${site}:`, e.message); return 'unknown'; });
  const paths = await sitePages(site).catch((e) => { console.warn(`pages of ${site}:`, e.message); return []; });
  /* A site that did not answer keeps the pages it had. */
  if (paths.length) {
    await query('insert into seo_pages (site, path) select $1, unnest($2::text[]) on conflict do nothing', [site, paths]);
    await query('delete from seo_pages where site = $1 and not (path = any($2::text[]))', [site, paths]);
  }
  return { from, to, now: total(cur), before: total(was), sitemap: map, ...sift(site, raw) };
}

/** The daily read, then a few pages checked. Hourly, and quiet without a key. */
export async function seoRun({ now = Date.now() } = {}) {
  if (!searchConsoleConfigured()) return { read: 0, checked: 0 };
  const fresh = new Set((await query("select site from seo_sites where at > now() - interval '20 hours'")).map((r) => r.site));
  let read = 0;
  for (const site of SURVEY_SITES.filter((s) => !fresh.has(s))) {
    const got = await readSite(site, now).then((data) => ({ data, error: null }), (err) => ({ data: null, error: err.message === 'not_shared' ? 'not_shared' : 'unavailable' }));
    /* A bad day keeps yesterday's lists, says so, and is tried again in an hour. */
    await query(`insert into seo_sites (site, at, data, error) values ($1, case when $3::text is null then now() end, coalesce($2::jsonb, '{}'), $3)
      on conflict (site) do update set at = coalesce(excluded.at, seo_sites.at), data = case when $3::text is null then excluded.data else seo_sites.data end, error = excluded.error`,
    [site, got.data ? JSON.stringify(got.data) : null, got.error]);
    if (got.data) read += 1;
  }
  const checked = await checkPages();
  if (read) await logRun('seo', `Read Google's figures for ${read} website${read === 1 ? '' : 's'}`);
  return { read, checked };
}

/** Asks Google about the pages not looked at for a week, a few an hour, those never looked at first. */
async function checkPages() {
  const due = await query(`select p.site, p.path from seo_pages p join seo_sites s on s.site = p.site and s.error is null and not (s.data ? 'pagesShut')
    where p.checked_at is null or p.checked_at < now() - interval '7 days' order by p.checked_at nulls first, random() limit ${BATCH}`);
  let done = 0;
  const shut = new Set();
  for (let i = 0; i < due.length; i += AT_ONCE) {
    await Promise.all(due.slice(i, i + AT_ONCE).filter((p) => !shut.has(p.site)).map(async (p) => {
      try {
        const r = await inspect(p.site, p.path);
        await query('update seo_pages set listed = $3, state = $4, copy_of = $5, read_at = $6, checked_at = now() where site = $1 and path = $2', [p.site, p.path, r.listed, r.state, r.copyOf, r.readAt]);
        done += 1;
      } catch (err) {
        if (err.message === 'not_shared') shut.add(p.site);
        console.warn(`checking ${p.site}${p.path}:`, err.message);
      }
    }));
  }
  if (shut.size) await query("update seo_sites set data = jsonb_set(data, '{pagesShut}', 'true') where site = any($1::text[])", [[...shut]]);
  return done;
}

/** Google's words for a page it does not list, as ours. */
export function plain({ state, copy_of: copyOf, path }) {
  const s = String(state || '');
  if (/crawled.*not indexed/i.test(s)) return 'Google read it and left it out: say more that only this page can say';
  if (/discovered.*not indexed/i.test(s)) return 'Google knows it is there and has not read it yet';
  if (/unknown to google/i.test(s)) return 'Google has not found it yet';
  if (/duplicate|alternate/i.test(s)) return copyOf && pathOf(copyOf) !== path ? `Google treats it as a copy of ${pathOf(copyOf)}` : 'Google treats it as a copy of another page';
  if (/noindex/i.test(s)) return 'The page tells Google not to list it';
  if (/404/.test(s)) return 'Google was told the page does not exist';
  if (/redirect/i.test(s)) return 'The address sends Google somewhere else';
  if (/robots/i.test(s)) return 'Our robots file keeps Google out';
  return s;
}

/** Each site as kept: its totals, the two lists and the pages not listed. */
export async function seoSites(sites) {
  const [kept, pages] = await Promise.all([query('select site, at, data, error from seo_sites where site = any($1::text[])', [sites]),
    query('select site, path, listed, state, copy_of, checked_at from seo_pages where site = any($1::text[]) order by path', [sites])]);
  return sites.map((site) => {
    const k = kept.find((r) => r.site === site), mine = pages.filter((p) => p.site === site), d = (k && k.data) || {};
    return { site, name: SURVEY_BRANDS[site].name, origin: SURVEY_BRANDS[site].origin, at: k ? k.at : null, error: k ? k.error : null, from: d.from || null, to: d.to || null,
      now: d.now || null, before: d.before || null, near: d.near || [], unclicked: d.unclicked || [], sitemap: d.sitemap || null, pagesShut: Boolean(d.pagesShut),
      pages: { all: mine.length, checked: mine.filter((p) => p.checked_at).length, listed: mine.filter((p) => p.listed).length,
        missing: mine.filter((p) => p.checked_at && !p.listed).map((p) => ({ path: p.path, why: plain(p) })) } };
  });
}

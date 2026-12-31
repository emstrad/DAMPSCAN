/**
 * What the SEO tool (lib/seo.js, the owner, 30 Dec 2026) asks Google: every
 * page and search a site was seen for, whether one page is listed, and a new
 * site's sitemap handed over. The search reader needs only Restricted for the
 * first; handing over a sitemap needs Full on that site in Search Console.
 */
import { PROPERTIES, WRITE_SCOPE, askGoogle } from './search-console.js';
import { SURVEY_BRANDS } from './survey-brands.js';

const SITES = 'https://www.googleapis.com/webmasters/v3/sites/';
const INSPECT = 'https://searchconsole.googleapis.com/v1/urlInspection/index:inspect';
const at = (site) => SITES + encodeURIComponent(PROPERTIES[site]);

/** Search figures between two dates, split by any of page and query, or one page's alone. */
export async function figures(site, { from, to, by = [], path = null }) {
  const body = { startDate: from, endDate: to, ...(by.length ? { dimensions: by, rowLimit: 5000 } : {}) };
  /* The page with or without a slash, https or not, and never a longer address that starts the same. */
  if (path) body.dimensionFilterGroups = [{ filters: [{ dimension: 'page', operator: 'includingRegex', expression: `^https?://[^/]+${path === '/' ? '' : path.replace(/[.+?^$()[\]{}|\\]/g, '\\$&')}/?([?#].*)?$` }] }];
  return (await askGoogle(`${at(site)}/searchAnalytics/query`, { method: 'POST', body, timeout: 20000 })).rows || [];
}

/** Whether Google lists a page, and its own words when it does not. */
export async function inspect(site, path) {
  const out = await askGoogle(INSPECT, { method: 'POST', timeout: 20000, body: { inspectionUrl: SURVEY_BRANDS[site].origin + path, siteUrl: PROPERTIES[site], languageCode: 'en-GB' } });
  const r = (out.inspectionResult || {}).indexStatusResult || {};
  return { listed: r.verdict === 'PASS', state: r.coverageState || 'Unknown', copyOf: r.googleCanonical || null, readAt: r.lastCrawlTime || null };
}

/** Makes sure Google has the site's sitemap: 'ok' already there, 'sent' just now, or 'needs_full'. */
export async function handSitemap(site) {
  const map = `${SURVEY_BRANDS[site].origin}/sitemap.xml`;
  const have = ((await askGoogle(`${at(site)}/sitemaps`)).sitemap || []).some((s) => s.path === map);
  if (have) return 'ok';
  try { await askGoogle(`${at(site)}/sitemaps/${encodeURIComponent(map)}`, { method: 'PUT', scope: WRITE_SCOPE }); return 'sent'; } catch (err) {
    if (err.message === 'not_shared') return 'needs_full';
    throw err;
  }
}

/** The pages a site has, from its own live sitemap. */
export async function sitePages(site) {
  const res = await fetch(`${SURVEY_BRANDS[site].origin}/sitemap.xml`, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`sitemap answered ${res.status}`);
  return [...new Set([...(await res.text()).matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => pathOf(m[1])))];
}

/** An address as a path: no host, query or slash at the end, so one page is one page however Google saw it. */
export function pathOf(url) {
  const p = String(url || '').replace(/^https?:\/\/[^/]+/i, '').split(/[?#]/)[0].replace(/\/+$/, '');
  return p || '/';
}

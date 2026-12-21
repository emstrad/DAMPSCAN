/**
 * A damp brand's area page, served with its "What we've found" section already
 * in the HTML (the owner, 16 Dec 2026: make it SEO friendly). Search engines
 * read the page as it arrives; a section a script fills in afterwards may be
 * read late or not at all. middleware.js sends /damp-survey/<slug> here
 * (api/gallery.js?area=), the page is the built file, and the section comes
 * from the copy lib/area-findings.js writes to Blob once the owners approve it,
 * so serving a page never wakes the database. Anything amiss serves the built
 * page as it is: the section is extra, the page is not.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { get } from '@vercel/blob';
import { blobConfigured } from './blob.js';
import { BUILD_KEYS, brandOfBuild } from './survey-brands.js';

/* Written by lib/area-findings.js (publishAreas). Not under leads/, so the orphan sweep never sees it. */
export const SNAPSHOT = 'site/area-findings.json';
const SITES = BUILD_KEYS;
/* Each brand's own guide to condensation or rising damp, where it has one (lib/survey-brands.js findingsGuide). */
const GUIDE = Object.fromEntries(BUILD_KEYS.map((k) => [k, brandOfBuild(k).findingsGuide]).filter(([, g]) => g));
const PLURAL = { 'living room': 'living rooms', wc: 'WCs', stairs: 'stairs', utility: 'utility rooms', 'dining room': 'dining rooms', hall: 'halls' };
const many = (r) => PLURAL[r] || `${r}s`;
const list = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const esc = (v) => String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The empty section the build leaves on every area page (scripts/area-template.js). */
export const emptySection = (slug) => `<section class="sec" id="area-findings" data-area="${esc(slug)}" hidden></section>`;

const CSS = '.af-bars{list-style:none;margin:0 0 16px;padding:0;display:grid;gap:10px}.af-row{display:flex;justify-content:space-between;gap:8px}'
  + '.af-track{display:block;height:8px;border-radius:8px;background:var(--line)}.af-fill{display:block;height:100%;border-radius:8px;background:var(--accent)}';

/** The section as HTML: words a search engine and a reader both take in, the bars only drawn beside them. */
export function sectionHtml(slug, s) {
  const name = esc(s.name);
  const when = s.updated ? new Date(`${s.updated}-01T12:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : null;
  const bars = s.causes.map((c) => `<li><span class="af-row"><b>${esc(cap(c.label))}</b><span>${c.n} of ${s.count} homes (${c.pct}%)</span></span>`
    + `<i class="af-track" aria-hidden="true"><i class="af-fill" style="width:${Math.max(0, Math.min(100, Number(c.pct) || 0))}%"></i></i></li>`).join('');
  const top = s.causes[0] ? s.causes[0].label : null;
  const guide = GUIDE[s.site] && s.causes.some((c) => c.label === 'condensation' || c.label === 'rising damp')
    ? `<p>Not sure whether yours is condensation or rising damp? <a href="${GUIDE[s.site]}">Read our guide to telling them apart</a>.</p>` : '';
  return `<section class="sec" id="area-findings" data-area="${esc(slug)}" aria-labelledby="af-h"><style>${CSS}</style>
    <h2 id="af-h">Damp surveys in ${name}: what we’ve found</h2>
    <p>These figures come from the ${s.count} damp surveys we have carried out in ${name}, taken from our own written reports${when ? `, up to <time datetime="${esc(s.updated)}">${when}</time>` : ''}.${top ? ` The most common cause of damp we found in ${name} homes was ${esc(top)}.` : ''}</p>
    <h3>The main cause of damp in each home</h3>
    <ul class="af-bars">${bars}</ul>
    ${s.rooms && s.rooms.length ? `<p>Where damp showed up most in ${name}: ${esc(list(s.rooms.map(many)))}.</p>` : ''}
    ${guide}
  </section>`;
}

let cache = { at: 0, data: null };
/** The approved sections, read at most every five minutes per instance. */
export async function sections() {
  if (cache.data && Date.now() - cache.at < 300000) return cache.data;
  let data = cache.data || {};
  if (blobConfigured()) {
    try {
      const found = await get(SNAPSHOT, { access: 'private' });
      data = found && found.statusCode === 200 ? JSON.parse(await new Response(found.stream).text()) : {};
    } catch (err) { console.warn('area findings copy not read:', err.message); }
  }
  cache = { at: Date.now(), data };
  return data;
}

async function builtPage(site, slug, origin) {
  try { return await readFile(join(process.cwd(), 'public', 'areas', site, `${slug}.html`), 'utf8'); } catch { /* fall back to the CDN copy */ }
  if (!origin) return null;
  try { const r = await fetch(`${origin}/areas/${site}/${slug}.html`); return r.ok ? await r.text() : null; } catch { return null; }
}

/** The page's HTML, or null when there is no such page. */
export async function areaPage(site, slug, origin) {
  if (!SITES.includes(site) || !/^[a-z0-9-]{1,80}$/.test(slug)) return null;
  const html = await builtPage(site, slug, origin);
  if (!html) return null;
  try {
    const s = (await sections())[slug];
    if (s && s.site === site && html.includes(emptySection(slug))) return html.replace(emptySection(slug), () => sectionHtml(slug, s));
  } catch (err) { console.warn('area findings not added:', err.message); }
  return html;
}

export const resetCache = () => { cache = { at: 0, data: null }; };

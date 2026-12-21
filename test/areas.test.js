/**
 * The area pages are generated and committed, because Vercel runs no build step.
 * That only works if the committed output actually matches the content, so this
 * rebuilds every page in memory and compares. A content edit without a rebuild
 * fails here rather than shipping a page that says something out of date.
 *
 * It also enforces the rule that makes area pages worth having at all: each one
 * has to say enough that is true only of that place. Twenty pages with a name
 * swapped into the same paragraph is the doorway page pattern, and it is
 * actively harmful rather than merely useless.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { areas } from '../content/areas/index.js';
import { towns } from '../content/kent-towns.js';
import { render, distinctiveWordCount, SITES } from '../scripts/area-template.js';
import { assetHashes, stampAssets } from '../scripts/asset-version.js';
import { BUILD_KEYS } from '../lib/survey-brands.js';

/* The build stamps every asset reference with a content hash after rendering,
   so a committed page is the render plus the stamps. Compare like with like. */
const hashes = await assetHashes(new URL('..', import.meta.url).pathname);
const built = (html) => stampAssets(html, hashes);

const file = (a) => new URL(`../public/areas/${a.site}/${a.slug}.html`, import.meta.url);

test('there are area pages for both sites', () => {
  const bySite = {};
  for (const a of areas) bySite[a.site] = (bySite[a.site] || 0) + 1;
  assert.ok(bySite.dampscan >= 4, 'DampScan has area pages');
  assert.ok(bySite.ati >= 4, 'ATi has area pages');
});

test('every committed page matches what the generator produces now', async () => {
  for (const area of areas) {
    const onDisk = await readFile(file(area), 'utf8');
    assert.equal(
      onDisk,
      built(render(area, areas)),
      `${area.site}/${area.slug} is stale. Run: npm run build:pages`
    );
  }
});

test('every page carries enough content that is only true of that area', () => {
  for (const area of areas) {
    const count = distinctiveWordCount(area);
    assert.ok(count >= 250, `${area.slug} has only ${count} distinctive words`);
  }
});

test('no two areas share their distinctive copy', () => {
  // Catches the failure this whole approach exists to avoid: one page written
  // and the rest copied with the name changed.
  const seen = new Map();
  for (const area of areas) {
    const body = [area.intro, ...area.stock].join(' ');
    for (const [slug, other] of seen) {
      assert.notEqual(body, other, `${area.slug} and ${slug} have identical copy`);
    }
    seen.set(area.slug, body);
  }
});

test('slugs are unique per site and URL safe', () => {
  const seen = new Set();
  for (const area of areas) {
    assert.match(area.slug, /^[a-z0-9-]+$/, `${area.slug} is not URL safe`);
    const key = `${area.site}/${area.slug}`;
    assert.equal(seen.has(key), false, `duplicate ${key}`);
    seen.add(key);
  }
});

test('each page canonicals to its own public URL, not to the file path', async () => {
  for (const area of areas) {
    const html = await readFile(file(area), 'utf8');
    const expected = `${SITES[area.site].origin}/damp-survey/${area.slug}`;
    assert.ok(
      html.includes(`<link rel="canonical" href="${expected}" />`),
      `${area.slug} canonical should be ${expected}`
    );
    assert.equal(html.includes('/areas/'), false, `${area.slug} must not link to its own file path`);
  }
});

test('nearby links only point at pages that exist on the same site', () => {
  for (const area of areas) {
    for (const slug of area.nearby || []) {
      /* A DampScan district may point at a Kent town page, which replaced
         the district page of the same name. */
      const target = areas.find((a) => a.slug === slug && a.site === area.site)
        || (area.site === 'dampscan' && towns.find((t) => t.slug === slug));
      assert.ok(target, `${area.slug} links to ${slug}, which is not an area on ${area.site}`);
    }
  }
});

test('both sitemaps list every area page for their own site and nothing else', async () => {
  for (const [site, name] of [['dampscan', 'sitemap.xml'], ['ati', 'sitemap-london.xml']]) {
    const xml = await readFile(new URL(`../public/${name}`, import.meta.url), 'utf8');
    const origin = SITES[site].origin;
    for (const area of areas) {
      const loc = `<loc>${SITES[area.site].origin}/damp-survey/${area.slug}</loc>`;
      assert.equal(
        xml.includes(loc),
        area.site === site,
        `${name} ${area.site === site ? 'should list' : 'should not list'} ${area.slug}`
      );
    }
    assert.ok(xml.includes(`<loc>${origin}/</loc>`), `${name} lists the home page`);
  }
});

test('both home pages link to their own area pages', async () => {
  for (const [site, page] of [['dampscan', 'index.html'], ['ati', 'london.html']]) {
    const html = await readFile(new URL(`../public/${page}`, import.meta.url), 'utf8');
    for (const area of areas) {
      const link = `href="/damp-survey/${area.slug}"`;
      assert.equal(
        html.includes(link),
        area.site === site,
        `${page} ${area.site === site ? 'should link to' : 'should not link to'} ${area.slug}`
      );
    }
  }
});

test('nothing is escaped twice', async () => {
  // The template escapes titles, headings and place names, so an HTML entity
  // written into the content is escaped again and renders literally on the page.
  for (const area of areas) {
    const html = await readFile(file(area), 'utf8');
    assert.equal(html.includes('&amp;amp;'), false, `${area.slug} has a double escaped entity`);
  }
});

/* ------------------------------------------------------------- services ---- */

test('both sites have a full set of service pages', async () => {
  const { services } = await import('../content/services/index.js');
  const bySite = {};
  for (const s of services) bySite[s.site] = (bySite[s.site] || 0) + 1;
  // Not equal counts. The two firms sell different things, and ATi reports on
  // water damage for insurance claims where DampScan would be doing the drying,
  // so a subject can legitimately exist on one site alone. What must hold is
  // that each site covers the core eight.
  assert.ok(bySite.dampscan >= 8, 'DampScan has at least eight services');
  assert.ok(bySite.ati >= 8, 'ATi has at least eight services');
});

test('every committed service page matches what the generator produces now', async () => {
  const { services } = await import('../content/services/index.js');
  const { render: renderService } = await import('../scripts/service-template.js');
  for (const service of services) {
    const onDisk = await readFile(
      new URL(`../public/service-pages/${service.site}/${service.slug}.html`, import.meta.url),
      'utf8'
    );
    assert.equal(onDisk, built(renderService(service, services)), `${service.site}/${service.slug} is stale. Run: npm run build:pages`);
  }
});

test('the two sites never say the same thing about the same service', async () => {
  // This is the whole reason there are sixteen pages and not eight. Two pages
  // on two domains competing for one query means Google picks one and buries
  // the other, so any shared sentence here is wasted work at best.
  const { services } = await import('../content/services/index.js');
  const bySlug = new Map();
  for (const s of services) {
    const pair = bySlug.get(s.slug) || [];
    pair.push(s);
    bySlug.set(s.slug, pair);
  }
  for (const [slug, pair] of bySlug) {
    // A subject only one site sells cannot duplicate anything. It is the shared
    // subjects that have to be two genuinely different documents.
    if (pair.length === 1) continue;
    /* Once a site each (BH Damp Survey the third damp brand, 20 Dec 2026), and every pair different. */
    assert.equal(new Set(pair.map((s) => s.site)).size, pair.length, `${slug} appears twice on one site`);
    const sentences = (s) => s.sections.flatMap((sec) => sec.paras).join(' ')
      .split(/(?<=\.)\s+/).map((t) => t.trim()).filter((t) => t.split(/\s+/).length > 8);
    for (let i = 0; i < pair.length; i += 1) {
      for (let j = i + 1; j < pair.length; j += 1) {
        const [a, b] = [pair[i], pair[j]];
        assert.notEqual(a.intro, b.intro, `${slug}: the intros on ${a.site} and ${b.site} are identical`);
        assert.notEqual(a.h1, b.h1, `${slug}: the headings on ${a.site} and ${b.site} are identical`);
        const shared = sentences(a).filter((t) => sentences(b).includes(t));
        assert.deepEqual(shared, [], `${slug}: shared sentences between ${a.site} and ${b.site}`);
      }
    }
  }
});

test('every service page is written at length for its own site', async () => {
  const { services } = await import('../content/services/index.js');
  const { distinctiveWordCount: count } = await import('../scripts/service-template.js');
  for (const s of services) {
    assert.ok(count(s) >= 250, `${s.site}/${s.slug} has only ${count(s)} words`);
  }
});

test('service pages canonical to their public URL and link only within their site', async () => {
  const { services } = await import('../content/services/index.js');
  const { SITES } = await import('../scripts/area-template.js');
  for (const service of services) {
    const html = await readFile(
      new URL(`../public/service-pages/${service.site}/${service.slug}.html`, import.meta.url),
      'utf8'
    );
    const expected = `${SITES[service.site].origin}/services/${service.slug}`;
    assert.ok(html.includes(`<link rel="canonical" href="${expected}" />`), `${service.slug} canonical`);
    assert.equal(html.includes('/service-pages/'), false, `${service.slug} must not link to its own file path`);
    for (const slug of service.related || []) {
      assert.ok(
        services.some((s) => s.slug === slug && s.site === service.site),
        `${service.slug} links to ${slug}, which is not a service on ${service.site}`
      );
    }
  }
});

test('both home pages link to their own service pages, and the sitemaps list them', async () => {
  const { services } = await import('../content/services/index.js');
  const { SITES } = await import('../scripts/area-template.js');
  for (const [site, page, map] of [
    ['dampscan', 'index.html', 'sitemap.xml'],
    ['ati', 'london.html', 'sitemap-london.xml']
  ]) {
    const html = await readFile(new URL(`../public/${page}`, import.meta.url), 'utf8');
    const xml = await readFile(new URL(`../public/${map}`, import.meta.url), 'utf8');
    for (const s of services.filter((x) => x.site === site)) {
      assert.ok(html.includes(`href="/services/${s.slug}"`), `${page} links to ${s.slug}`);
      assert.ok(xml.includes(`<loc>${SITES[site].origin}/services/${s.slug}</loc>`), `${map} lists ${s.slug}`);
    }
  }
});

test('each page carries its own SurveyMate slug, one brand\'s badge never another\'s', async () => {
  // The firms have separate listings, so a DampScan badge on a London page
  // would send an ATi visitor to the wrong firm's verification. A brand in
  // another trade has no listing at all and must show no badge rather than a
  // link to /find-a-surveyor/null, which is what it did before.
  const { areas } = await import('../content/areas/index.js');
  const { services } = await import('../content/services/index.js');
  const { SITES } = await import('../scripts/area-template.js');

  const pages = [
    ...areas.map((a) => [a.site, `../public/areas/${a.site}/${a.slug}.html`]),
    ...services.map((s) => [s.site, `../public/service-pages/${s.site}/${s.slug}.html`])
  ];

  for (const [site, path] of pages) {
    const html = await readFile(new URL(path, import.meta.url), 'utf8');
    const mine = SITES[site].surveyMateSlug;

    if (mine) {
      assert.ok(html.includes(`find-a-surveyor/${mine}`), `${path} links to its own listing`);
      assert.ok(html.includes(`verified-badge/${mine}`), `${path} shows its own badge`);
    } else {
      assert.equal(html.includes('survey-mate.co.uk'), false,
        `${path} has no listing, so it must carry no badge at all`);
    }

    for (const [other, brand] of Object.entries(SITES)) {
      if (other === site || !brand.surveyMateSlug) continue;
      assert.equal(html.includes(`find-a-surveyor/${brand.surveyMateSlug}`), false,
        `${path} must not link to ${other}'s listing`);
    }
  }
});

/* The anchors were the problem. /#services and /#areas told a crawler that the
   sixty-four detail pages hang off nothing, which is most of the reason they
   were not being crawled. Every page now points at the hub instead, and the
   hub points at them. */
test('no page links to the old home page anchors instead of the hubs', async () => {
  const { readdir, readFile } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const root = new URL('../public/', import.meta.url).pathname;

  const walk = async (dir) => {
    const out = [];
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) out.push(...await walk(path));
      else if (entry.name.endsWith('.html')) out.push(path);
    }
    return out;
  };

  for (const path of await walk(root)) {
    const html = await readFile(path, 'utf8');
    const rel = path.slice(root.length);
    assert.ok(!html.includes('href="/#services"'), `${rel} links to /#services`);
    assert.ok(!html.includes('href="/#areas"'), `${rel} links to /#areas`);
    assert.ok(!html.includes('href="#services"'), `${rel} links to #services`);
    assert.ok(!html.includes('href="#areas"'), `${rel} links to #areas`);
  }
});

test('every hub links to every one of its children', async () => {
  const { readFile } = await import('node:fs/promises');
  const root = new URL('../public/hubs/', import.meta.url).pathname;
  const { services } = await import('../content/services/index.js');

  /* Every survey brand's hubs, BH Damp Survey's and any company added after it included. */
  for (const site of BUILD_KEYS) {
    const svcHub = await readFile(`${root}${site}/services.html`, 'utf8');
    for (const s of services.filter((x) => x.site === site)) {
      assert.ok(svcHub.includes(`href="/services/${s.slug}"`), `${site} services hub misses ${s.slug}`);
    }
    const areaHub = await readFile(`${root}${site}/areas.html`, 'utf8');
    for (const a of areas.filter((x) => x.site === site)) {
      assert.ok(areaHub.includes(`href="/damp-survey/${a.slug}"`), `${site} areas hub misses ${a.slug}`);
    }
  }
});

/* The font used to come from fonts.googleapis.com, which put a DNS lookup, a
   TLS handshake and two round trips to somebody else's server in front of first
   paint. It is served from this origin now, and nothing may put it back. */
test('no page loads its font, or anything else, from a third party', async () => {
  const { readdir, readFile } = await import('node:fs/promises');
  const { join } = await import('node:path');
  const root = new URL('../public/', import.meta.url).pathname;

  const walk = async (dir) => {
    const out = [];
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) out.push(...await walk(path));
      else if (entry.name.endsWith('.html')) out.push(path);
    }
    return out;
  };

  for (const path of await walk(root)) {
    const html = await readFile(path, 'utf8');
    const rel = path.slice(root.length);
    assert.ok(!html.includes('fonts.googleapis.com'), `${rel} still loads Google Fonts`);
    assert.ok(!html.includes('fonts.gstatic.com'), `${rel} still preconnects to Google Fonts`);
    // Every render-blocking stylesheet must be same origin.
    for (const [, href] of html.matchAll(/<link[^>]+rel="stylesheet"[^>]*href="([^"]+)"/g)) {
      assert.ok(href.startsWith('/'), `${rel} loads a stylesheet from ${href}`);
    }
  }
});

test('the font is one self-hosted variable file, preloaded', async () => {
  const { readFile, stat } = await import('node:fs/promises');
  const root = new URL('../public/', import.meta.url).pathname;
  const file = `${root}assets/fonts/plus-jakarta-sans-var.woff2`;

  const size = (await stat(file)).size;
  assert.ok(size > 10000 && size < 60000, `the font file is ${size} bytes, which is not a woff2 subset`);

  for (const page of ['index.html', 'london.html', 'areas/dampscan/maidstone.html']) {
    const html = await readFile(root + page, 'utf8');
    assert.match(html, /rel="preload" as="font"[^>]+plus-jakarta-sans-var\.woff2/, `${page} does not preload the font`);
  }
  // The face itself: inline on the home pages, in area.css for generated ones.
  for (const f of ['index.html', 'london.html']) {
    assert.match(await readFile(root + f, 'utf8'), /@font-face\{font-family:'Plus Jakarta Sans'/, `${f} has no @font-face`);
  }
  assert.match(await readFile(`${root}assets/area.css`, 'utf8'), /@font-face\{font-family:'Plus Jakarta Sans'/);
});

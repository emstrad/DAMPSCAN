/**
 * Host-based routing for the two sites.
 *
 * vercel.json rewrites are evaluated AFTER the filesystem, so a rewrite on "/"
 * never fires: "/" already matches public/index.html and is served directly.
 * Middleware runs before the filesystem, which is why the London routing lives
 * here rather than in vercel.json.
 *
 * Two jobs:
 *   1. Serve the London site, and its own robots, sitemap and llms files, on
 *      the London host. These are rewrites, so the URL the visitor sees, and
 *      the URL Google indexes, stays clean.
 *   2. Keep one page on one URL. Both domains run off one Vercel project, so
 *      every file is reachable on both hosts. Without these redirects the ATi
 *      page also answers on dampscan.co.uk/london.html, which is a duplicate
 *      of the ATi home page on the wrong brand's domain.
 *   3. Serve the hub, area, service and guide pages. /damp-survey, /services
 *      and /guides resolve to a hub, and /damp-survey/<slug>, /services/<slug>
 *      and /guides/<slug> to a detail page, all to a different file on each
 *      host, so both sites can use the same tidy URL shape.
 *
 * Everything else, /api, /staff, /assets, is shared by both domains and is not
 * matched here at all.
 */
import { rewrite, next } from '@vercel/edge';
import { SURVEY_BRANDS, SURVEY_SITES, DAMP_GROUP, BUILD_KEYS } from './lib/survey-brands.js';

/* Every survey brand's own files and host, from lib/survey-brands.js. DampScan is the project's default and
   owns the unprefixed files. The matcher below must still list each brand's files by name (Vercel reads it
   as written): test/middleware.test.js fails if one is missing. */
const DEFAULT_KEY = 'dampscan';
const BRAND_OF = Object.fromEntries(SURVEY_SITES.map((s) => [SURVEY_BRANDS[s].build, SURVEY_BRANDS[s]]));
const hostRe = (host) => new RegExp(`^(www\\.)?${host.replace(/\./g, '\\.')}$`, 'i');

export const config = {
  matcher: [
    '/', '/index.html', '/london.html', '/roofing.html', '/ac.html', '/bh.html',
    '/robots.txt', '/sitemap.xml', '/llms.txt',
    '/damp-survey', '/damp-survey/', '/damp-survey/:slug',
    '/damp-proofing', '/damp-proofing/', '/damp-proofing/:slug',
    '/roofing-in', '/roofing-in/', '/roofing-in/:slug',
    '/services', '/services/', '/services/:slug',
    '/guides', '/guides/', '/guides/:slug',
    '/pricing', '/pricing/', '/estate-agents', '/estate-agents/', '/our-independence', '/our-independence/',
    '/our-work', '/our-work/', '/our-work/:slug', '/sitemap-work.xml',
    '/problems', '/problems/', '/problems/:slug',
    '/seasonal', '/seasonal/', '/seasonal/:slug',
    '/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/:path*',
    '/.well-known/oauth-authorization-server', '/.well-known/oauth-authorization-server/:path*',
    '/.well-known/openid-configuration',
    '/areas/:path*', '/hubs/:path*', '/service-pages/:path*', '/guide-pages/:path*',
    '/proofing-pages/:path*', '/seasonal-pages/:path*', '/pricing/:path*',
    '/robots-london.txt', '/sitemap-london.xml', '/llms-london.txt',
    '/robots-bh.txt', '/sitemap-bh.xml', '/llms-bh.txt',
    /* new-company:matcher */
    '/privacy', '/damp-surveyor-jobs', '/damp-surveyor-jobs/:slug', '/jobs/:path*', '/staff', '/staff/:path*',
    '/m/:token', '/a/:token', '/t/:token', '/b/:token'
  ]
};

/* The damp brands never lead to each other (the owner's choice, 6 Nov 2026;
   BH Damp Survey the third, 20 Dec 2026, and every company added to lib/survey-brands.js): on each host, the others' raw files
   are simply not there, rather than redirected across, which would itself
   show the link. */
const DAMP_KEYS = BUILD_KEYS;
const OTHER_DAMP = Object.fromEntries(DAMP_KEYS.map((k) => [k, DAMP_KEYS.filter((o) => o !== k)]));
const ROOT_FILES = Object.fromEntries(DAMP_KEYS.map((k) => [k, k === DEFAULT_KEY ? [] : Object.values(BRAND_OF[k].files)]));
function otherBrandsFile(key, path) {
  const others = OTHER_DAMP[key];
  if (!others) return false;
  return others.some((other) => ROOT_FILES[other].includes(path) || path === `/pricing/${other}.html`
    || new RegExp(`^/(areas|hubs|service-pages|guide-pages|proofing-pages|seasonal-pages)/${other}(/|$)`).test(path));
}

const LONDON_HOST = hostRe(BRAND_OF.ati.host);
/* The survey companies with their own books (BH Damp Survey and on): the staff area never shows on their hosts. */
const OWN_HOSTS = SURVEY_SITES.filter((s) => !DAMP_GROUP.includes(s)).map((s) => hostRe(SURVEY_BRANDS[s].host));
/* Damp Surveyor Jobs (scripts/jobs-site.js): its own pages only, and nothing of the survey brands. */
const JOBS_HOST = /^(www\.)?dampsurveyorjobs\.co\.uk$/i;
const NOT_FOUND = () => new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain' } });

/** The jobs host: its home, privacy and town pages, robots, sitemap and llms; everything else of ours is not there. */
function jobsSite(request, path) {
  const to = (p) => rewrite(new URL(p, request.url));
  if (path === '/' || path === '/index.html') return to('/jobs/home.html');
  if (path === '/privacy' || path === '/privacy/') return to('/jobs/privacy.html');
  if (path === '/robots.txt') return to('/jobs/robots.txt');
  if (path === '/sitemap.xml') return to('/jobs/sitemap.xml');
  if (path === '/llms.txt') return to('/jobs/llms.txt');
  const town = path.match(/^\/damp-surveyor-jobs\/([a-z0-9-]+)$/);
  if (town) return to(`/jobs/${town[1]}.html`);
  if (path === '/damp-surveyor-jobs' || path === '/damp-surveyor-jobs/') return Response.redirect(new URL('/', request.url), 301);
  return NOT_FOUND();
}
const KENT_HOST = hostRe(BRAND_OF.dampscan.host);

/**
 * Which brand a host is, and where that brand's pages live.
 *
 * This was two damp hosts and a boolean, and the boolean decided the directory:
 * anything that was not London was served DampScan. A third domain pointed at
 * this project would therefore have answered every one of its URLs with damp
 * content under a roofing canonical, which is the worst thing a shared project
 * can do to a new brand. Adding one here is now the whole change.
 *
 * `areas` is the public path the area pages sit under, because it is part of
 * the brand's language rather than a shared convention: damp says damp-survey,
 * roofing says roofing-in. A brand with no area pages yet leaves it null and
 * nothing routes there.
 *
 * `files` are the per brand root documents. DampScan is the project's default
 * and so owns the unprefixed ones; every other brand names its own.
 */
const SITES = {
  ...Object.fromEntries(DAMP_KEYS.map((k) => { const f = BRAND_OF[k].files; return [k, { origin: BRAND_OF[k].origin, areas: '/damp-survey',
    files: k === DEFAULT_KEY ? {} : { '/': f.home, '/robots.txt': f.robots, '/sitemap.xml': f.sitemap, '/llms.txt': f.llms } }]; })),
  /* `home` is load bearing rather than documentation: public/index.html is
     DampScan's, so a brand without its own home file would be served a damp
     home page under its own domain. The regional pages keep the /roofing-in
     URLs the old vergeroofing.com used. */
  roofing: {
    origin: 'https://vergeroofing.com',
    areas: '/roofing-in',
    /* Rendered by a function, because staff publish the photos. */
    gallery: true,
    files: {
      '/robots.txt': '/robots-roofing.txt',
      '/sitemap.xml': '/sitemap-roofing.xml',
      '/llms.txt': '/llms-roofing.txt',
      '/': '/roofing.html'
    },
    home: true
  },
  ac: {
    origin: 'https://coolright.co.uk',
    areas: null,
    files: {
      '/robots.txt': '/robots-ac.txt',
      '/sitemap.xml': '/sitemap-ac.xml',
      '/llms.txt': '/llms-ac.txt',
      '/': '/ac.html'
    },
    gallery: true,
    home: true
  }
};

const HOSTS = [
  ...DAMP_KEYS.map((k) => [hostRe(BRAND_OF[k].host), k]),
  [/^(www\.)?vergeroofing\.com$/i, 'roofing'],
  [/^(www\.)?coolright\.co\.uk$/i, 'ac']
];

/* Every brand's home page is a real file in public/, which means it is
   reachable by that filename on every host. london.html was already redirected
   off the Kent domain for that reason; the same has to hold for every pair,
   or dampscan.co.uk/roofing.html serves a roofing home page under a damp
   domain and a roofing visitor can be handed the ATi one. */
const HOME_FILES = {
  ...Object.fromEntries(DAMP_KEYS.filter((k) => k !== DEFAULT_KEY).map((k) => [BRAND_OF[k].files.home, k])),
  '/roofing.html': 'roofing',
  '/ac.html': 'ac'
};

function knownHost(host) {
  return HOSTS.some(([pattern]) => pattern.test(host));
}

/* Previews and the vercel.app hostnames have no brand of their own, so they
   fall back to the project's default rather than guessing from the URL. */
function siteFor(host) {
  for (const [pattern, key] of HOSTS) if (pattern.test(host)) return key;
  return 'dampscan';
}

export default function middleware(request) {
  const url = new URL(request.url);
  const path = url.pathname;

  /* How an AI assistant finds out where to sign in to the staff area: see
     lib/routes/admin/oauth.js. The same on every host. */
  if (path.startsWith('/.well-known/oauth-protected-resource')) return rewrite(new URL('/api/admin/oauth?step=resource', request.url));
  if (path.startsWith('/.well-known/oauth-authorization-server') || path === '/.well-known/openid-configuration') {
    return rewrite(new URL('/api/admin/oauth?step=meta', request.url));
  }
  /* A customer's page by its short link (/m/<token>), so a text stays one
     text long; the page reads the token from the path. Same on both hosts. */
  if (/^\/m\/[A-Za-z0-9_-]{20,64}$/.test(path)) return rewrite(new URL('/my.html', request.url));
  /* An estate agent's page (/a/<token>, lib/agent-portal.js), the same way. */
  if (/^\/a\/[A-Za-z0-9_-]{20,64}$/.test(path)) return rewrite(new URL('/agent.html', request.url));
  /* A tenant's link to pick a time (lib/tenant-link.js), the same way. */
  if (/^\/t\/[A-Za-z0-9_-]{20,40}$/.test(path)) return rewrite(new URL('/tenant.html', request.url));
  /* A customer's page before they book (lib/book-page.js), the same way. */
  if (/^\/b\/[A-Za-z0-9_-]{20,40}$/.test(path)) return rewrite(new URL('/book.html', request.url));
  const host = (request.headers.get('host') || '').split(':')[0];
  if (JOBS_HOST.test(host)) return jobsSite(request, path);
  /* The jobs site's files belong on its own host, and the staff area (which names DampScan) never
     shows on a survey company's own host: elsewhere they are not there. */
  if (path.startsWith('/jobs/') && knownHost(host)) return NOT_FOUND();
  if ((path === '/staff' || path.startsWith('/staff/')) && OWN_HOSTS.some((h) => h.test(host))) return NOT_FOUND();
  if (path === '/staff' || path.startsWith('/staff/') || path.startsWith('/damp-surveyor-jobs')) return next();
  const london = LONDON_HOST.test(host);
  const key = siteFor(host);
  /* Privacy and the advertising cookie choice, for the brand that runs adverts (scripts/privacy-page.js). */
  if (path === '/privacy' || path === '/privacy/') return london ? rewrite(new URL('/hubs/ati/privacy.html', request.url)) : next();
  const site = SITES[key];

  if (knownHost(host) && otherBrandsFile(key, path)) {
    return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain' } });
  }

  /* A brand whose home page has not been written does not borrow another's. */
  if (path === '/' && site.home === false) {
    return new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain' } });
  }

  // index.html is the same document as "/", on every host including previews.
  if (path === '/index.html') {
    return Response.redirect(new URL('/', url), 301);
  }

  // A brand's home file belongs on that brand's domain. On its own host it is
  // "/", on another brand's host it is sent to its own origin, and on a
  // preview deployment there is no separate host to send it to, so it is left
  // alone and served as a file.
  const owner = HOME_FILES[path];
  if (owner) {
    if (key === owner) return Response.redirect(new URL('/', url), 301);
    if (knownHost(host)) return Response.redirect(`${SITES[owner].origin}/`, 301);
    return next();
  }

  // Area pages. Both sites want the same public path, and one Vercel project
  // serves both domains, so the files live in per site directories and the host
  // picks which one answers. The visitor and Google only ever see
  // /damp-survey/<slug>, which is what the canonical on each page says.
  const dir = key;

  // The hubs sit above the detail pages and are what the nav and the
  // breadcrumbs point at. vercel.json sets trailingSlash false, so the bare
  // path is canonical here too and the slashed form redirects onto it. Serving
  // the slashed form instead would fight that setting and loop.
  // Both practices publish now, and each host must resolve to its own fees.
  // Falling through to the other firm's page would show a Kent customer London
  // prices, which is the one mistake a pricing page cannot survive.
  if (path === '/pricing/') return Response.redirect(new URL('/pricing', url), 301);
  if (path === '/pricing') {
    /* A brand that quotes every job has no pricing page. Falling through is
       right: nothing serves it and the 404 is honest. */
    if (key === 'roofing') return next();
    return rewrite(new URL(`/pricing/${OTHER_DAMP[key] ? key : 'dampscan'}.html`, request.url));
  }

  /* ATi's page for estate agents (scripts/agents-page.js); DampScan has none yet, so its 404 is honest. */
  if (path === '/estate-agents/') return Response.redirect(new URL('/estate-agents', url), 301);
  if (path === '/estate-agents') return london ? rewrite(new URL('/hubs/ati/estate-agents.html', request.url)) : next();

  /* Each damp site's independence page (scripts/independence-page.js), its own on its own host. */
  if (path === '/our-independence/') return Response.redirect(new URL('/our-independence', url), 301);
  if (path === '/our-independence') return OTHER_DAMP[key] ? rewrite(new URL(`/hubs/${key}/independence.html`, request.url)) : next();

  if (path === '/our-work/') return Response.redirect(new URL('/our-work', url), 301);
  if (path === '/our-work') {
    /* Only a brand with a gallery has the page; anywhere else it is a 404. */
    if (!site.gallery) return next();
    return rewrite(new URL(`/api/gallery?site=${key}`, request.url));
  }
  /* A finished job's own page, and the sitemap listing them, both rendered
     by the gallery function because jobs are published from the staff area. */
  const work = path.match(/^\/our-work\/([a-z0-9-]+)$/);
  if (work) {
    if (!site.gallery) return next();
    return rewrite(new URL(`/api/gallery?site=${key}&job=${work[1]}`, request.url));
  }
  if (path === '/sitemap-work.xml') {
    if (!site.gallery) return next();
    return rewrite(new URL(`/api/gallery?site=${key}&sitemap=1`, request.url));
  }

  if (site.areas && path === `${site.areas}/`) return Response.redirect(new URL(site.areas, url), 301);
  if (path === '/services/') return Response.redirect(new URL('/services', url), 301);
  if (path === '/guides/') return Response.redirect(new URL('/guides', url), 301);
  if (path === '/problems/' || path === '/seasonal/') return Response.redirect(new URL(path.slice(0, -1), url), 301);
  if (path === '/problems' || path === '/seasonal') return rewrite(new URL(`/hubs/${dir}${path}.html`, request.url));
  const topic = path.match(/^\/(problems|seasonal)\/([a-z0-9-]+)$/);
  if (topic) return rewrite(new URL(`/${topic[1] === 'problems' ? 'problem' : 'seasonal'}-pages/${dir}/${topic[2]}.html`, request.url));
  if (site.areas && path === site.areas) return rewrite(new URL(`/hubs/${dir}/areas.html`, request.url));
  if (path === '/services') return rewrite(new URL(`/hubs/${dir}/services.html`, request.url));
  if (path === '/guides') return rewrite(new URL(`/hubs/${dir}/guides.html`, request.url));

  /* "damp proofing <place>" pages, on the two damp brands only. Neither
     sells damp proofing; these pages say why to survey first. The bare path
     has no hub of its own and goes to the damp proofing service page. */
  if (site.areas === '/damp-survey') {
    if (path === '/damp-proofing' || path === '/damp-proofing/') return Response.redirect(new URL('/services/damp-proofing', url), 301);
    const proof = path.match(/^\/damp-proofing\/([a-z0-9-]+)$/);
    if (proof) return rewrite(new URL(`/proofing-pages/${dir}/${proof[1]}.html`, request.url));
  }

  const area = site.areas && path.match(new RegExp(`^${site.areas}/([a-z0-9-]+)$`));
  /* A damp brand's area page goes through api/gallery.js, which puts its approved
     "What we've found" section into the HTML itself (lib/area-page.js). */
  if (area && OTHER_DAMP[key]) return rewrite(new URL(`/api/gallery?site=${dir}&area=${area[1]}`, request.url));
  if (area) return rewrite(new URL(`/areas/${dir}/${area[1]}.html`, request.url));

  const service = path.match(/^\/services\/([a-z0-9-]+)$/);
  if (service) return rewrite(new URL(`/service-pages/${dir}/${service[1]}.html`, request.url));

  const guide = path.match(/^\/guides\/([a-z0-9-]+)$/);
  if (guide) return rewrite(new URL(`/guide-pages/${dir}/${guide[1]}.html`, request.url));

  // cleanUrls is off, so the file path is the only path and this is
  // unambiguous. The browser still shows the original URL: this is a rewrite.
  const file = site.files[path];
  if (file) return rewrite(new URL(file, request.url));

  return next();
}

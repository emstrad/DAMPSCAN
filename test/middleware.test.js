/**
 * Host routing. Both domains run off one Vercel project, so the only thing
 * telling the two sites apart is the Host header. Getting this wrong serves the
 * wrong brand on a domain, which is why it is tested rather than eyeballed.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import middleware from '../middleware.js';

const KENT = 'dampscan.co.uk';
const LONDON = 'atidampsurvey.co.uk';

function call(host, path) {
  const request = new Request(`https://${host}${path}`, { headers: { host } });
  return middleware(request);
}

/** The internal path a rewrite points at, or null if this is not a rewrite. */
function rewrittenTo(res) {
  const target = res.headers.get('x-middleware-rewrite');
  return target ? new URL(target).pathname : null;
}

function redirect(res) {
  return { status: res.status, to: res.headers.get('location') };
}

test('the London host gets the London page at the root', () => {
  assert.equal(rewrittenTo(call(LONDON, '/')), '/london.html');
  assert.equal(rewrittenTo(call(`www.${LONDON}`, '/')), '/london.html');
});

test('the Kent host is left alone at the root', () => {
  assert.equal(rewrittenTo(call(KENT, '/')), null);
});

test('the London host gets its own robots, sitemap and llms files', () => {
  assert.equal(rewrittenTo(call(LONDON, '/robots.txt')), '/robots-london.txt');
  assert.equal(rewrittenTo(call(LONDON, '/sitemap.xml')), '/sitemap-london.xml');
  assert.equal(rewrittenTo(call(LONDON, '/llms.txt')), '/llms-london.txt');
});

test('the Kent host keeps the default robots, sitemap and llms files', () => {
  for (const path of ['/robots.txt', '/sitemap.xml', '/llms.txt']) {
    assert.equal(rewrittenTo(call(KENT, path)), null, path);
  }
});

// Duplicate URLs are the thing to avoid here: the same document answering on
// two paths splits its own ranking signals.
test('index.html redirects to the root it duplicates', () => {
  assert.deepEqual(redirect(call(KENT, '/index.html')), {
    status: 301,
    to: 'https://dampscan.co.uk/'
  });
});

test('index.html on the London host stays on the London host', () => {
  assert.deepEqual(redirect(call(LONDON, '/index.html')), {
    status: 301,
    to: 'https://atidampsurvey.co.uk/'
  });
});

test('neither damp site leads to the other: the other brand\'s files are not found', () => {
  for (const path of ['/london.html', '/llms-london.txt', '/pricing/ati.html', '/areas/ati/camden.html', '/hubs/ati/areas.html']) {
    assert.equal(call(KENT, path).status, 404, `${path} on DampScan`);
  }
  for (const path of ['/pricing/dampscan.html', '/areas/dampscan/maidstone.html', '/service-pages/dampscan/rising-damp.html']) {
    assert.equal(call(LONDON, path).status, 404, `${path} on ATi`);
  }
  assert.notEqual(call(KENT, '/areas/dampscan/maidstone.html').status, 404, 'its own raw files still serve');
});

test('london.html on the London host collapses to the root', () => {
  assert.deepEqual(redirect(call(LONDON, '/london.html')), {
    status: 301,
    to: 'https://atidampsurvey.co.uk/'
  });
});

// A preview deployment has neither production host, so there is nowhere to send
// the London page. It has to stay reachable as a file or previews cannot show it.
test('a preview deployment still serves london.html directly', () => {
  const res = call('dampscan-abc123.vercel.app', '/london.html');
  assert.equal(rewrittenTo(res), null);
  assert.equal(res.headers.get('location'), null);
});

test('a preview deployment serves the Kent site at the root', () => {
  assert.equal(rewrittenTo(call('dampscan-abc123.vercel.app', '/')), null);
});

test('a host with a port is matched on the hostname alone', () => {
  const host = `${LONDON}:3000`;
  const request = new Request(`https://${LONDON}/`, { headers: { host } });
  assert.equal(rewrittenTo(middleware(request)), '/london.html');
});

/* Area pages. Both sites use /damp-survey/<slug>, and the host decides which
   file answers, so a wrong turn here serves the other brand's page. */
/* A damp area page goes through api/gallery.js, which adds its approved findings (lib/area-page.js). */
const areaTo = (res) => { const t = res.headers.get('x-middleware-rewrite'); if (!t) return null; const u = new URL(t); return `${u.pathname}?${u.searchParams}`; };
test('an area page resolves to the right site directory', () => {
  assert.equal(areaTo(call(KENT, '/damp-survey/maidstone')), '/api/gallery?site=dampscan&area=maidstone');
  assert.equal(areaTo(call(LONDON, '/damp-survey/islington')), '/api/gallery?site=ati&area=islington');
  assert.equal(areaTo(call(`www.${LONDON}`, '/damp-survey/hackney')), '/api/gallery?site=ati&area=hackney');
});

test('a preview deployment serves the Kent area pages', () => {
  assert.equal(
    areaTo(call('dampscan-abc.vercel.app', '/damp-survey/brighton')),
    '/api/gallery?site=dampscan&area=brighton'
  );
});

test('an area path that is not a plain slug is left alone', () => {
  // The matcher only offers these segments, but the handler is not allowed to
  // assume that: a path it does not recognise must fall through, not rewrite.
  for (const path of ['/damp-survey/a/b', '/damp-survey/UPPER']) {
    assert.equal(rewrittenTo(call(KENT, path)), null, path);
  }
});

test('the hubs resolve per host, and are what the nav points at', () => {
  assert.equal(rewrittenTo(call(KENT, '/damp-survey')), '/hubs/dampscan/areas.html');
  assert.equal(rewrittenTo(call(LONDON, '/damp-survey')), '/hubs/ati/areas.html');
  assert.equal(rewrittenTo(call(KENT, '/services')), '/hubs/dampscan/services.html');
  assert.equal(rewrittenTo(call(LONDON, '/services')), '/hubs/ati/services.html');
});

test('each host resolves /pricing to its own fees and never the other firm\'s', () => {
  // Both practices publish now, and the fees are the same figures, so a
  // crossed wire would not look obviously wrong on the page. It would still be
  // a Kent customer reading London terms, with London coverage and a London
  // sister-practice referral in the small print. Worth pinning both ways.
  assert.equal(rewrittenTo(call(LONDON, '/pricing')), '/pricing/ati.html');
  assert.equal(rewrittenTo(call(KENT, '/pricing')), '/pricing/dampscan.html');

  for (const host of [LONDON, KENT]) {
    const slash = call(host, '/pricing/');
    assert.equal(slash.status, 301);
    assert.equal(new URL(slash.headers.get('location')).pathname, '/pricing');
  }
});

test('a guide resolves to the right site directory, and the hub to its own file', () => {
  assert.equal(rewrittenTo(call(KENT, '/guides')), '/hubs/dampscan/guides.html');
  assert.equal(rewrittenTo(call(LONDON, '/guides')), '/hubs/ati/guides.html');
  assert.equal(
    rewrittenTo(call(KENT, '/guides/woodworm-and-rot-treatment-cost')),
    '/guide-pages/dampscan/woodworm-and-rot-treatment-cost.html'
  );
  assert.equal(
    rewrittenTo(call(`www.${LONDON}`, '/guides/woodworm-and-rot-treatment-cost')),
    '/guide-pages/ati/woodworm-and-rot-treatment-cost.html'
  );
  assert.equal(rewrittenTo(call(KENT, '/guides/UPPER')), null, 'not a plain slug');
});

test('the trailing slash form redirects onto the bare path, so there is one URL', () => {
  for (const [from, to] of [['/services/', '/services'], ['/damp-survey/', '/damp-survey'], ['/guides/', '/guides']]) {
    const res = call(KENT, from);
    assert.equal(res.status, 301, from);
    assert.equal(new URL(res.headers.get('location')).pathname, to, from);
  }
});

test('a service page resolves to the right site directory', () => {
  assert.equal(
    rewrittenTo(call(KENT, '/services/rising-damp')),
    '/service-pages/dampscan/rising-damp.html'
  );
  assert.equal(
    rewrittenTo(call(LONDON, '/services/rising-damp')),
    '/service-pages/ati/rising-damp.html'
  );
});

test('a service path that is not a plain slug is left alone', () => {
  for (const path of ['/services/a/b', '/services/UPPER']) {
    assert.equal(rewrittenTo(call(KENT, path)), null, path);
  }
});

/* Verge Roofing. Before this host existed the directory was chosen by a
   boolean, so anything that was not London was served DampScan: a third domain
   pointed at this project would have answered every URL with damp content under
   a roofing canonical. These assert the brand actually gets its own pages. */
const ROOFING = 'vergeroofing.com';

test('the roofing host is served roofing pages, never the damp ones', async () => {
  assert.equal(rewrittenTo(await call(ROOFING, '/services')), '/hubs/roofing/services.html');
  assert.equal(rewrittenTo(await call(ROOFING, '/guides')), '/hubs/roofing/guides.html');
  assert.equal(rewrittenTo(await call(ROOFING, '/services/re-roofs')), '/service-pages/roofing/re-roofs.html');
  assert.equal(rewrittenTo(await call(ROOFING, '/guides/repair-or-replace-a-roof')),
    '/guide-pages/roofing/repair-or-replace-a-roof.html');
});

test('each brand is served its own home page, never another brand\'s', async () => {
  assert.equal(rewrittenTo(await call(ROOFING, '/')), '/roofing.html');
  assert.equal(rewrittenTo(await call(LONDON, '/')), '/london.html');
  /* DampScan is the project default and owns index.html, so nothing rewrites. */
  assert.equal(rewrittenTo(await call(KENT, '/')), null);
});

test('roofing has no pricing page, and its area pages keep the old /roofing-in URLs', async () => {
  /* next() leaves the request to the filesystem, where no pricing page exists. */
  assert.equal(rewrittenTo(await call(ROOFING, '/pricing')), null);
  assert.equal(rewrittenTo(await call(ROOFING, '/roofing-in')), '/hubs/roofing/areas.html');
  assert.equal(rewrittenTo(await call(ROOFING, '/roofing-in/essex-and-east')), '/areas/roofing/essex-and-east.html');
  /* The damp path means nothing on the roofing domain, and the roofing path
     nothing on a damp one. */
  assert.equal(rewrittenTo(await call(ROOFING, '/damp-survey/essex-and-east')), null);
  assert.equal(rewrittenTo(await call(KENT, '/roofing-in/essex-and-east')), null);
});

test('the /our-work page is the gallery function on Verge, and no other brand has one', async () => {
  const res = await call(ROOFING, '/our-work');
  assert.equal(rewrittenTo(res), '/api/gallery');
  assert.equal(new URL(res.headers.get('x-middleware-rewrite')).searchParams.get('site'), 'roofing');
  assert.equal(rewrittenTo(await call(KENT, '/our-work')), null);
  assert.equal(rewrittenTo(await call(LONDON, '/our-work')), null);
});

test('each brand is served its own robots, sitemap and llms at the shared paths', async () => {
  assert.equal(rewrittenTo(await call(ROOFING, '/robots.txt')), '/robots-roofing.txt');
  assert.equal(rewrittenTo(await call(ROOFING, '/sitemap.xml')), '/sitemap-roofing.xml');
  assert.equal(rewrittenTo(await call(ROOFING, '/llms.txt')), '/llms-roofing.txt');
  assert.equal(rewrittenTo(await call(LONDON, '/robots.txt')), '/robots-london.txt');
  /* DampScan is the project default and owns the unprefixed files, so nothing
     rewrites and the file answers directly. */
  assert.equal(rewrittenTo(await call(KENT, '/robots.txt')), null);
});

const AC = 'coolright.co.uk';

test('the CoolRight host is served its own pages and its own root files', async () => {
  assert.equal(rewrittenTo(await call(AC, '/')), '/ac.html');
  assert.equal(rewrittenTo(await call(AC, '/services')), '/hubs/ac/services.html');
  assert.equal(rewrittenTo(await call(AC, '/services/multi-split-systems')),
    '/service-pages/ac/multi-split-systems.html');
  assert.equal(rewrittenTo(await call(AC, '/guides/air-conditioning-installation-cost')),
    '/guide-pages/ac/air-conditioning-installation-cost.html');
  assert.equal(rewrittenTo(await call(AC, '/robots.txt')), '/robots-ac.txt');
  assert.equal(rewrittenTo(await call(AC, '/sitemap.xml')), '/sitemap-ac.xml');
});

test('no brand can reach another brand\'s pages through the shared paths', async () => {
  /* The whole hazard of four brands on one deployment, asserted directly. */
  for (const [host, dir] of [[KENT, 'dampscan'], [LONDON, 'ati'], [ROOFING, 'roofing'], [AC, 'ac']]) {
    const target = rewrittenTo(await call(host, '/services'));
    assert.equal(target, `/hubs/${dir}/services.html`, `${host} must get its own services hub`);
  }
});


test('a brand\'s home file requested on another brand\'s host is sent to its own domain', async () => {
  /* Every home page is a file in public/, so it is reachable by filename on
     every host. Left alone, dampscan.co.uk/roofing.html served a roofing home
     page under a damp domain and a roofing visitor could be handed ATi's. */
  assert.equal(redirect(await call(KENT, '/roofing.html')).to, 'https://vergeroofing.com/');
  assert.equal(redirect(await call(KENT, '/ac.html')).to, 'https://coolright.co.uk/');
  assert.equal(redirect(await call(ROOFING, '/london.html')).to, 'https://atidampsurvey.co.uk/');
  assert.equal(redirect(await call(ROOFING, '/ac.html')).to, 'https://coolright.co.uk/');
  assert.equal(redirect(await call(AC, '/roofing.html')).to, 'https://vergeroofing.com/');
  /* On its own host the file is simply "/". */
  assert.equal(redirect(await call(ROOFING, '/roofing.html')).to, 'https://vergeroofing.com/');
  assert.equal(redirect(await call(AC, '/ac.html')).to, 'https://coolright.co.uk/');
});

test('problem and seasonal pages, job pages and the job sitemap route per brand', async () => {
  assert.equal(rewrittenTo(await call(ROOFING, '/problems')), '/hubs/roofing/problems.html');
  assert.equal(rewrittenTo(await call(ROOFING, '/problems/roof-leaking')), '/problem-pages/roofing/roof-leaking.html');
  assert.equal(rewrittenTo(await call(KENT, '/seasonal/autumn-condensation-help')), '/seasonal-pages/dampscan/autumn-condensation-help.html');
  assert.equal(rewrittenTo(await call(LONDON, '/seasonal')), '/hubs/ati/seasonal.html');
  const job = await call(AC, '/our-work/new-split-system-in-bromley-br1-7');
  assert.equal(rewrittenTo(job), '/api/gallery');
  assert.equal(new URL(job.headers.get('x-middleware-rewrite')).searchParams.get('job'), 'new-split-system-in-bromley-br1-7');
  assert.equal(new URL((await call(ROOFING, '/sitemap-work.xml')).headers.get('x-middleware-rewrite')).searchParams.get('sitemap'), '1');
  /* The damp brands publish no jobs, so neither path means anything there. */
  assert.equal(rewrittenTo(await call(KENT, '/our-work/anything')), null);
  assert.equal(rewrittenTo(await call(KENT, '/sitemap-work.xml')), null);
});

/* "damp proofing <place>" pages: both damp brands, each from its own folder,
   and no other brand answers the path at all. */
test('a damp proofing page resolves to the right site directory', () => {
  assert.equal(rewrittenTo(call(KENT, '/damp-proofing/sevenoaks')), '/proofing-pages/dampscan/sevenoaks.html');
  assert.equal(rewrittenTo(call(LONDON, '/damp-proofing/croydon')), '/proofing-pages/ati/croydon.html');
});

test('the bare damp proofing path goes to the damp proofing service page', () => {
  const res = call(KENT, '/damp-proofing');
  assert.equal(res.status, 301);
  assert.equal(new URL(res.headers.get('location')).pathname, '/services/damp-proofing');
});

test('a damp proofing path on the roofing site is not routed', () => {
  assert.equal(rewrittenTo(call('vergeroofing.com', '/damp-proofing/sevenoaks')), null);
});

test('a customer\'s short link from a text opens their page on either host', () => {
  const t = 'r6s7Z0GCG-293fvGfDBEVnfJx9c_N-Sr';
  assert.equal(rewrittenTo(call(KENT, '/m/' + t)), '/my.html');
  assert.equal(rewrittenTo(call(LONDON, '/m/' + t)), '/my.html');
  assert.notEqual(rewrittenTo(call(KENT, '/m/short')), '/my.html', 'not a token');
});

/* BH Damp Survey (the owner, 20 Dec 2026): its own home, prices, robots, sitemap and llms files and
   pages, and no damp site reaches another's raw files, BH's included. */
test('the BH host gets its own pages, and no damp site reaches another\'s files', () => {
  const BH = 'bhdampsurvey.co.uk';
  assert.equal(rewrittenTo(call(BH, '/')), '/bh.html');
  assert.equal(rewrittenTo(call(`www.${BH}`, '/')), '/bh.html');
  assert.equal(rewrittenTo(call(BH, '/robots.txt')), '/robots-bh.txt');
  assert.equal(rewrittenTo(call(BH, '/sitemap.xml')), '/sitemap-bh.xml');
  assert.equal(rewrittenTo(call(BH, '/llms.txt')), '/llms-bh.txt');
  assert.equal(rewrittenTo(call(BH, '/pricing')), '/pricing/bh.html');
  assert.equal(rewrittenTo(call(BH, '/services/rising-damp')), '/service-pages/bh/rising-damp.html');
  assert.equal(rewrittenTo(call(BH, '/our-independence')), '/hubs/bh/independence.html');
  assert.equal(rewrittenTo(call(BH, '/damp-survey/poole')), '/api/gallery');
  for (const path of ['/london.html', '/pricing/dampscan.html', '/pricing/ati.html', '/areas/dampscan/maidstone.html', '/hubs/ati/services.html', '/robots-london.txt']) {
    assert.equal(call(BH, path).status, 404, `${path} on BH`);
  }
  for (const path of ['/bh.html', '/pricing/bh.html', '/areas/bh/poole.html', '/robots-bh.txt', '/llms-bh.txt']) {
    assert.equal(call(KENT, path).status === 404 || (redirect(call(KENT, path)).status === 301), true, `${path} on DampScan`);
    assert.equal(call(LONDON, path).status === 404 || (redirect(call(LONDON, path)).status === 301), true, `${path} on ATi`);
  }
  assert.notEqual(call(BH, '/areas/bh/poole.html').status, 404, 'its own raw files still serve');
});

/* Damp Surveyor Jobs (the owner, 20 Dec 2026): its own pages only, none of ours; its files and the
   staff area are not on BH's host or anyone else's. */
test('the jobs host serves only its own pages, and its files stay off every other host', () => {
  const JOBS = 'dampsurveyorjobs.co.uk';
  assert.equal(rewrittenTo(call(JOBS, '/')), '/jobs/home.html');
  assert.equal(rewrittenTo(call(`www.${JOBS}`, '/')), '/jobs/home.html');
  assert.equal(rewrittenTo(call(JOBS, '/privacy')), '/jobs/privacy.html');
  assert.equal(rewrittenTo(call(JOBS, '/damp-surveyor-jobs/bournemouth')), '/jobs/bournemouth.html');
  assert.equal(rewrittenTo(call(JOBS, '/robots.txt')), '/jobs/robots.txt');
  assert.equal(rewrittenTo(call(JOBS, '/sitemap.xml')), '/jobs/sitemap.xml');
  for (const path of ['/pricing', '/services', '/damp-survey/poole', '/staff', '/staff/calendar.html', '/london.html', '/bh.html', '/our-independence']) {
    assert.equal(call(JOBS, path).status, 404, `${path} on the jobs site`);
  }
  for (const host of [KENT, LONDON, 'bhdampsurvey.co.uk']) assert.equal(call(host, '/jobs/home.html').status, 404, `jobs files on ${host}`);
  assert.equal(call('bhdampsurvey.co.uk', '/staff/calendar.html').status, 404, 'no staff area on BH');
  assert.notEqual(call(KENT, '/staff/calendar.html').status, 404, 'the staff area stays on DampScan');
});

test('every survey brand in lib/survey-brands.js has its own files in the matcher and is served on its host', async () => {
  const { config } = await import('../middleware.js');
  const { SURVEY_BRANDS, SURVEY_SITES } = await import('../lib/survey-brands.js');
  for (const s of SURVEY_SITES) {
    const b = SURVEY_BRANDS[s];
    for (const f of Object.values(b.files)) assert.ok(config.matcher.includes(f), `${f} (${b.name}) missing from middleware.js's matcher`);
    if (s !== 'dampscan') assert.equal(rewrittenTo(call(b.host, '/')), b.files.home, `${b.name} home on ${b.host}`);
  }
});

test('privacy and the cookie choice: the brand that runs adverts, on its own host', () => {
  assert.equal(rewrittenTo(call(LONDON, '/privacy')), '/hubs/ati/privacy.html');
  assert.equal(rewrittenTo(call(KENT, '/privacy')), null);
});

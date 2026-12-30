/**
 * The SEO tool (the owner, 30 Dec 2026): what is worth going after, a bad day
 * at Google never losing the last good figures, one site shut never holding up
 * the others, a change only ever said yes to by an owner's own tap, three a
 * week, and a result that is the change's and not Christmas's.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { generateKeyPairSync } from 'node:crypto';
import pg from 'pg';

const pool = new pg.Pool({ connectionString: process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan', max: 4 });
Object.assign(process.env, { SESSION_SECRET: 'seo-secret-long-enough-xxxxxxxxxxxxxxxxx', IP_SALT: 'seo-salt-long-enough' });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
process.env.GSC_SERVICE_ACCOUNT = JSON.stringify({ client_email: 'r@x.iam.gserviceaccount.com', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) });

const { sift, worth, seoRun, seoSites, plain } = await import('../lib/seo.js');
const { propose, decide, markLive, measureChanges, verdict, changes, seoWaiting } = await import('../lib/seo-changes.js');
const { pathOf } = await import('../lib/seo-google.js');
const { callTool } = await import('../lib/routes/admin/mcp.js');
const { default: route } = await import('../lib/routes/admin/seo.js');
const { signSession, COOKIE_NAME } = await import('../lib/session.js');
const ALL = ['dampscan', 'ati-london', 'bh'], ATI = 'ati-london';
const q = async (t, p) => (await pool.query(t, p)).rows;

/* A pretend Google: each test says what it answers. */
let google, asked;
const site = (u) => ({ 'dampscan.co.uk': 'dampscan', 'atidampsurvey.co.uk': ATI, 'bhdampsurvey.co.uk': 'bh' }[u]);
const say = (body, status = 200) => new Response(JSON.stringify(body), { status });
const realFetch = globalThis.fetch;
before(async () => {
  await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  globalThis.fetch = async (url, o = {}) => {
    const u = String(url);
    if (u.includes('oauth2.googleapis.com')) return say({ access_token: 't', expires_in: 3600 });
    if (/\/sitemap\.xml$/.test(u) && !u.includes('googleapis')) return new Response('<urlset><url><loc>' + u.replace('sitemap.xml', '') + '</loc></url><url><loc>' + u.replace('sitemap.xml', 'pricing') + '</loc></url></urlset>');
    const body = o.body ? JSON.parse(o.body) : null;
    const s = site(decodeURIComponent(u.includes('urlInspection') ? body.siteUrl : u.split('/sites/')[1] || '').split('/')[0].replace('sc-domain:', ''));
    const kind = u.includes('urlInspection') ? 'inspect' : u.includes('/sitemaps/') ? 'hand' : u.endsWith('/sitemaps') ? 'maps' : 'figures';
    asked.push({ kind, s, body });
    return google(kind, s, body);
  };
});
after(async () => { globalThis.fetch = realFetch; await pool.query(RESET); await pool.end(); });
const RESET = 'truncate seo_sites, seo_pages, seo_changes, cron_beats, notifications, events, people, grants restart identity cascade';
const row = (page, query, clicks, impressions, position) => ({ keys: [page, query], clicks, impressions, position });
const good = (kind, s, body) => {
  if (kind === 'inspect') return say({ inspectionResult: { indexStatusResult: body.inspectionUrl.endsWith('/pricing') ? { verdict: 'NEUTRAL', coverageState: 'Crawled - currently not indexed' } : { verdict: 'PASS', coverageState: 'Submitted and indexed' } } });
  if (kind === 'maps') return say({ sitemap: s === 'bh' ? [] : [{ path: `https://${{ dampscan: 'dampscan.co.uk', [ATI]: 'atidampsurvey.co.uk' }[s]}/sitemap.xml` }] });
  if (kind === 'hand') return say({});
  if (body.dimensions) return say({ rows: [row(`https://${s}.x/damp-survey/brent`, 'damp survey brent', 1, 60, 14.2)] });
  return say({ rows: [{ clicks: 10, impressions: 1000, position: 29.14 }] });
};
beforeEach(async () => { await pool.query(RESET); asked = []; google = good; });

test('only searches for our work, never our own name, and one page however Google saw it', () => {
  assert.equal(worth(ATI, 'damp survey havering'), true);
  for (const no of ['asbestos survey bexley', 'ati damp survey reviews', 'atidampsurvey', '1 bed flat']) assert.equal(worth(ATI, no), false, no);
  assert.equal(worth('dampscan', 'dampscan kent'), false);
  assert.equal(worth('bh', 'damp survey bh1'), true, 'a postcode is not our name');
  assert.equal(pathOf('http://atidampsurvey.co.uk/?a=1'), '/');
  assert.equal(pathOf('https://atidampsurvey.co.uk/pricing/#x'), '/pricing');
});

test('nearly on page one: best chance first; seen on page one and not clicked apart', () => {
  const h = 'https://atidampsurvey.co.uk';
  const out = sift(ATI, [row(h + '/a', 'damp survey a', 1, 100, 19), row(h + '/b', 'damp survey b', 0, 80, 11.4), row(h + '/b/', 'mould survey b', 0, 20, 12), row(h + '/c', 'damp survey c', 0, 500, 45),
    row(h + '/d', 'damp surveyor d', 0, 40, 6), row(h + '/e', 'damp e', 4, 40, 3), row(h + '/f', 'asbestos f', 0, 900, 11), row(h + '/g', 'damp g', 0, 2, 11)]);
  assert.deepEqual(out.near.map((p) => p.path), ['/b', '/a']);
  assert.deepEqual([out.near[0].seen, out.near[0].words.map((w) => w.q)], [100, ['damp survey b', 'mould survey b']]);
  assert.deepEqual(out.unclicked.map((p) => p.path), ['/d']);
});

test('read once a day, pages checked, a new site given its sitemap', async () => {
  assert.deepEqual(await seoRun(), { read: 3, checked: 6 });
  assert.deepEqual(asked.filter((a) => a.kind === 'hand').map((a) => a.s), ['bh'], 'only the site Google had none for');
  const [ati, bh] = [(await seoSites([ATI]))[0], (await seoSites(['bh']))[0]];
  assert.deepEqual([ati.now, ati.near[0].path, bh.sitemap], [{ clicks: 10, seen: 1000, position: 29.1 }, '/damp-survey/brent', 'sent']);
  assert.deepEqual([ati.pages.all, ati.pages.listed, ati.pages.missing], [2, 1, [{ path: '/pricing', why: 'Google read it and left it out: say more that only this page can say' }]]);
  asked = [];
  assert.deepEqual(await seoRun(), { read: 0, checked: 0 }, 'not again today');
  assert.equal(asked.length, 0);
});

test('a bad day keeps the last figures and is tried again; a site shut to us never holds up the rest', async () => {
  await seoRun();
  await pool.query("update seo_sites set at = now() - interval '1 day'; update seo_pages set checked_at = null");
  google = (kind, s, body) => (s === ATI ? say({}, 500) : s === 'bh' && kind !== 'figures' ? say({}, 403) : good(kind, s, body));
  await seoRun();
  const [d, a, b] = await seoSites(ALL);
  assert.deepEqual([a.error, a.now.seen, a.near.length], ['unavailable', 1000, 1]);
  assert.deepEqual([d.error, d.pages.checked, b.error, b.pagesShut], [null, 2, null, true]);
  asked = []; google = good;
  await seoRun();
  assert.ok(asked.some((x) => x.s === ATI && x.kind === 'figures'), 'tried again within the hour');
  assert.ok(!asked.some((x) => x.s === 'bh'), 'and the shut one waits for its next daily read');
  assert.equal((await seoSites([ATI]))[0].error, null);
});

test('a site not shared says so, and nothing is asked without a key', async () => {
  google = () => say({}, 403);
  await seoRun();
  assert.equal((await seoSites(['bh']))[0].error, 'not_shared');
  const key = process.env.GSC_SERVICE_ACCOUNT; delete process.env.GSC_SERVICE_ACCOUNT; asked = [];
  assert.deepEqual(await seoRun(), { read: 0, checked: 0 }); assert.equal(await measureChanges(), 0); assert.equal(asked.length, 0);
  process.env.GSC_SERVICE_ACCOUNT = key;
  assert.equal(plain({ state: 'Duplicate, Google chose different canonical than user', copy_of: 'https://x.co.uk/pricing', path: '/a' }), 'Google treats it as a copy of /pricing');
});

const IDEA = { site: ATI, path: '/damp-survey/brent', title: 'Brent title', what: 'Page title: old words to new words here', why: 'Seen 60 times at position 14 in four weeks' };
test('proposals: in full, one a page, three a week, one alert a day', async () => {
  assert.match((await propose(ALL, { ...IDEA, what: 'short' }, 'Charvis')).error, /in full/);
  assert.match((await propose(['bh'], IDEA, 'Charvis')).error, /site is one of/);
  assert.match((await propose(ALL, { ...IDEA, path: '/<script>' }, 'Charvis')).error, /path is the page/);
  assert.equal((await propose(ALL, { ...IDEA, path: 'https://atidampsurvey.co.uk/damp-survey/brent/' }, 'Charvis')).id, 1);
  assert.match((await propose(ALL, IDEA, 'Jarvis')).error, /already has a change waiting for a yes/);
  await propose(ALL, { ...IDEA, path: '/b' }, 'Charvis'); await propose(ALL, { ...IDEA, site: 'dampscan' }, 'Jarvis');
  assert.match((await propose(ALL, { ...IDEA, path: '/d' }, 'Charvis')).error, /3 changes were proposed/);
  assert.equal((await q("select count(*)::int as n from notifications where kind = 'seo'"))[0].n, 1);
  await decide(ALL, { id: 1, op: 'no' }, 'Scott');
  assert.ok((await propose(ALL, { ...IDEA, path: '/d' }, 'Charvis')).id, 'one turned down makes room');
});

test('yes, live, measured, kept or undone, in that order only', async () => {
  const { id } = await propose(ALL, IDEA, 'Charvis');
  assert.match((await markLive(ALL, { id })).error, /said yes/);
  assert.ok((await decide(ALL, { id, op: 'keep' }, 'Scott')).error);
  assert.ok((await decide(['bh'], { id, op: 'yes' }, 'Scott')).error, 'not theirs');
  assert.equal((await decide(ALL, { id, op: 'yes' }, 'Scott')).ok, true);
  assert.equal((await markLive(ALL, { id, on: '2026-11-01' })).measuredOn, '2026-12-03');
  assert.ok((await decide(ALL, { id, op: 'keep' }, 'Scott')).error, 'not before its result');
  assert.equal(await measureChanges({ now: Date.parse('2026-12-01T12:00:00Z') }), 0, 'too soon');
  await pool.query(`insert into events (site, type, session_id, channel, landing_page, path, created_at) values
    ('ati-london', 'page_view', 'aaaaaaaa-0000-4000-8000-000000000001', 'organic', 'https://atidampsurvey.co.uk/damp-survey/brent/?x=1', '/damp-survey/brent', '2026-11-10'),
    ('ati-london', 'form_submit', 'aaaaaaaa-0000-4000-8000-000000000001', 'organic', null, '/damp-survey/brent', '2026-11-10')`);
  google = (k, s, b) => say({ rows: [b.dimensionFilterGroups ? (b.startDate < '2026-11-01' ? { clicks: 1, impressions: 100, position: 14 } : { clicks: 6, impressions: 160, position: 8 }) : { clicks: 100, impressions: 9000, position: 29 }] });
  assert.equal(await measureChanges({ now: Date.parse('2026-12-03T12:00:00Z') }), 1);
  assert.deepEqual(asked.filter((a) => a.body.dimensionFilterGroups).map((a) => [a.body.startDate, a.body.endDate]), [['2026-10-04', '2026-10-31'], ['2026-11-02', '2026-11-29']]);
  const re = new RegExp(asked.find((a) => a.body.dimensionFilterGroups).body.dimensionFilterGroups[0].filters[0].expression);
  assert.deepEqual(['http://a.uk/damp-survey/brent/', 'https://a.uk/damp-survey/brent', 'https://a.uk/damp-survey/brent-cross'].map((u) => re.test(u)), [true, true, false]);
  const [c] = await changes([ATI]);
  assert.deepEqual([c.result.verdict, c.result.before.enquiries, c.result.after.enquiries, await seoWaiting([ATI])], ['better', 0, 1, 1]);
  await decide(ALL, { id, op: 'undo' }, 'Tom');
  assert.equal((await markLive(ALL, { id })).status, 'undone');
  assert.ok((await propose(ALL, IDEA, 'Charvis')).id, 'the page is free again');
});

test('the result is the change\'s own, not the whole site\'s', () => {
  const f = (clicks, seen, position) => ({ clicks, seen, position }), flat = { siteBefore: f(100, 9000, 29), siteAfter: f(100, 9000, 29) };
  assert.equal(verdict({ before: f(5, 200, 15), after: f(6, 210, 11), ...flat }), 'better');
  assert.equal(verdict({ before: f(5, 200, 15), after: f(6, 210, 11), siteBefore: f(100, 9000, 29), siteAfter: f(120, 9000, 25) }), 'no change', 'everything moved up four');
  assert.equal(verdict({ before: f(10, 200, 8), after: f(5, 100, 8), siteBefore: f(100, 9000, 29), siteAfter: f(50, 4500, 29) }), 'no change', 'Christmas');
  assert.equal(verdict({ before: f(10, 200, 8), after: f(2, 180, 12), ...flat }), 'worse');
  assert.equal(verdict({ before: f(0, 3, 40), after: f(0, 4, 40), ...flat }), 'too few');
  assert.equal(verdict({ before: f(0, 0, 0), after: f(1, 60, 18), ...flat }), 'better', 'a new page now seen');
});

test('assistants see, propose and mark live; the yes is a person\'s own, and a surveyor has none of it', async () => {
  const owner = { isAdmin: true, name: 'Owners', businesses: ALL, levels: {}, viaAssistant: true, agentName: 'Charvis' };
  const run = async (name, args, scope = owner) => (await callTool(scope, { name, arguments: args })).structuredContent;
  await seoRun();
  assert.equal((await run('seo_view', { site: ATI })).sites[0].near[0].path, '/damp-survey/brent');
  assert.equal((await run('seo_propose', IDEA)).ok, true);
  assert.equal((await changes([ATI]))[0].by, 'Charvis');
  assert.equal((await run('seo_live', { change: 1 })).ok, false);
  const ben = { isAdmin: false, name: 'Ben', personId: 3, businesses: ['dampscan', ATI], levels: { dampscan: 'work', [ATI]: 'work' }, viaAssistant: true };
  assert.equal((await run('seo_view', {}, ben)).ok, false);
  const n = Math.floor(Date.now() / 1000), cookie = `${COOKIE_NAME}=${signSession({ sub: 0, name: 'Owners', role: 'admin', person: false, jti: 's', iat: n, exp: n + 3600 })}`;
  const call = async (extra) => { let out = ''; const res = { statusCode: 200, setHeader() {}, getHeader() {}, end(b) { out = b || ''; } }; await route({ method: 'POST', url: '/api/admin/seo', headers: { cookie }, socket: {}, body: { op: 'yes', id: 1 }, ...extra }, res); return [res.statusCode, JSON.parse(out)]; };
  assert.equal((await call({ mcpScope: owner }))[0], 403, 'never through an assistant');
  assert.equal((await call({}))[0], 200);
  assert.equal((await changes([ATI]))[0].status, 'approved');
});

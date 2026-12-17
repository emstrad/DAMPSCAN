/**
 * An estate agent's own logo (the owner, 17 Dec 2026): found on their website
 * (an image named logo first, then the touch icon, the share picture, the icon),
 * kept to approve, on their page only once approved; never a private or local
 * address, and an SVG sent so it can never run a script.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 2 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
const store = new Map();
mock.module('@vercel/blob', { namedExports: {
  put: async (path, body) => { store.set(path, body); return { pathname: path }; },
  get: async (path) => (store.has(path) ? { statusCode: 200, stream: new Response(store.get(path)).body } : null)
} });
mock.module('../lib/blob.js', { namedExports: { blobConfigured: () => true } });
const ADDR = { 'evalon.co.uk': '93.184.216.34', 'www.evalon.co.uk': '93.184.216.34', 'cdn.evalon.co.uk': '93.184.216.35', 'sneaky.example': '10.0.0.5' };
mock.module('node:dns/promises', { namedExports: { lookup: async (h) => { if (!ADDR[h]) throw new Error('nx'); return [{ address: ADDR[h], family: 4 }]; } } });
const L = await import('../lib/agent-logo.js');

before(async () => { await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); });
beforeEach(async () => { await pool.query('truncate estate_agents restart identity cascade'); store.clear(); });
after(async () => { await pool.end(); });

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47]), Buffer.alloc(400, 1)]);
const HOME = `<html><head><link rel="icon" href="/favicon.ico"><meta property="og:image" content="https://cdn.evalon.co.uk/share.jpg">
  <link rel="apple-touch-icon" href="/touch.png"></head><body><header><a href="/"><img class="site-logo" src="/img/evalon-logo.png" alt="Evalon Estates"></a></header>
  <img src="/house.jpg" alt="a house"></body></html>`;
function site(pages) {
  const seen = [];
  const f = async (u) => {
    const url = String(u); seen.push(url);
    const p = pages[url];
    if (!p) return new Response('no', { status: 404 });
    if (p.redirect) return new Response('', { status: 301, headers: { location: p.redirect } });
    return new Response(p.body, { status: 200, headers: { 'content-type': p.type } });
  };
  f.seen = seen; return f;
}

test('the website typed any way, and the logo picked before the icons', () => {
  assert.equal(L.siteUrl('evalon.co.uk'), 'https://evalon.co.uk');
  assert.equal(L.siteUrl('http://www.evalon.co.uk/'), 'https://www.evalon.co.uk');
  assert.equal(L.siteUrl('not a site'), null);
  const c = L.logoCandidates(HOME, 'https://evalon.co.uk/');
  assert.equal(c[0], 'https://evalon.co.uk/img/evalon-logo.png', 'the image named logo, in the header, first');
  assert.deepEqual(c.slice(1, 3), ['https://evalon.co.uk/touch.png', 'https://cdn.evalon.co.uk/share.jpg']);
  assert.ok(!c.some((x) => /house/.test(x)), 'never a photo of a house');
});

test('found, kept to approve, then on their page; a private address is never fetched', async () => {
  const a = Number((await pool.query(`insert into estate_agents (name, site) values ('Evalon Estates', 'dampscan') returning id`)).rows[0].id);
  const fetchImpl = site({
    'https://evalon.co.uk/': { redirect: 'https://www.evalon.co.uk/' },
    'https://www.evalon.co.uk/': { body: HOME, type: 'text/html' },
    'https://www.evalon.co.uk/img/evalon-logo.png': { body: PNG, type: 'image/png' }
  });
  assert.equal((await L.findLogo(a, 'evalon.co.uk', fetchImpl)).ok, true);
  let row = (await pool.query('select website, logo_found_path, logo_path from estate_agents where id = $1', [a])).rows[0];
  assert.equal(row.website, 'https://evalon.co.uk');
  assert.match(row.logo_found_path, /^agents\/\d+\/logo-.*\.png$/, 'kept under agents/, never leads/');
  assert.equal(row.logo_path, null, 'not on their page until approved');
  assert.equal((await L.approveLogo(a, true)).ok, true);
  row = (await pool.query('select logo_path, logo_type from estate_agents where id = $1', [a])).rows[0];
  assert.equal(row.logo_type, 'image/png');

  const res = { headers: {}, setHeader(k, v) { this.headers[k] = v; }, end(b) { this.body = b; } };
  await L.sendLogo(res, row);
  assert.equal(res.statusCode, 200);
  assert.match(res.headers['Content-Security-Policy'], /sandbox/);

  const evil = site({ 'https://sneaky.example/': { body: HOME, type: 'text/html' } });
  assert.ok((await L.findLogo(a, 'sneaky.example', evil)).error);
  assert.deepEqual(evil.seen, [], 'a private address is never asked');
  assert.ok((await L.findLogo(a, 'nowhere.invalid', site({}))).error);
});

test('an upload is checked and kept to approve', async () => {
  const a = Number((await pool.query(`insert into estate_agents (name, site) values ('Evalon Estates', 'dampscan') returning id`)).rows[0].id);
  assert.ok((await L.uploadLogo(a, PNG.toString('base64'), 'application/pdf')).error);
  assert.equal((await L.uploadLogo(a, PNG.toString('base64'), 'image/png')).ok, true);
  assert.equal((await L.approveLogo(a, true)).ok, true);
  assert.equal((await L.approveLogo(a, false)).ok, true);
  assert.equal((await pool.query('select logo_path from estate_agents where id = $1', [a])).rows[0].logo_path, null);
});

test('by itself from the email\'s own domain, never free mail, once a month', async () => {
  assert.equal(L.domainOf('jane@evalon.co.uk'), 'evalon.co.uk');
  assert.equal(L.domainOf('jane@gmail.com'), null);
  assert.equal(L.domainOf('jane@btinternet.com'), null);
  const a = Number((await pool.query(`insert into estate_agents (name, site, email) values ('Evalon Estates', 'dampscan', 'jane@evalon.co.uk') returning id`)).rows[0].id);
  await pool.query(`insert into estate_agents (name, site, email) values ('Sam Lettings', 'dampscan', 'sam@gmail.com')`);
  const fetchImpl = site({
    'https://evalon.co.uk/': { body: HOME, type: 'text/html' },
    'https://evalon.co.uk/img/evalon-logo.png': { body: PNG, type: 'image/png' }
  });
  assert.equal(await L.autoLogos(5, fetchImpl), 1);
  const row = (await pool.query('select website, logo_found_path, logo_path from estate_agents where id = $1', [a])).rows[0];
  assert.equal(row.website, 'https://evalon.co.uk');
  assert.ok(row.logo_found_path, 'found, waiting for a yes');
  assert.equal(row.logo_path, null, 'never on their page by itself');
  assert.equal(await L.autoLogos(5, fetchImpl), 0, 'not looked for again');
});

test('from an image address the assistant was given, checked the same way', async () => {
  const a = Number((await pool.query(`insert into estate_agents (name, site) values ('Evalon Estates', 'dampscan') returning id`)).rows[0].id);
  const fetchImpl = site({ 'https://cdn.evalon.co.uk/logo.png': { body: PNG, type: 'image/png' }, 'https://cdn.evalon.co.uk/page.html': { body: HOME, type: 'text/html' } });
  assert.ok((await L.logoFromImage(a, 'https://cdn.evalon.co.uk/page.html', fetchImpl)).error, 'not an image');
  assert.ok((await L.logoFromImage(a, 'https://sneaky.example/x.png', fetchImpl)).error, 'never a private address');
  assert.equal((await L.logoFromImage(a, 'https://cdn.evalon.co.uk/logo.png', fetchImpl)).ok, true);
  assert.ok((await pool.query('select logo_found_path from estate_agents where id = $1', [a])).rows[0].logo_found_path);
});

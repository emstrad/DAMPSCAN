/**
 * Settings, ChatGPT and Claude, in a real browser at phone size against the real routes (the owner, 31 Dec 2026): each
 * owner opens Settings signed in as themselves, taps "This is mine" beside the connection whose code is showing, types
 * it and it is theirs; a wrong code says so on that row; Remove asks first and the connection stops. Any page error fails it.
 */
import { test, before, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { createRequire } from 'node:module';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
Object.assign(process.env, { SESSION_SECRET: 'e2e-secret-long-enough-xxxxxxxxxxxxxxxx', IP_SALT: 'e2e-salt-long-enough' });
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });
let chromium = null;
try { ({ chromium } = createRequire(import.meta.url)('playwright')); } catch { /* CI installs it */ }
const admin = (await import('../api/admin/[action].js')).default;
const { signSession, COOKIE_NAME } = await import('../lib/session.js');
const { makeCode, agentOf } = await import('../lib/assistant-signins.js');
const { claim } = await import('../lib/claims.js');
const { scopeFor } = await import('../lib/access.js');
const root = new URL('../public', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const RESET = 'truncate mcp_signins, mcp_tokens, mcp_codes, mcp_clients, claims, claim_log, leads, jobs, todos, notifications, audit, people, grants restart identity cascade';
let server, base, browser, tomId;

/** Two sign ins on the owners' code, on one registration, as ChatGPT would leave them. */
async function signin(id, name) {
  await pool.query("insert into mcp_clients (id, name, redirect_uris) values ('cl_e2e', 'ChatGPT', '{}') on conflict (id) do nothing");
  await pool.query("insert into mcp_signins (id, client_id, shared, agent_name) values ($1, 'cl_e2e', true, $2)", [id, name]);
  await pool.query("insert into mcp_tokens (token_hash, kind, client_id, shared, signin_id, expires_at, last_used_at) values ($1, 'refresh', 'cl_e2e', true, $1, now() + interval '30 days', now())", [id]);
}
const asDot = async (id) => ({ ...(await scopeFor({ person: false, name: 'Owners' })), viaAssistant: true, ...(await agentOf(id)) });
const code = async (id) => (await makeCode(await asDot(id))).code;

before(async () => {
  await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  await pool.query(RESET);
  tomId = Number((await pool.query("insert into people (name, passcode_hash, surveyor_key) values ('Tom M', 'x', 'tom') returning id")).rows[0].id);
  await pool.query("insert into grants (person_id, business_slug, level) values ($1, 'dampscan', 'manage'), ($1, 'ati-london', 'manage')", [tomId]);
  await signin('con_one', 'Charvis'); await signin('con_two', 'Jarvis');
  if (!chromium) return;
  server = createServer(async (req, res) => {
    const u = new URL(req.url, 'http://x');
    req.query = Object.fromEntries(u.searchParams);
    if (u.pathname.startsWith('/api/admin/')) { req.query.action = u.pathname.split('/')[3]; return admin(req, res); }
    if (u.pathname.startsWith('/api/')) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end('{"ok":true}'); }
    try { const body = await readFile(join(root, decodeURIComponent(u.pathname))); res.writeHead(200, { 'content-type': TYPES[extname(u.pathname)] || 'application/octet-stream' }); res.end(body); }
    catch { res.writeHead(404); res.end(); }
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}`;
  browser = await chromium.launch();
});
after(async () => { if (browser) await browser.close(); if (server) server.close(); await pool.query(RESET); await pool.end(); });

async function settings(who, hash = '') {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: 'en-GB', timezoneId: 'Europe/London' });
  const n = Math.floor(Date.now() / 1000);
  const s = who === 'tom' ? { sub: tomId, name: 'Tom M', person: true } : { sub: 0, name: 'Owners', role: 'admin', person: false };
  await ctx.addCookies([{ name: COOKIE_NAME, value: signSession({ ...s, jti: 'a' + who, iat: n, exp: n + 3600 }), url: base }]);
  const p = await ctx.newPage(); p.errors = []; p.on('pageerror', (e) => p.errors.push(e.message));
  await p.goto(base + '/staff/settings.html' + hash);
  await p.waitForSelector('#as-list .as-row', { state: 'attached' });
  return p;
}
const row = (name) => `#as-list .as-row:has-text("${name}")`;
const owner = async (id) => (await pool.query('select approved_by from mcp_signins where id = $1', [id])).rows[0].approved_by;
const shot = (p, n) => (process.env.SHOT ? p.screenshot({ path: join(process.env.SHOT, n + '.png') }) : null);

test('each owner taps This is mine and types the code from the chat; each Dot then claims for its own person', { skip: !chromium && 'no browser' }, async () => {
  const quiet = await settings('scott');
  assert.equal(await quiet.isVisible(row('Charvis')), false, 'folded away while nothing waits');

  const c1 = await code('con_one');
  const s = await settings('scott');
  await s.waitForSelector(row('Charvis'));
  assert.match(await s.innerText(row('Charvis')), /Showing a code/);
  assert.match(await s.innerText(row('Jarvis')), /No owner yet/);
  await shot(s, 'assistants-waiting');
  await s.click(`${row('Charvis')} >> text=This is mine`);
  await s.fill(`${row('Charvis')} input[name=code]`, 'ZZZ ZZZ');
  await s.click(`${row('Charvis')} >> text=Confirm`);
  await s.waitForSelector(`${row('Charvis')} >> text=not this connection`);
  assert.equal(await owner('con_one'), null);
  await s.fill(`${row('Charvis')} input[name=code]`, c1);
  await shot(s, 'assistants-code');
  await s.click(`${row('Charvis')} >> text=Confirm`);
  await s.waitForSelector(`${row('Charvis')} >> text=Yours`);
  assert.equal(await s.innerText('#as-out'), 'Charvis is yours.');
  assert.equal(await owner('con_one'), 'Scott');

  /* Tom, on his own staff code: Scott's is Scott's, with nothing for Tom to press on it. */
  const c2 = await code('con_two');
  const t = await settings('tom', '#assistants');
  await t.waitForSelector(row('Jarvis'));
  assert.match(await t.innerText(row('Charvis')), /Scott\u2019s/);
  assert.equal(await t.locator(`${row('Charvis')} button`).count(), 0);
  await t.click(`${row('Jarvis')} >> text=This is mine`);
  await t.fill(`${row('Jarvis')} input[name=code]`, c2.toLowerCase());
  await t.press(`${row('Jarvis')} input[name=code]`, 'Enter');
  await t.waitForSelector(`${row('Jarvis')} >> text=Yours`);
  assert.equal(await owner('con_two'), 'Tom');
  await shot(t, 'assistants-done');

  const id = Number((await pool.query("insert into leads (site, stage, first_name, email, postcode, session_id) values ('dampscan', 'complete', 'Kim Lee', 'kim@example.com', 'BR6 0AA', gen_random_uuid()) returning id")).rows[0].id);
  assert.equal((await claim(await asDot('con_two'), { kind: 'lead', id }, { forPerson: true })).claim.by_name, 'Tom');
  assert.match((await claim(await asDot('con_one'), { kind: 'lead', id }, { forPerson: true })).error, /Tom has this/);
  for (const p of [quiet, s, t]) assert.deepEqual(p.errors, []);
});

test('Remove asks first, then stops that connection at once and leaves the other', { skip: !chromium && 'no browser' }, async () => {
  const s = await settings('scott', '#assistants');
  await s.waitForSelector(row('Charvis'));
  s.once('dialog', (d) => d.dismiss());
  await s.click(`${row('Charvis')} >> text=Remove`);
  assert.ok(await agentOf('con_one'), 'No keeps it');
  s.once('dialog', (d) => d.accept());
  await s.click(`${row('Charvis')} >> text=Remove`);
  await s.waitForSelector('#as-out:has-text("Charvis is removed.")');
  assert.equal(await s.locator(row('Charvis')).count(), 0);
  assert.equal(await s.locator(row('Jarvis')).count(), 1);
  assert.equal(await agentOf('con_one'), null);
  assert.ok((await pool.query("select revoked_at from mcp_tokens where signin_id = 'con_one'")).rows[0].revoked_at);
  assert.equal((await agentOf('con_two')).agentOwner, 'Tom');
  assert.deepEqual(s.errors, []);
});

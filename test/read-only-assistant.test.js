/**
 * The read-only assistant (lib/read-only-client.js, the owner, 1 Jan 2027: his Grok assistant checks everyone and
 * changes nothing): who may register, that it can change nothing by any way in, and that no private link reaches it.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import pg from 'pg';
import { hash, Algorithm } from '@node-rs/argon2';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
process.env.SESSION_SECRET = 'read-only-test-secret-long-enough-xxxxxxxx';
process.env.IP_SALT = 'read-only-test-salt-long-enough';
process.env.STAFF_ACCESS_CODE = '1290';

const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', {
  namedExports: {
    sql: () => { throw new Error('not used'); },
    query: async (t, p = []) => (await pool.query(t, p)).rows,
    queryOne: async (t, p = []) => { const { rows } = await pool.query(t, p); return rows[0] || null; },
    ping: async () => true
  }
});

const oauth = (await import('../lib/routes/admin/oauth.js')).default;
const mcp = (await import('../lib/routes/admin/mcp.js')).default;
const middleware = (await import('../middleware.js')).default;

const REDIRECT = 'http://localhost:8787/callback';
function makeReq({ method = 'POST', url, body, headers = {} }) {
  return { method, url, body, headers: { host: 'dampscan.co.uk', 'x-forwarded-for': '198.51.100.77', ...headers }, socket: {} };
}
function makeRes() {
  const res = { statusCode: 200, headers: {}, body: '', setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, getHeader(k) { return this.headers[k.toLowerCase()]; }, end(p) { if (p) this.body += p; } };
  res.json = () => (res.body ? JSON.parse(res.body) : null);
  return res;
}
async function call(handler, init) { const res = makeRes(); await handler(makeReq(init), res); return res; }
const step = (s) => `/api/admin/oauth?step=${s}`;

async function person(code, grants) {
  const h = await hash(code, { algorithm: Algorithm.Argon2id });
  const { rows } = await pool.query('insert into people (name, passcode_hash) values ($1, $2) returning id', [code, h]);
  for (const g of grants) await pool.query("insert into grants (person_id, business_slug, level) values ($1, $2, 'manage')", [rows[0].id, g]);
  return Number(rows[0].id);
}

/** The whole sign-in, returning the tokens. */
async function connect(code, { uris = [REDIRECT], name = 'Atlas' } = {}) {
  const reg = (await call(oauth, { url: step('register'), body: { client_name: name, redirect_uris: uris } })).json();
  const verifier = 'v'.repeat(64);
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  const params = { response_type: 'code', client_id: reg.client_id, redirect_uri: uris[0], state: 'xyz', code_challenge: challenge, code_challenge_method: 'S256' };
  const pageRes = await call(oauth, { method: 'GET', url: step('authorize') + '&' + new URLSearchParams(params) });
  assert.equal(pageRes.statusCode, 200);
  const signed = await call(oauth, { url: step('authorize'), body: { ...params, code } });
  if (signed.statusCode !== 302) return { status: signed.statusCode, body: signed.body };
  const back = new URL(signed.getHeader('location'));
  assert.equal(back.searchParams.get('state'), 'xyz');
  const tokens = (await call(oauth, { url: step('token'), body: `grant_type=authorization_code&code=${back.searchParams.get('code')}&redirect_uri=${encodeURIComponent(uris[0])}&client_id=${reg.client_id}&code_verifier=${verifier}` })).json();
  return { ...tokens, clientId: reg.client_id, code: back.searchParams.get('code'), verifier, page: pageRes.body };
}
let rpcId = 0;
const rpc = async (accessToken, method, params) => call(mcp, { url: '/api/admin/mcp', body: { jsonrpc: '2.0', id: ++rpcId, method, params }, headers: { authorization: `Bearer ${accessToken}` } });
const tool = async (accessToken, name, args = {}) => (await rpc(accessToken, 'tools/call', { name, arguments: args })).json().result;

before(async () => { await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); });
beforeEach(async () => { await pool.query('truncate leads, events, rate_hits, jobs, people, audit, job_payments, payouts, mcp_clients, mcp_codes, mcp_tokens restart identity cascade'); });
after(async () => { await pool.end(); });


const CHATGPT = 'https://chatgpt.com/connector_platform_oauth_redirect';
const { TOOLS } = await import('../lib/mcp/tools.js');
const { hideLinks } = await import('../lib/read-only-client.js');
const DAMP = "site, status, survey_price_pence, surveyor, tax_bp, lead_bp, lead_earner, partner_a, partner_b, customer_name, customer_postcode, portal_token";
const aJob = async () => Number((await pool.query(`insert into jobs (${DAMP}) values ('dampscan','booked',45000,'tom',2000,1000,'scott','scott','tom','Kim Test','ME19 6AA','tok_abcdefghijklmnopqrstuv') returning id`)).rows[0].id);

test('the read-only assistant registers from its one address, and nothing near it does', async () => {
  const ok = await call(oauth, { url: step('register'), body: { client_name: 'Grok Bot', redirect_uris: [REDIRECT] } });
  assert.equal(ok.statusCode, 201);
  assert.match(ok.json().client_id, /^mcp_/);
  for (const uri of ['http://localhost:8788/callback', 'http://localhost:8787/other', 'http://localhost:8787/callback?x=1', 'http://127.0.0.1:8788/callback', 'https://www.cursor.com/other', 'https://cursor.com.evil.example/agents/mcp/oauth/callback', 'cursor://other/oauth/callback', 'https://grok.com/other', 'http://localhost:8787.evil.example/callback', 'https://localhost:8787/callback', 'http://evil.example/callback'])
    assert.equal((await call(oauth, { url: step('register'), body: { redirect_uris: [uri] } })).statusCode, 400, uri);
  assert.equal((await call(oauth, { url: step('register'), body: { redirect_uris: [CHATGPT] } })).statusCode, 201, 'the others still can');
});

test('Grok Bot lists several addresses at once: let in, read only, and one we do not know never gets a code', async () => {
  const GROK = ['cursor://anysphere.cursor-mcp/oauth/callback', 'https://www.cursor.com/agents/mcp/oauth/callback', REDIRECT];
  const reg = await call(oauth, { url: step('register'), body: { client_name: 'Grok Bot', redirect_uris: [...GROK, 'https://evil.example/cb'] } });
  assert.equal(reg.statusCode, 201);
  assert.deepEqual(reg.json().redirect_uris, GROK);
  const ask = (uri) => call(oauth, { method: 'GET', url: step('authorize') + '&' + new URLSearchParams({ response_type: 'code', client_id: reg.json().client_id, redirect_uri: uri, code_challenge: 'x'.repeat(43), code_challenge_method: 'S256' }) });
  for (const uri of GROK) { const p = await ask(uri); assert.equal(p.statusCode, 200, uri); assert.match(p.body, /It can only read/); }
  assert.equal((await ask('https://evil.example/cb?code=hush')).statusCode, 400);
  await person('dot-code', ['dampscan']);
  for (const uri of GROK) {
    const a = await connect('dot-code', { name: 'Grok Bot', uris: [uri, ...GROK.filter((u) => u !== uri)] });
    assert.equal(a.scope, 'staff:read', uri);
  }
});

test('a refusal is kept with what was asked, never a code, a secret or an address in the clear', async () => {
  const { lastRefused } = await import('../lib/oauth-refused.js');
  await pool.query('truncate mcp_refused');
  await call(oauth, { url: step('register'), headers: { 'user-agent': 'Some-Bot/1.0' }, body: { client_name: 'Some Bot', redirect_uris: ['https://evil.example/cb?code=hush'], scope: 'staff', client_secret: 'hush', code: 'hush' } });
  const { rows } = await pool.query('select * from mcp_refused');
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].asked, { redirect_uris: ['https://evil.example/cb'], client_name: 'Some Bot', scope: 'staff', userAgent: 'Some-Bot/1.0' });
  assert.ok(!JSON.stringify(rows).includes('hush') && !JSON.stringify(rows).includes('198.51.100.77'));
  const last = await lastRefused();
  assert.deepEqual([last.name, last.why], ['Some Bot', 'no return address we know']);
  await call(oauth, { method: 'GET', url: step('authorize') + '&client_id=never&redirect_uri=' + encodeURIComponent(REDIRECT) });
  assert.equal((await lastRefused()).why, 'not registered here');
});

test('it still needs the staff code and PKCE, and the page says it can only read', async () => {
  assert.equal((await connect('wrong-code')).status, 401);
  const t = await connect('1290');
  assert.match(t.page, /It can only read: it cannot change anything/);
  assert.doesNotMatch(t.page, /make the changes/);
  assert.equal(t.scope, 'staff:read');
  const reg = (await call(oauth, { url: step('register'), body: { redirect_uris: [REDIRECT] } })).json();
  assert.equal((await call(oauth, { method: 'GET', url: `${step('authorize')}&${new URLSearchParams({ client_id: reg.client_id, redirect_uri: REDIRECT })}` })).statusCode, 400, 'no PKCE, no page');
});

test('every change is refused, by its own name and through do and look, and nothing is written', async () => {
  const id = await aJob(), t = await connect('1290');
  const listed = (await rpc(t.access_token, 'tools/list')).json().result.tools;
  assert.ok(listed.length > 90);
  assert.deepEqual(listed.filter((x) => x.annotations.readOnlyHint !== true).map((x) => x.name), ['audit_add'], 'the one thing it may write');
  const before = JSON.stringify((await pool.query('select * from jobs')).rows), todos = (await pool.query('select count(*) from todos')).rows[0].count;
  const names = new Set(listed.map((x) => x.name)), refused = TOOLS.filter((x) => !names.has(x.name));
  assert.ok(refused.length > 100);
  for (const x of refused) {
    for (const r of [await tool(t.access_token, x.name, { id }), await tool(t.access_token, 'do', { tool: x.name, arguments: { id } }), await tool(t.access_token, 'look', { tool: x.name, arguments: { id } })]) assert.equal(r.isError, true, x.name);
  }
  assert.match((await tool(t.access_token, 'mark_deposit_paid', { id })).content[0].text, /can only read/);
  assert.equal(JSON.stringify((await pool.query('select * from jobs')).rows), before);
  assert.equal((await pool.query('select count(*) from todos')).rows[0].count, todos, 'a refused change is not put on the to-do list');
  assert.equal((await pool.query('select count(*) from audit')).rows[0].count, '0');
});

test('no staff route changes anything for it, even one a read tool might call', async () => {
  const { callRoute } = await import('../lib/mcp/shared.js');
  let ran = false;
  assert.equal((await callRoute(async () => { ran = true; }, { readOnly: true }, { method: 'POST', url: '/x', body: {} })).status, 403);
  assert.equal(ran, false);
});

test('a renewal stays read only, and a mixed registration is read only whichever address is used', async () => {
  const id = await aJob(), t = await connect('1290');
  const again = (await call(oauth, { url: step('token'), body: { grant_type: 'refresh_token', refresh_token: t.refresh_token, client_id: t.clientId } })).json();
  assert.equal(again.scope, 'staff:read');
  assert.equal((await tool(again.access_token, 'mark_deposit_paid', { id })).isError, true);
  const mixed = await connect('1290', { uris: [CHATGPT, REDIRECT], name: 'ChatGPT' });
  assert.equal((await tool(mixed.access_token, 'mark_deposit_paid', { id })).isError, true);
  const dot = await connect('1290', { uris: [CHATGPT], name: 'Grok Bot' });
  assert.equal(dot.scope, 'staff');
  assert.equal((await tool(dot.access_token, 'mark_deposit_paid', { id })).isError, false, 'the name decides nothing');
});

test('it reads the card but is never shown a link that could pay, book or move', async () => {
  const id = await aJob(), t = await connect('1290');
  const r = await tool(t.access_token, 'customer_page', { id });
  assert.equal(r.isError, false, r.content[0].text);
  assert.equal(r.structuredContent.link, '[private link]');
  assert.doesNotMatch(JSON.stringify(r), /tok_abcdef/);
  assert.match(JSON.stringify(await tool(t.access_token, 'get_job', { id })), /Kim Test/);
  const words = 'Pay at https://dampscan.co.uk/m/abcdefghij0123456789. Or https://atidampsurvey.co.uk/b/abcdefghij0123456789#x, see https://dampscan.co.uk/pricing';
  assert.equal(hideLinks(words), 'Pay at [private link]. Or [private link], see https://dampscan.co.uk/pricing');
  assert.doesNotMatch(hideLinks(`https://wa.me/44?text=${encodeURIComponent(words)}`), /abcdefghij/);
  assert.deepEqual(hideLinks({ portal_token: 'x', n: 1, d: null }), { portal_token: undefined, n: 1, d: null });
});

test('catching up moves nobody\'s mark, and its instructions say it is a checker, not Dot', async () => {
  const t = await connect('1290');
  assert.equal((await tool(t.access_token, 'catch_up')).isError, false);
  assert.equal((await pool.query('select count(*) from catchups')).rows[0].count, '0');
  const hello = (await rpc(t.access_token, 'initialize', {})).json().result.instructions;
  assert.match(hello, /read only/);
  assert.doesNotMatch(hello, /You are Dot/);
  assert.match(hello, /audit_add/);
});

test('Settings shows it as read only, with nothing to approve and Remove ending it at once', async () => {
  const { connections, remove } = await import('../lib/assistant-signins.js');
  const t = await connect('1290'), owners = { isAdmin: true, personId: null, name: 'Owners', businesses: ['dampscan', 'ati-london'], levels: {} };
  const [c] = await connections(owners);
  assert.equal(c.readOnly, true);
  assert.equal(c.canApprove, false);
  assert.ok((await remove(owners, c.id)).ok);
  assert.equal((await rpc(t.access_token, 'tools/list')).statusCode, 401);
});

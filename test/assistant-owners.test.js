/**
 * Whose Dot is whose (lib/assistant-signins.js, the owner, 31 Dec 2026: "A name is never proof"). Both Dots connect
 * through the real sign in with the owners' shared code; each owner says "This is mine" on Settings with the code that
 * assistant is showing. Then each claims for its own person only, the other owner's phone is told, renaming changes
 * nothing, a renewal keeps the owner, Remove ends it at once and nothing an assistant can call says yes for anyone.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash, createECDH, randomBytes } from 'node:crypto';
import pg from 'pg';
import { hash, Algorithm } from '@node-rs/argon2';
import { generateVapidKeys } from '../lib/webpush.js';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
const KEYS = generateVapidKeys();
Object.assign(process.env, { SESSION_SECRET: 'owners-test-secret-long-enough-xxxxxxxx', IP_SALT: 'owners-test-salt-long-enough', STAFF_ACCESS_CODE: '1290',
  VAPID_PUBLIC_KEY: KEYS.publicKey, VAPID_PRIVATE_KEY: KEYS.privateKey, VAPID_SUBJECT: 'mailto:owner@example.com' });
delete process.env.NTFY_TOPIC;
const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 8 });
mock.module('../lib/db.js', { namedExports: { sql: () => { throw new Error('not used'); }, query: async (t, p = []) => (await pool.query(t, p)).rows, queryOne: async (t, p = []) => (await pool.query(t, p)).rows[0] || null, ping: async () => true } });

const oauth = (await import('../lib/routes/admin/oauth.js')).default;
const mcp = (await import('../lib/routes/admin/mcp.js')).default;
const admin = (await import('../api/admin/[action].js')).default;
const { signSession, COOKIE_NAME } = await import('../lib/session.js');
const { callRoute } = await import('../lib/mcp/shared.js');
const { scopeFor } = await import('../lib/access.js');
const { leaderboard } = await import('../lib/leaderboard.js');
const { deactivate, setPasscodeHash } = await import('../lib/people-admin.js');
const assistants = (await import('../lib/routes/admin/assistants.js')).default;

const SCHEMA = await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8');
const RESET = 'truncate mcp_signins, mcp_tokens, mcp_codes, mcp_clients, claims, claim_log, month_winners, leads, jobs, todos, people, grants, audit, notifications, push_subscriptions, rate_hits restart identity cascade';
const REDIRECT = 'https://chatgpt.com/connector_platform_oauth_redirect';
const sha = (v) => createHash('sha256').update(v).digest('hex');
let tomId, pushed = [];
const realFetch = globalThis.fetch;

before(async () => {
  await pool.query(SCHEMA);
  globalThis.fetch = async (url) => { pushed.push(String(url).split('/').pop()); return new Response(null, { status: 201 }); };
});
beforeEach(async () => {
  await pool.query(RESET);
  pushed = [];
  tomId = Number((await pool.query("insert into people (name, passcode_hash, surveyor_key) values ('Tom Mole', $1, 'tom') returning id", [await hash('tom-own-code', { algorithm: Algorithm.Argon2id })])).rows[0].id);
  await pool.query("insert into grants (person_id, business_slug, level) values ($1, 'dampscan', 'manage'), ($1, 'ati-london', 'manage')", [tomId]);
  for (const [who, id] of [['scott-phone', null], ['tom-phone', tomId]]) {
    const e = createECDH('prime256v1'); e.generateKeys();
    await pool.query('insert into push_subscriptions (person_id, endpoint, keys) values ($1, $2, $3)', [id, `https://push.example.com/${who}`, JSON.stringify({ p256dh: e.getPublicKey().toString('base64url'), auth: randomBytes(16).toString('base64url') })]);
  }
});
after(async () => { globalThis.fetch = realFetch; await pool.query(RESET); await pool.end(); });

function reqRes({ method = 'POST', url, body, headers = {} }) {
  const res = { statusCode: 200, headers: {}, body: '', setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, getHeader(k) { return this.headers[k.toLowerCase()]; }, end(p) { if (p) this.body += p; } };
  res.json = () => (res.body ? JSON.parse(res.body) : null);
  return [{ method, url, body, query: Object.fromEntries(new URL(url, 'http://x').searchParams), headers: { host: 'dampscan.co.uk', 'x-forwarded-for': '198.51.100.7', ...headers }, socket: {} }, res];
}
const run = async (handler, init) => { const [req, res] = reqRes(init); await handler(req, res); return res; };
const step = (s) => `/api/admin/oauth?step=${s}`;

/** One sign in, start to finish; the same registration again when a client id is given. */
async function connect(code = '1290', clientId = null) {
  const client = clientId || (await run(oauth, { url: step('register'), body: { client_name: 'ChatGPT', redirect_uris: [REDIRECT] } })).json().client_id;
  const verifier = 'v'.repeat(64), challenge = createHash('sha256').update(verifier).digest('base64url');
  const signed = await run(oauth, { url: step('authorize'), body: { response_type: 'code', client_id: client, redirect_uri: REDIRECT, code_challenge: challenge, code_challenge_method: 'S256', code } });
  assert.equal(signed.statusCode, 302, signed.body);
  const back = new URL(signed.getHeader('location')).searchParams.get('code');
  const t = (await run(oauth, { url: step('token'), body: { grant_type: 'authorization_code', code: back, redirect_uri: REDIRECT, client_id: client, code_verifier: verifier } })).json();
  return { ...t, client };
}
const renew = (c) => run(oauth, { url: step('token'), body: { grant_type: 'refresh_token', refresh_token: c.refresh_token, client_id: c.client } });
const rpc = (c, name, args = {}) => run(mcp, { url: '/api/admin/mcp', body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } }, headers: { authorization: `Bearer ${c.access_token}` } });
const tool = async (c, name, args) => { const r = await rpc(c, name, args); assert.equal(r.statusCode, 200, r.body); return r.json().result; };
const words = (r) => r.content.map((x) => x.text).join(' ');

const cookie = (who) => {
  const n = Math.floor(Date.now() / 1000), s = who === 'scott' ? { sub: 0, name: 'Owners', role: 'admin', person: false } : { sub: who === 'tom' ? tomId : who, name: 'x', person: true };
  return `${COOKIE_NAME}=${encodeURIComponent(signSession({ ...s, jti: 'j' + who, iat: n, exp: n + 3600 }))}`;
};
/** Settings, as the person signed in there. */
const settings = async (who, body, headers = {}) => run(admin, { method: body ? 'POST' : 'GET', url: '/api/admin/assistants?action=assistants', body, headers: { cookie: cookie(who), origin: 'https://dampscan.co.uk', ...headers } });
const codeFrom = async (c) => (await tool(c, 'connection_code')).structuredContent.code;
const idOf = async (c) => (await pool.query('select signin_id from mcp_tokens where token_hash = $1', [sha(c.access_token)])).rows[0].signin_id;
const mine = async (who, c, code) => settings(who, { op: 'mine', id: await idOf(c), code: code || await codeFrom(c) });
const lead = async (name) => Number((await pool.query(`insert into leads (site, stage, first_name, postcode, email, session_id) values ('dampscan', 'complete', $1, 'BR6 0AA', $2, gen_random_uuid()) returning id`, [name, `${name}@example.com`.toLowerCase()])).rows[0].id);
const forMe = (c, id, more = {}) => tool(c, 'claim', { ref: `lead:${id}`, for_person: true, ...more });
const holder = async (id) => (await pool.query('select by_name from claims where lead_id = $1', [id])).rows[0]?.by_name;

/** Both Dots on the shared code, named and approved by their own owner. */
async function bothDots(sameApp) {
  const charvis = await connect(), jarvis = await connect('1290', sameApp ? charvis.client : null);
  await tool(charvis, 'name_me', { name: 'Charvis' }); await tool(jarvis, 'name_me', { name: 'Jarvis' });
  assert.equal((await mine('scott', charvis)).statusCode, 200);
  assert.equal((await mine('tom', jarvis)).statusCode, 200);
  return { charvis, jarvis };
}

for (const sameApp of [false, true]) {
  test(`two Dots on the shared code${sameApp ? ', on one registration' : ''}: each claims for its own person and the other's phone alone is told`, async () => {
    const { charvis, jarvis } = await bothDots(sameApp);
    assert.equal(charvis.client === jarvis.client, sameApp);
    assert.notEqual(await idOf(charvis), await idOf(jarvis));
    const a = (await tool(charvis, 'my_setup')).structuredContent.you, b = (await tool(jarvis, 'my_setup')).structuredContent.you;
    assert.deepEqual([a.worksFor, a.notApproved, b.worksFor, b.notApproved], ['Scott', undefined, 'Tom', undefined]);

    const kim = await lead('Kim'), joe = await lead('Joe');
    pushed = [];
    assert.ok(!(await forMe(jarvis, kim)).isError);
    assert.equal(await holder(kim), 'Tom');
    assert.deepEqual(pushed, ['scott-phone'], 'Tom\'s, through Jarvis: only Scott hears');
    pushed = [];
    assert.ok(!(await forMe(charvis, joe)).isError);
    assert.equal(await holder(joe), 'Scott');
    assert.deepEqual(pushed, ['tom-phone'], 'Scott\'s, through Charvis: only Tom hears');

    /* Each is held off the other's, may act on its own person's, and cannot give the other's back. */
    const no = await tool(charvis, 'move_on_board', { ref: `lead:${kim}`, to: 'waiting' });
    assert.equal(no.isError, true); assert.match(words(no), /Tom has this customer/);
    assert.ok(!(await tool(jarvis, 'move_on_board', { ref: `lead:${kim}`, to: 'waiting' })).isError);
    assert.equal((await tool(charvis, 'let_go', { ref: `lead:${kim}`, for_person: true })).isError, true);
    pushed = [];
    assert.ok(!(await tool(jarvis, 'let_go', { ref: `lead:${kim}`, for_person: true })).isError);
    assert.deepEqual(pushed, ['scott-phone']);

    /* The history names the Dot and whose it is. */
    const rows = (await pool.query("select actor_name, actor_owner from audit where action = 'claim' order by id")).rows;
    assert.deepEqual(rows, [{ actor_name: 'Jarvis', actor_owner: 'Tom' }, { actor_name: 'Charvis', actor_owner: 'Scott' }]);
  });
}

test('both Dots claiming for their own person at the same moment, twenty times: one winner each time', async () => {
  const { charvis, jarvis } = await bothDots(true);
  for (let i = 0; i < 20; i++) {
    const id = await lead(`Ann${i}`);
    const got = await Promise.all([forMe(charvis, id), forMe(jarvis, id)]);
    const [s, t] = got.map((r) => !r.isError);
    assert.notEqual(s, t, 'one and only one');
    assert.equal(await holder(id), s ? 'Scott' : 'Tom');
    assert.match(words(got[s ? 1 : 0]), new RegExp(`${s ? 'Scott' : 'Tom'} has this`));
  }
});

test('a customer Tom took through Jarvis and then booked is Tom\'s point on the leaderboard', async () => {
  const { jarvis } = await bothDots(true);
  const id = await lead('Kim');
  await forMe(jarvis, id);
  await pool.query(`insert into jobs (site, status, customer_name, customer_postcode, lead_id, date_set, job_date, booked_at, survey_type, survey_price_pence, surveyor, surveyor_fee_pence, tax_bp, lead_bp, lead_earner, partner_a, partner_b)
    values ('dampscan', 'booked', 'Kim', 'BR6 0AA', $1, true, current_date + 5, now() + interval '1 second', 'full-house', 29500, 'ben', 13000, 2000, 0, '', 'scott', 'tom')`, [id]);
  const board = await leaderboard();
  const text = JSON.stringify(board);
  assert.match(text, /"person":"Tom","booked":1/); assert.match(text, /"person":"Scott","booked":0/);
});

test('a name proves nothing: a rename never moves the owner, and nobody can be called by a person\'s name', async () => {
  const { jarvis } = await bothDots(false);
  const stranger = await connect();
  await tool(stranger, 'name_me', { name: 'Charvis' });
  const kim = await lead('Kim');
  const no = await forMe(stranger, kim);
  assert.equal(no.isError, true);
  assert.match(words(no), /no owner yet.*connection_code.*Settings, ChatGPT and Claude.*This is mine/);
  assert.equal(await holder(kim), undefined, 'nothing claimed');
  assert.equal((await pool.query('select count(*)::int as n from todos')).rows[0].n, 0, 'not a failure to chase');
  assert.match((await tool(stranger, 'my_setup')).structuredContent.you.notApproved, /connection_code/);

  await tool(jarvis, 'name_me', { name: 'Charvis' });
  await forMe(jarvis, kim);
  assert.equal(await holder(kim), 'Tom', 'still Tom\'s, whatever it is called');
  for (const name of ['Tom', 'scott', 'Tom Mole']) assert.equal((await tool(stranger, 'name_me', { name })).isError, true, name);
});

test('neither owner can say yes for the other, and a yes needs that connection\'s own code', async () => {
  const one = await connect(), two = await connect('1290', one.client);
  const id = await idOf(one), code = await codeFrom(one), other = await codeFrom(two);
  /* Whose it becomes is whoever is signed in, whatever the request says. */
  const r = await settings('tom', { op: 'mine', id, code, owner: 'Scott', side: 'owners', personId: null });
  assert.equal(r.statusCode, 200);
  const row = r.json().connections.find((c) => c.id === id);
  assert.deepEqual([row.owner, row.mine, row.canApprove], ['Tom', true, false]);
  /* Now it is Tom's, Scott cannot take it, and the code is spent. */
  assert.match((await settings('scott', { op: 'mine', id, code })).json().error, /That one is Tom's/);
  /* A code for one connection never opens another, the right one still does, once. */
  const wrong = await settings('scott', { op: 'mine', id: await idOf(two), code });
  assert.equal(wrong.statusCode, 400); assert.match(wrong.json().error, /not this connection's code/);
  assert.equal((await settings('scott', { op: 'mine', id: await idOf(two), code: other.toLowerCase().replace(' ', '-') })).statusCode, 200, 'typed small, spaced as they like');
  /* Both at once on one code: one owner. */
  const three = await connect(), c3 = await codeFrom(three);
  const both = await Promise.all(['scott', 'tom'].map((w) => mine(w, three, c3)));
  assert.deepEqual(both.map((x) => x.statusCode).sort(), [200, 400]);
  assert.equal((await pool.query("select count(*)::int as n from audit where action = 'assistant_approve'")).rows[0].n, 3);
});

test('a code that has run out, been used, been replaced or been guessed at is refused', async () => {
  const c = await connect(), id = await idOf(c);
  const old = await codeFrom(c), code = await codeFrom(c);
  assert.equal((await mine('scott', c, old)).statusCode, 400, 'a new code ends the last');
  await pool.query("update mcp_signins set code_until = now() - interval '1 second' where id = $1", [id]);
  assert.match((await mine('scott', c, code)).json().error, /run out or been used.*new one/);
  assert.equal((await settings('scott')).json().connections[0].waiting, false);

  const fresh = await codeFrom(c);
  for (let i = 1; i <= 5; i++) assert.match((await mine('scott', c, 'AAAAAA')).json().error, i < 5 ? /not this connection/ : /Too many tries/);
  assert.equal((await mine('scott', c, fresh)).statusCode, 400, 'the right one is no good after five wrong');
  assert.equal((await pool.query('select owner_side from mcp_signins where id = $1', [id])).rows[0].owner_side, null);

  const good = await codeFrom(c);
  assert.equal((await mine('scott', c, good)).statusCode, 200);
  await pool.query("update mcp_signins set owner_side = null where id = $1", [id]);
  assert.match((await mine('tom', c, good)).json().error, /run out or been used/, 'used once');
  assert.ok(!JSON.stringify((await pool.query('select * from mcp_signins')).rows).includes(good.replace(' ', '')), 'never kept readable');
  assert.ok(!JSON.stringify((await pool.query('select * from audit')).rows).includes(good));
});

test('a renewal keeps the name and the owner; connecting again starts from nothing', async () => {
  let { jarvis } = await bothDots(true);
  const id = await idOf(jarvis);
  for (let i = 0; i < 3; i++) {
    const next = await renew(jarvis);
    assert.equal(next.statusCode, 200);
    jarvis = { ...next.json(), client: jarvis.client };
  }
  assert.equal(await idOf(jarvis), id);
  assert.equal((await tool(jarvis, 'my_setup')).structuredContent.you.worksFor, 'Tom');
  const again = await connect('1290', jarvis.client);
  const you = (await tool(again, 'my_setup')).structuredContent.you;
  assert.equal(you.worksFor, undefined); assert.match(you.nameYourself, /name_me/);
  assert.equal((await forMe(again, await lead('Kim'))).isError, true);
});

test('Remove stops it at once, a renewal included, and leaves the other on the same registration alone', async () => {
  const { charvis, jarvis } = await bothDots(true);
  assert.equal((await settings('tom', { op: 'remove', id: await idOf(charvis) })).statusCode, 403, 'Scott\'s is not Tom\'s to remove');
  const [gone, late] = await Promise.all([settings('scott', { op: 'remove', id: await idOf(charvis) }), renew(charvis)]);
  assert.equal(gone.statusCode, 200);
  assert.equal((await rpc(charvis, 'my_setup')).statusCode, 401);
  if (late.statusCode === 200) assert.equal((await rpc(late.json(), 'my_setup')).statusCode, 401, 'a renewal that slipped in is dead too');
  assert.equal((await renew(charvis)).statusCode, 400);
  assert.equal((await tool(jarvis, 'my_setup')).structuredContent.you.worksFor, 'Tom');
  assert.deepEqual((await settings('scott')).json().connections.map((c) => c.name), ['Jarvis']);
  assert.equal((await settings('scott', { op: 'remove', id: 'con_nothing' })).statusCode, 400);
  assert.deepEqual((await pool.query("select action, actor_name, actor_owner from audit where action like 'assistant_%' order by id")).rows.map((r) => [r.action, r.actor_name, r.actor_owner]),
    [['assistant_approve', 'Owners', null], ['assistant_approve', 'Tom Mole', null], ['assistant_remove', 'Owners', null]]);
});

test('never through an assistant, by any name or door, nor from another site, nor by anyone but an owner', async () => {
  const { charvis } = await bothDots(false);
  const c = await connect(), id = await idOf(c), code = await codeFrom(c);
  /* No tool says yes or removes, on its own or through look and do. */
  for (const name of ['assistants', 'assistant_approve', 'approve_connection', 'remove_connection']) {
    for (const [door, args] of [[name, { id, code }], ['do', { tool: name, arguments: { op: 'mine', id, code } }], ['look', { tool: name, arguments: { id, code } }]]) {
      const r = (await rpc(charvis, door, args)).json();
      assert.ok(r.error || r.result.isError, `${door} ${name}`);
    }
  }
  /* The route itself refuses an assistant's scope, and a token in place of a sign in. */
  const scope = { ...(await scopeFor({ person: false, name: 'Owners' })), viaAssistant: true, agentKey: 'x', agentSide: 'owners', agentOwner: 'Scott' };
  for (const body of [{ op: 'mine', id, code }, { op: 'remove', id }]) assert.equal((await callRoute(assistants, scope, { method: 'POST', url: '/api/admin/assistants', body })).status, 403);
  assert.equal((await callRoute(assistants, scope, { method: 'GET', url: '/api/admin/assistants' })).status, 403);
  assert.equal((await run(admin, { url: '/api/admin/assistants?action=assistants', body: { op: 'mine', id, code }, headers: { authorization: `Bearer ${charvis.access_token}`, origin: 'https://dampscan.co.uk' } })).statusCode, 401);
  assert.notEqual((await settings('scott', { op: 'mine', id, code }, { origin: 'https://elsewhere.example' })).statusCode, 200);
  /* A surveyor, and a manager of one brand alone. */
  for (const [name, grants] of [['Ben Ash', [['dampscan', 'work']]], ['Ida Elm', [['dampscan', 'manage']]]]) {
    const p = Number((await pool.query("insert into people (name, passcode_hash) values ($1, 'x') returning id", [name])).rows[0].id);
    for (const g of grants) await pool.query('insert into grants (person_id, business_slug, level) values ($1, $2, $3)', [p, ...g]);
    assert.equal((await settings(p)).statusCode, 403, name); assert.equal((await settings(p, { op: 'mine', id, code })).statusCode, 403, name);
  }
  assert.equal((await pool.query('select owner_side from mcp_signins where id = $1', [id])).rows[0].owner_side, null, 'nobody\'s still');
  assert.equal((await settings('scott', { op: 'nonsense' })).statusCode, 400);
  const list = JSON.stringify((await settings('scott')).json());
  assert.ok(!list.includes('hash') && !list.includes(code) && !/@/.test(list));
});

test('an assistant on somebody\'s own staff code is theirs as before, with nothing to approve', async () => {
  const his = await connect('tom-own-code');
  await tool(his, 'name_me', { name: 'Jarvis' });
  assert.match(words(await tool(his, 'connection_code')), /Tom's own code.*Nothing to approve/);
  const you = (await tool(his, 'my_setup')).structuredContent.you;
  assert.equal(you.worksFor, 'Tom'); assert.equal(you.notApproved, undefined);
  const kim = await lead('Kim');
  pushed = [];
  assert.ok(!(await forMe(his, kim)).isError);
  assert.equal(await holder(kim), 'Tom'); assert.deepEqual(pushed, ['scott-phone']);
  const [c] = (await settings('tom')).json().connections;
  assert.deepEqual([c.owner, c.mine, c.shared, c.canApprove, c.canRemove], ['Tom', true, false, false, true]);
  assert.deepEqual((await pool.query("select actor_name, actor_owner from audit where action = 'claim'")).rows, [{ actor_name: 'Jarvis', actor_owner: 'Tom' }]);
});

test('a login turned off, or a passcode reset, takes that person\'s yes off the shared connection too', async () => {
  const { jarvis, charvis } = await bothDots(true), his = await connect('tom-own-code');
  const kim = await lead('Kim');
  await pool.query('update people set active = false where id = $1', [tomId]);
  assert.match(words(await forMe(jarvis, kim)), /no owner yet/, 'off is off, before anything else runs');
  await pool.query('update people set active = true where id = $1', [tomId]);
  assert.equal((await tool(jarvis, 'my_setup')).structuredContent.you.worksFor, 'Tom');
  for (const end of [() => setPasscodeHash(tomId, 'x'), () => deactivate(tomId)]) {
    await end();
    await pool.query('update people set active = true, sessions_from = null where id = $1', [tomId]);
    assert.equal((await rpc(his, 'my_setup')).statusCode, 401);
    assert.match(words(await forMe(jarvis, kim)), /no owner yet/);
    assert.equal((await mine('tom', jarvis)).statusCode, 200, 'and Tom can say so again');
  }
  assert.ok(!(await forMe(charvis, kim)).isError, 'Scott\'s is untouched');
});

test('connections from before this carry on with their name and nobody\'s yes, however often the schema runs', async () => {
  const old = async (client, tag, { name = null, person = null } = {}) => {
    await pool.query("insert into mcp_clients (id, name, redirect_uris, agent_name) values ($1, 'ChatGPT', $2, $3) on conflict (id) do nothing", [client, [REDIRECT], name]);
    await pool.query(`insert into mcp_tokens (token_hash, kind, client_id, person_id, shared, expires_at) values ($1, 'access', $3, $4, $5, now() + interval '1 hour'), ($2, 'refresh', $3, $4, $5, now() + interval '30 days')`,
      [sha(`at_${tag}`), sha(`rt_${tag}`), client, person, person == null]);
    return { access_token: `at_${tag}`, refresh_token: `rt_${tag}`, client };
  };
  const solo = await old('cl_solo', 'solo', { name: 'Charvis' }), a = await old('cl_two', 'a', { name: 'Jarvis' }), b = await old('cl_two', 'b'), his = await old('cl_his', 'his', { name: 'Jarvis', person: tomId });
  await pool.query(SCHEMA); await pool.query(SCHEMA);
  assert.equal((await pool.query('select count(*)::int as n from mcp_signins')).rows[0].n, 4);
  assert.equal(await idOf(solo), 'cl_solo', 'the only one on its registration keeps its key, so what it has read and claimed is still its own');
  const you = async (c) => (await tool(c, 'my_setup')).structuredContent.you;
  assert.equal((await pool.query("select agent_name from mcp_signins where id = 'cl_solo'")).rows[0].agent_name, 'Charvis');
  assert.match((await you(solo)).notApproved, /connection_code/); assert.equal((await you(solo)).worksFor, undefined, 'called Charvis, and still nobody\'s');
  for (const c of [a, b]) assert.match((await you(c)).nameYourself, /name_me/, 'two on one: neither gets the name');
  assert.notEqual(await idOf(a), await idOf(b));
  assert.equal((await you(his)).worksFor, 'Tom');

  /* One the last version gave out while this went live: adopted as it is first used, either way round. */
  const late = await old('cl_late', 'late', { name: 'Dot' }), late2 = await old('cl_late2', 'late2');
  assert.match((await you(late)).notApproved, /connection_code/);
  const next = await renew(late2);
  assert.equal(next.statusCode, 200);
  assert.equal(await idOf(next.json()), 'cl_late2');
  /* A schema run with both approved changes nothing. */
  assert.equal((await mine('scott', solo)).statusCode, 200);
  await pool.query(SCHEMA);
  assert.equal((await you(solo)).worksFor, 'Scott');
});

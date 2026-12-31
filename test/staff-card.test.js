/**
 * The staff card and Recruits for every business (the owner, 21 Dec 2026: "strict rules that they can only
 * see what they need to see", "this will be the blueprint to everything going forward"). Each edge case the
 * owner listed, against the real routes and database: identity by key, patches as a list, turning a login
 * off and on, what a change leaves booked, the home postcode, who may edit, applicants, passcodes.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { hash, Algorithm } from '@node-rs/argon2';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
process.env.SESSION_SECRET = 'staff-card-test-secret-long-enough-xx';
process.env.IP_SALT = 'staff-card-test-salt';
process.env.STAFF_ACCESS_CODE = '4417';
delete process.env.STRIPE_SECRET_KEY;

const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', {
  namedExports: {
    sql: () => { throw new Error('not used'); },
    query: async (t, p = []) => (await pool.query(t, p)).rows,
    queryOne: async (t, p = []) => { const { rows } = await pool.query(t, p); return rows[0] || null; },
    ping: async () => true
  }
});

const login = (await import('../lib/routes/auth/login.js')).default;
const dispatch = (await import('../api/admin/[action].js')).default;
const S = await import('../lib/staff.js');
const { mayGo, covers } = await import('../lib/patches.js');

const req = ({ method = 'GET', url, body, headers = {} }) => ({ method, url, body, headers: { host: 'dampscan.co.uk', 'x-forwarded-for': '203.0.113.9', 'user-agent': 't', ...headers }, socket: { remoteAddress: '203.0.113.9' } });
function res() {
  const r = { statusCode: 200, headers: {}, body: undefined, setHeader(k, v) { this.headers[k.toLowerCase()] = v; }, getHeader(k) { return this.headers[k.toLowerCase()]; }, write(c) { this.body = (this.body || '') + c; }, end(p) { if (p) this.body = (this.body || '') + p; } };
  r.json = () => (r.body ? JSON.parse(r.body) : null);
  return r;
}
async function call(h, init) { const q = req(init); const s = res(); await h(q, s); return s; }
const signIn = async (code) => {
  const r = await call(login, { method: 'POST', url: '/api/auth/login', body: { code } });
  if (r.statusCode !== 200) return null;
  const raw = r.getHeader('set-cookie');
  return { cookie: (Array.isArray(raw) ? raw.join('; ') : String(raw)).split(';')[0] };
};
async function person(name, code, grants, { isAdmin = false, level = 'work' } = {}) {
  const h = await hash(code, { algorithm: Algorithm.Argon2id });
  const { rows } = await pool.query('insert into people (name, passcode_hash, is_admin) values ($1,$2,$3) returning id, surveyor_key', [name, h, isAdmin]);
  for (const g of grants) await pool.query('insert into grants (person_id, business_slug, level) values ($1,$2,$3)', [rows[0].id, g, level]);
  return { id: Number(rows[0].id), key: rows[0].surveyor_key, ...(await signIn(code)) };
}
const api = (who, method, url, body) => call(dispatch, { method, url, body, headers: { cookie: who.cookie } });
const team = (who, body) => api(who, 'POST', '/api/admin/team', body);
const card = async (who, id) => (await api(who, 'GET', `/api/admin/team?id=${id}`)).json();
let owners, D;

before(async () => { await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8')); });
beforeEach(async () => {
  await pool.query('truncate leads, events, rate_hits, jobs, people, audit, todos, recruits, payout_accounts, payout_transfers, surveyor_hours, surveyor_usual, surveyor_day_set restart identity cascade');
  await pool.query(`insert into postcode_geo (postcode, lat, lon) values ('BH88AA', 50.73, -1.84), ('ME194AA', 51.29, 0.41), ('SE181AA', 51.47, 0.07)
    on conflict (postcode) do update set lat = excluded.lat, lon = excluded.lon`);
  await pool.query("delete from postcode_geo where postcode = 'ZZ99ZZZ'");
  D = (await pool.query(`select (now() at time zone 'Europe/London')::date + 5 as ahead`)).rows[0].ahead.toISOString().slice(0, 10);
  owners = await signIn('4417');
  S.forgetStaff();
});
after(async () => { S.forgetStaff(); /* Nobody turned off here is left for the next file, which would find no surveyor free. */ await pool.query('truncate people restart identity cascade'); await pool.end(); });

const hired = async (name, phone, email) => Number((await pool.query(`insert into recruits (name, phone, email, district, stage) values ($1, $2, $3, 'BH8', 'hired') returning id`, [name, phone, email])).rows[0].id);

test('one key per person: a second Tom needs his own before he can sign in, and a rename keeps it', async () => {
  const tom = await person('Tom', 'tom-0001', ['ati-london', 'dampscan', 'bh'], { level: 'manage' });
  assert.equal(tom.key, 'tom');
  const r = await hired('Tom Baker', '07700900111', 'tb@example.com');
  const refused = await team(owners, { op: 'login', recruitId: r });
  assert.equal(refused.statusCode, 400);
  assert.match(refused.json().error, /already "tom"/);
  const made = (await team(owners, { op: 'login', recruitId: r, key: 'tomb' })).json();
  assert.equal(made.ok, true);
  assert.match(made.passcode, /^\d{6}$/);
  assert.equal(made.card.key, 'tomb');
  assert.ok(await signIn(made.passcode), 'he signs in with it');
  await team(owners, { op: 'name', id: made.personId, name: 'Thomas Baker' });
  const after = await card(owners, made.personId);
  assert.equal(after.card.name, 'Thomas Baker');
  assert.equal(after.card.key, 'tomb', 'the key never moves with the name');
  assert.equal((await pool.query('select surveyor_key from people where id = $1', [tom.id])).rows[0].surveyor_key, 'tom');
});

test('patches are a list, read by the booking rules; none means never for a company with its own books', async () => {
  const dave = await person('Dave', 'dave-0001', ['bh']);
  await S.loadStaff({ fresh: true });
  assert.equal(mayGo('dave', 'BH8 8AA', ['bh']), false, 'no patch yet: never offered for BH');
  assert.equal(mayGo('dave', 'SE18 1AA', ['dampscan', 'ati-london']), true, 'ATi and DampScan: anyone, patch first');
  assert.equal((await team(owners, { op: 'patches', id: dave.id, patches: ['bournemouth', 'kent'] })).statusCode, 200);
  await S.loadStaff();
  assert.deepEqual(S.patchesOf('dave'), ['bournemouth', 'kent']);
  assert.ok(mayGo('dave', 'BH8 8AA', ['bh']) && covers('dave', 'ME19 4AA'), 'both patches count');
  assert.equal((await team(owners, { op: 'patches', id: dave.id, patches: ['nowhere'] })).statusCode, 400);
  await team(owners, { op: 'patches', id: dave.id, patches: [] });
  await S.loadStaff();
  assert.equal(mayGo('dave', 'BH8 8AA', ['bh']), false, 'taking the patch off stops it');
});

test('a patch or home changed under booked work moves nothing and says how many', async () => {
  const ben = await person('Ben', 'ben-00001', ['dampscan']);
  await pool.query(`insert into jobs (site, status, surveyor, job_date, job_time, date_set, customer_name, customer_postcode, tax_bp, lead_bp, lead_earner, partner_a, partner_b)
    values ('dampscan', 'booked', 'ben', $1, '10:00', true, 'Kim Lee', 'ME19 4AA', 0, 0, '', '', '')`, [D]);
  const out = (await team(owners, { op: 'patches', id: ben.id, patches: ['london'] })).json();
  assert.match(out.said, /1 survey already booked stay as they are/);
  assert.equal((await pool.query("select surveyor from jobs")).rows[0].surveyor, 'ben', 'nothing moved');
  const home = (await team(owners, { op: 'home', id: ben.id, postcode: 'me19 4aa' })).json();
  assert.match(home.said, /ME19.*1 survey already booked keep their times/);
});

test('a home postcode: refused plainly when not real, the old one kept; only the district and place shown', async () => {
  const ron = await person('Ronnie', 'ron-00001', ['dampscan']);
  assert.equal((await team(owners, { op: 'home', id: ron.id, postcode: 'ME19 4AA' })).statusCode, 200);
  const bad = await team(owners, { op: 'home', id: ron.id, postcode: 'not a postcode' });
  assert.equal(bad.statusCode, 400);
  assert.match(bad.json().error, /full home postcode/);
  const unknown = await team(owners, { op: 'home', id: ron.id, postcode: 'ZZ9 9ZZ' });
  assert.match(unknown.json().error, /could not find ZZ9 9ZZ/);
  const c = (await card(owners, ron.id)).card;
  assert.equal(c.home.district, 'ME19', 'the old one kept');
  assert.equal(c.home.postcode, 'ME19 4AA', 'the full postcode for whoever may change it');
  const list = JSON.stringify((await api(owners, 'GET', '/api/admin/team')).json());
  assert.ok(!list.includes('4AA'), 'never in the team list');
  const mine = JSON.stringify((await api(ron, 'GET', '/api/admin/account')).json());
  assert.ok(mine.includes('ME19') && !mine.includes('4AA'), 'their own account shows the area, not the postcode');
});

test('who may edit: owners everything; a manager their own businesses only, never their own access; a surveyor nothing', async () => {
  const tom = await person('Tom', 'tom-0002', ['ati-london', 'dampscan'], { level: 'manage' });
  const ben = await person('Ben', 'ben-00002', ['dampscan']);
  const vera = await person('Vera', 'vera-0001', ['roofing']);
  const bhOnly = await person('Dave', 'dave-0002', ['bh']);
  const seen = (await api(tom, 'GET', '/api/admin/team')).json().team.map((p) => p.name);
  assert.deepEqual(seen.sort(), ['Ben', 'Tom'], 'only people in businesses he manages');
  assert.equal((await api(tom, 'GET', `/api/admin/team?id=${vera.id}`)).statusCode, 404);
  assert.equal((await team(tom, { op: 'patches', id: bhOnly.id, patches: ['kent'] })).statusCode, 404);
  assert.equal((await team(tom, { op: 'patches', id: ben.id, patches: ['kent'] })).statusCode, 200);
  assert.equal((await team(tom, { op: 'access', id: ben.id, grants: { roofing: 'work' } })).statusCode, 403, 'never a business he does not manage');
  assert.equal((await team(tom, { op: 'access', id: tom.id, grants: { dampscan: 'work' } })).statusCode, 403, 'never his own access');
  assert.equal((await team(tom, { op: 'reset', id: tom.id })).statusCode, 403);
  assert.equal((await team(tom, { op: 'patches', id: tom.id, patches: ['london'] })).statusCode, 200, 'his own patch he may set');
  assert.equal((await team(tom, { op: 'access', id: ben.id, grants: { 'ati-london': 'work' } })).statusCode, 200);
  assert.equal((await api(ben, 'GET', '/api/admin/team')).statusCode, 403, 'a surveyor never reads the team');
  assert.equal((await api(ben, 'GET', `/api/admin/team?id=${ben.id}`)).statusCode, 403, 'not even their own card');
  assert.equal((await team(ben, { op: 'patches', id: ben.id, patches: ['london'] })).statusCode, 403, 'nor changes their own patch');
  assert.equal((await api(ben, 'GET', '/api/admin/recruits')).statusCode, 403);
  assert.equal((await team(owners, { op: 'access', id: vera.id, grants: { roofing: null } })).statusCode, 400, 'never left holding nothing');
});

test('applicants: already on the team links to the card, hired with no login asks for one, closed never in Team', async () => {
  const ben = await person('Ben', 'ben-00003', ['dampscan']);
  await pool.query("update people set phone = '07700900222' where id = $1", [ben.id]);
  await pool.query(`insert into recruits (name, phone, email, district, stage) values ('Ben Again', '07700900222', 'b@x.com', 'ME19', 'new'),
    ('Hal Hired', '07700900333', 'h@x.com', 'BH8', 'hired'), ('Cal Closed', '07700900444', 'c@x.com', 'BH8', 'closed')`);
  const list = (await api(owners, 'GET', '/api/admin/recruits')).json().recruits;
  assert.equal(list.find((r) => r.name === 'Ben Again').personId, ben.id);
  assert.equal(list.find((r) => r.name === 'Hal Hired').next, 'Give them a login');
  const again = await team(owners, { op: 'login', recruitId: list.find((r) => r.name === 'Ben Again').id });
  assert.equal(again.statusCode, 400, 'a second login for someone on the team is refused');
  const names = (await api(owners, 'GET', '/api/admin/team')).json().team.map((p) => p.name);
  assert.ok(!names.includes('Cal Closed') && !names.includes('Hal Hired'));
});

test('a passcode reset shows once, is never kept or logged, and ends their sign ins', async () => {
  const ben = await person('Ben', 'ben-00004', ['dampscan']);
  assert.equal((await api(ben, 'GET', '/api/admin/account')).statusCode, 200);
  await new Promise((r) => setTimeout(r, 1100));
  const out = (await team(owners, { op: 'reset', id: ben.id })).json();
  assert.match(out.passcode, /^\d{6}$/);
  assert.ok(!JSON.stringify(out.card).includes(out.passcode), 'not in the card that comes back');
  const kept = JSON.stringify([(await pool.query('select * from people')).rows, (await pool.query('select * from audit')).rows]);
  assert.ok(!kept.includes(out.passcode), 'never stored or logged readable');
  assert.ok(out.card.history.some((h) => /Passcode reset by/.test(h.note)));
  assert.equal((await api(ben, 'GET', '/api/admin/account')).statusCode, 403, 'the old sign in ended');
  assert.ok(await signIn(out.passcode));
});

test('turning a login off: refused with what is booked, then off with nothing lost, then back on', async () => {
  const ben = await person('Ben', 'ben-00005', ['dampscan', 'bh']);
  await pool.query(`insert into jobs (site, status, surveyor, job_date, job_time, date_set, customer_name, customer_postcode, tax_bp, lead_bp, lead_earner, partner_a, partner_b)
    values ('dampscan', 'booked', 'ben', $1, '10:00', true, 'Kim Lee', 'ME19 4AA', 0, 0, '', '', '')`, [D]);
  await pool.query(`insert into surveyor_hours (surveyor, on_date, start_time, end_time) values ('ben', $1::date + 1, '09:00', '17:00')`, [D]);
  const refused = (await team(owners, { op: 'off', id: ben.id })).json();
  assert.equal(refused.needsForce, true);
  assert.deepEqual(refused.ahead.map((a) => a.who), ['Kim, ME19'], 'first name and district only');
  assert.equal((await team(owners, { op: 'off', id: ben.id, force: true })).statusCode, 200);
  assert.ok([401, 403].includes((await api(ben, 'GET', '/api/admin/account')).statusCode), 'their sessions stop');
  await S.loadStaff({ fresh: true });
  assert.equal(mayGo('ben', 'ME19 4AA', ['dampscan']), false, 'their hours give no free times');
  assert.ok(!S.surveyorKeys().includes('ben'));
  assert.equal((await pool.query('select count(*)::int as n from jobs where surveyor = $1', ['ben'])).rows[0].n, 1, 'their surveys stay');
  assert.ok((await api(owners, 'GET', '/api/admin/team')).json().team.some((p) => p.name === 'Ben' && !p.active), 'still on the team, turned off');
  await team(owners, { op: 'on', id: ben.id });
  await S.loadStaff({ fresh: true });
  assert.ok(S.surveyorKeys().includes('ben'));
});

test('two owners on one card at once: both changes kept, both lines in the history', async () => {
  const ben = await person('Ben', 'ben-00006', ['dampscan']);
  const tom = await person('Tom', 'tom-0003', ['dampscan', 'ati-london'], { level: 'manage' });
  await Promise.all([team(owners, { op: 'patches', id: ben.id, patches: ['kent'] }), team(tom, { op: 'contact', id: ben.id, phone: '07700 900555', email: 'BEN@x.com' })]);
  const c = (await card(owners, ben.id)).card;
  assert.deepEqual(c.patches, ['kent']);
  assert.equal(c.phone, '07700900555');
  assert.equal(c.email, 'ben@x.com');
  assert.equal(c.history.filter((h) => /Patch set|Contact details/.test(h.note)).length, 2);
});

test('every patch in the registry is offered by name, so a new company\'s appears with no code change', async () => {
  const { SURVEY_SITES, SURVEY_BRANDS } = await import('../lib/survey-brands.js');
  const keys = S.allPatches().map((p) => p.key);
  for (const s of SURVEY_SITES) assert.ok(keys.includes(SURVEY_BRANDS[s].patch), s);
  assert.deepEqual(S.allPatches().slice(0, 3).map((p) => p.name), ['Kent', 'London', 'Bournemouth']);
});

test('the review: no taking another surveyor\'s key, managers never lock each other out, a reset ends the assistant too', async () => {
  const tom = await person('Tom', 'tom-0009', ['ati-london', 'dampscan'], { level: 'manage' });
  const ben = await person('Ben', 'ben-00009', ['ati-london', 'dampscan'], { level: 'manage' });
  await pool.query(`insert into jobs (site, status, surveyor, job_date, job_time, date_set, customer_name, customer_postcode, tax_bp, lead_bp, lead_earner, partner_a, partner_b)
    values ('dampscan', 'booked', 'ronnie', $1, '10:00', true, 'Kim Lee', 'ME19 4AA', 0, 0, '', '', '')`, [D]);
  const r = await hired('Eve Rogue', '07700900555', 'eve@example.com');
  assert.equal((await team(tom, { op: 'login', recruitId: r, key: 'ronnie' })).statusCode, 403, 'a manager never chooses a key');
  const r2 = await hired('Ronnie Rogue', '07700900556', 'rr@example.com');
  const r3 = await hired('Scott Other', '07700900557', 'so@example.com');
  assert.match((await team(owners, { op: 'login', recruitId: r2 })).json().error, /already "ronnie"/, 'a key on the diary is taken');
  assert.match((await team(owners, { op: 'login', recruitId: r3 })).json().error, /already "scott"/, 'so is Scott\'s, with no row');
  for (const op of [{ op: 'access', grants: { dampscan: 'work' } }, { op: 'reset' }, { op: 'off', force: true }]) {
    assert.equal((await team(tom, { ...op, id: ben.id })).statusCode, 403, `${op.op}: another manager is the owners' to change`);
  }
  await pool.query(`insert into mcp_clients (id, redirect_uris) values ('c1', '{}') on conflict do nothing`);
  await pool.query(`insert into mcp_tokens (token_hash, kind, client_id, person_id, expires_at) values ('h1', 'access', 'c1', $1, now() + interval '1 day')`, [ben.id]);
  await team(owners, { op: 'reset', id: ben.id });
  assert.ok((await pool.query(`select revoked_at from mcp_tokens where token_hash = 'h1'`)).rows[0].revoked_at, 'the connector stops too');
});

test('the review: a turned-off surveyor\'s past survey can still be edited; the day lane never carries a home\'s coordinates', async () => {
  const ben = await person('Ben', 'ben-00010', ['dampscan']);
  const { rows } = await pool.query(`insert into jobs (site, status, surveyor, job_date, job_time, date_set, customer_name, customer_postcode, tax_bp, lead_bp, lead_earner, partner_a, partner_b)
    values ('dampscan', 'completed', 'ben', $1::date - 20, '10:00', true, 'Kim Lee', 'ME19 4AA', 0, 0, '', '', '') returning id`, [D]);
  await team(owners, { op: 'off', id: ben.id, force: true });
  S.forgetStaff();
  const edit = await api(owners, 'POST', '/api/admin/jobs', { id: Number(rows[0].id), site: 'dampscan', surveyor: 'ben', customerName: 'Kim Lee', price: 215 });
  assert.notEqual(edit.statusCode === 400 && /Choose who surveyed/.test(edit.body), true, 'not refused for the surveyor');
  const src = await readFile(new URL('../lib/dispatch.js', import.meta.url), 'utf8');
  assert.ok(!/home: home \? \{[^}]*lat:/.test(src), 'the lane gives the area and drives only');
});

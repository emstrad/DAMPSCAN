/**
 * The Scheduling board: a website enquiry starts in New, a logged call moves
 * it to Contacted, and booking it makes the job. A time outside the
 * surveyor's own hours or next to their booked survey is refused with the
 * reason until the person says book anyway. Ronnie's work login is refused.
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
process.env.SESSION_SECRET = 'sched-secret-long-enough-xxxxxxxxxxxx';
process.env.IP_SALT = 'sched-salt-long-enough';

const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', {
  namedExports: {
    sql: () => { throw new Error('not used'); },
    query: async (t, p = []) => (await pool.query(t, p)).rows,
    queryOne: async (t, p = []) => { const { rows } = await pool.query(t, p); return rows[0] || null; },
    ping: async () => true
  }
});

const { scopeFor } = await import('../lib/access.js');
const { callRoute } = await import('../lib/mcp/shared.js');
const route = (await import('../lib/routes/admin/scheduling.js')).default;
const owners = () => scopeFor({ person: false, name: 'Owners' });
const call = async (scope, body) => callRoute(route, scope, body ? { method: 'POST', url: '/api/admin/scheduling', body } : { method: 'GET', url: '/api/admin/scheduling' });

before(async () => {
  await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  await pool.query(`insert into job_rates (key, label, price_pence, surveyor_fee_pence, position) values ('localised', 'Localised', 25000, 11000, 1) on conflict (key) do nothing`);
});
beforeEach(async () => { await pool.query('truncate jobs, leads, todos, audit, notifications, surveyor_hours restart identity cascade'); });
after(async () => { await pool.end(); });

const lead = async () => (await pool.query(`insert into leads (site, stage, first_name, postcode, phone, email, session_id)
  values ('dampscan', 'complete', 'Kim', 'ME19 6AB', '07700900000', 'kim@example.com', gen_random_uuid()) returning id`)).rows[0].id;

test('an enquiry goes New, Contacted, then booked into a job', async () => {
  const id = Number(await lead());
  const s = await owners();
  let b = (await call(s)).data;
  assert.equal(b.cards.length, 1);
  assert.equal(b.cards[0].stage, 'new');
  assert.equal((await call(s, { op: 'log', kind: 'lead', id, how: 'call', note: 'Wants a Saturday' })).status, 200);
  b = (await call(s)).data;
  assert.equal(b.cards[0].stage, 'contacted');
  assert.match(b.cards[0].log[0].note, /Saturday/);
  await call(s, { op: 'wanted', kind: 'lead', id, text: 'Sat morning' });
  await call(s, { op: 'move', kind: 'lead', id, to: 'waiting' });
  b = (await call(s)).data;
  assert.equal(b.cards[0].stage, 'waiting');
  assert.equal(b.cards[0].wanted, 'Sat morning');

  const date = '2030-06-01';
  const refused = await call(s, { op: 'book', kind: 'lead', id, date, time: '10:00', surveyor: 'tom', surveyType: 'localised' });
  assert.equal(refused.status, 400);
  assert.match(refused.data.clash, /not set hours/);
  await pool.query(`insert into surveyor_hours (surveyor, on_date, start_time, end_time) values ('tom', $1, '09:00', '17:00')`, [date]);
  const ok = await call(s, { op: 'book', kind: 'lead', id, date, time: '10:00', surveyor: 'tom', surveyType: 'localised' });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  const j = (await pool.query('select * from jobs')).rows[0];
  assert.equal(Number(j.lead_id), id);
  assert.equal(j.surveyor, 'tom');
  assert.equal(String(j.job_time).slice(0, 5), '10:00');
  assert.equal((await call(s)).data.cards.length, 0, 'booked leaves the board');

  const id2 = Number(await lead());
  const near = await call(s, { op: 'book', kind: 'lead', id: id2, date, time: '11:00', surveyor: 'tom', surveyType: 'localised' });
  assert.match(near.data.clash, /has Kim at 10:00/);
  const forced = await call(s, { op: 'book', kind: 'lead', id: id2, date, time: '11:00', surveyor: 'tom', surveyType: 'localised', force: true });
  assert.equal(forced.status, 200, JSON.stringify(forced.data));
});

test('the work login cannot see or change the board', async () => {
  const ronnie = { isAdmin: false, personId: 9, name: 'Ronnie', businesses: ['dampscan', 'ati-london'], levels: { dampscan: 'work', 'ati-london': 'work' } };
  assert.equal((await call(ronnie)).status, 403);
});

test('the customer card history: logs, times wanted, emails in full, what was done', async () => {
  const id = Number(await lead());
  const s = await owners();
  await call(s, { op: 'log', kind: 'lead', id, how: 'call', note: 'Left a message' });
  await call(s, { op: 'wanted', kind: 'lead', id, text: 'Sat morning' });
  const { addEmail } = await import('../lib/correspondence.js');
  await addEmail('lead', id, { dir: 'in', subject: 'Re: survey', body: 'Saturday works, thanks', at: '2030-01-01T10:00:00Z' });
  assert.deepEqual(await addEmail('lead', id, { dir: 'in', subject: 'Re: survey', body: 'x', at: '2030-01-01T10:00:00Z' }), { ok: true, duplicate: true });
  await call(s, { op: 'pencil', kind: 'lead', id, date: '2030-06-01', time: '10:00', surveyor: 'tom', force: true });
  const r = await callRoute(route, s, { method: 'GET', url: `/api/admin/scheduling?card=lead:${id}` });
  assert.equal(r.status, 200);
  const e = r.data.entries;
  assert.equal(e[0].kind, 'email', 'newest first');
  assert.equal(e[0].body, 'Saturday works, thanks');
  assert.ok(e.some((x) => x.kind === 'call' && x.text === 'Left a message'));
  assert.ok(e.some((x) => x.text === 'Times wanted: Sat morning'));
  assert.ok(e.some((x) => x.kind === 'action' && /Pencilled/.test(x.text)));
  assert.equal(e.filter((x) => /Times/.test(x.text || '')).length, 1, 'times wanted once, not twice');
});

test('ChatGPT files an email whole on the card', async () => {
  await lead();
  const { callTool } = await import('../lib/routes/admin/mcp.js');
  const out = await callTool({ ...(await owners()), viaAssistant: true }, { name: 'log_email', arguments: { enquiry: 'Kim ME19 6AB', direction: 'out', subject: 'Survey times', body: 'We can do Saturday at 10.', sent_at: '2030-01-02T09:00:00Z' } });
  assert.equal(out.isError, false, JSON.stringify(out.content));
  const l = (await pool.query('select sched_stage, sched_log from leads')).rows[0];
  assert.equal(l.sched_stage, 'contacted', 'our email moves a new enquiry on');
  assert.equal(l.sched_log[0].body, 'We can do Saturday at 10.');
});

test('a job card history shows the deposit and payments, and an email without a subject is named by its words', async () => {
  const s = await owners();
  const id = Number((await pool.query(`insert into jobs (site, customer_name, customer_postcode, status, deposit_paid_at, tax_bp, lead_bp, lead_earner, partner_a, partner_b)
    values ('ati-london', 'Neil', 'DA15 8JN', 'booked', now(), 2000, 1000, 'scott', 'tom', 'ben') returning id`)).rows[0].id);
  await pool.query(`insert into job_payments (job_id, amount_pence, label) values ($1, 15500, 'deposit')`, [id]);
  const { addEmail } = await import('../lib/correspondence.js');
  await addEmail('job', id, { dir: 'in', subject: '', body: 'Can you do the 9th?\nThanks' });
  const r = await callRoute(route, s, { method: 'GET', url: `/api/admin/scheduling?card=job:${id}` });
  const e = r.data.entries;
  assert.ok(e.some((x) => x.kind === 'fact' && x.text === 'Deposit paid £155'), 'the payment, with its amount');
  assert.ok(!e.some((x) => x.kind === 'fact' && x.text === 'Deposit paid'), 'the tick it made is not said twice');
  assert.equal(e.find((x) => x.kind === 'email').subject, 'Can you do the 9th?');
});

test('a caller added by hand is a card in Contacted, and the same number is offered back first', async () => {
  const s = await owners();
  const r = await call(s, { op: 'create', site: 'ati-london', name: 'Porsche', phone: '07700 900123', postcode: 'SE15 4AB', note: 'Damp in the bedroom' });
  assert.equal(r.data.kind, 'lead');
  const b = await callRoute(route, s, { method: 'GET', url: '/api/admin/scheduling' });
  const c = b.data.cards.find((x) => x.kind === 'lead' && x.id === r.data.id);
  assert.equal(c.stage, 'contacted');
  assert.match(c.log[0].note, /They rang: Damp in the bedroom/);
  const again = await call(s, { op: 'create', site: 'ati-london', name: 'P', phone: '+447700900123', postcode: 'SE15 4AB' });
  assert.equal(again.data.same.name, 'Porsche');
  assert.ok((await call(s, { op: 'create', site: 'ati-london', name: 'P2', phone: '+447700900123', postcode: 'SE15 4AB', force: true })).data.id);
  assert.equal((await call(s, { op: 'create', site: 'ati-london', name: 'No contact', postcode: 'SE15 4AB' })).status, 400);
});

test('a to-do the facts have overtaken is offered to clear, and only that one', async () => {
  const id = Number((await pool.query(`insert into jobs (site, customer_name, customer_postcode, status, deposit_paid_at, tax_bp, lead_bp, lead_earner, partner_a, partner_b)
    values ('ati-london', 'Neil', 'DA15 8JN', 'booked', now(), 2000, 1000, 'scott', 'tom', 'ben') returning id`)).rows[0].id);
  await pool.query(`insert into todos (site, job_id, text) values ('ati-london', $1, 'Chase the deposit'), ('ati-london', $1, 'Send the report')`, [id]);
  const { settledTodos } = await import('../lib/journey.js');
  assert.deepEqual((await settledTodos(id)).map((t) => t.text), ['Chase the deposit']);
  /* Offered, never cleared without asking. */
  assert.equal((await pool.query('select count(*)::int as n from todos where job_id = $1 and done_at is null', [id])).rows[0].n, 2);
});

test('what enquiries turned into: booked and paid by source, phone callers apart, money only for managers', async () => {
  const s = await owners();
  await call(s, { op: 'create', site: 'ati-london', name: 'Porsche', phone: '07700 900123', postcode: 'SE15 4AB' });
  const id = Number(await lead());
  await pool.query(`insert into jobs (site, lead_id, customer_name, status, paid_at, survey_price_pence, tax_bp, lead_bp, lead_earner, partner_a, partner_b)
    values ('dampscan', $1, 'Kim', 'booked', now(), 31000, 2000, 1000, 'scott', 'tom', 'ben')`, [id]);
  const { outcomes } = await import('../lib/lead-outcomes.js');
  const o = await outcomes('all', ['dampscan', 'ati-london'], true);
  const phone = o.bySource.find((r) => r.key === 'Phone call');
  assert.equal(phone.enquiries, 1);
  assert.equal(phone.booked, 0);
  const web = o.bySource.find((r) => r.key !== 'Phone call');
  assert.deepEqual([web.booked, web.paid, web.paidPence, web.bookedRate], [1, 1, 31000, 100]);
  assert.equal((await outcomes('all', ['dampscan'], false)).byPage[0].paidPence, undefined);
});

test('ChatGPT hears where a customer now is on Scheduling after a change, and can move a card', async () => {
  const s = await owners();
  const id = Number(await lead());
  const { callTool } = await import('../lib/routes/admin/mcp.js');
  const moved = await callTool(s, { name: 'move_on_board', arguments: { enquiry: 'Kim ME19 6AB', to: 'waiting' } });
  assert.equal(moved.isError, false);
  assert.equal(moved.structuredContent.scheduler.stage, 'Waiting for time');
  assert.match(moved.content[0].text, /Now: Waiting for time \(Scheduling, To book board, Waiting for time column\)/);
  const found = await callTool(s, { name: 'find_enquiry', arguments: { text: 'Kim' } });
  assert.equal(found.structuredContent.enquiries.find((e) => e.id === id).scheduler.stage, 'Waiting for time');
});

test('a change to an enquiry on Scheduling never ticks off a job that happens to share its number', async () => {
  const s = await owners();
  const lid = Number(await lead());
  const jid = Number((await pool.query(`insert into jobs (id, site, customer_name, status, deposit_paid_at, tax_bp, lead_bp, lead_earner, partner_a, partner_b)
    values ($1, 'dampscan', 'Other', 'booked', now(), 2000, 1000, 'scott', 'tom', 'ben') returning id`, [lid])).rows[0].id);
  await pool.query(`insert into todos (site, job_id, text) values ('dampscan', $1, 'Chase the deposit'), ('dampscan', $1, 'Send booking confirmation')`, [jid]);
  await call(s, { op: 'log', kind: 'lead', id: lid, how: 'call', note: 'Left a message' });
  assert.equal((await pool.query('select count(*)::int as n from todos where done_at is null')).rows[0].n, 2);
  const { settledTodos } = await import('../lib/journey.js');
  await pool.query(`update jobs set date_set = true, job_date = current_date + 3, job_time = '10:00' where id = $1`, [jid]);
  assert.deepEqual((await settledTodos(jid)).map((t) => t.text), ['Chase the deposit']);
});

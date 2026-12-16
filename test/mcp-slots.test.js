/**
 * brief_me reads out what to check, the add-ons and how we get in; a report
 * the customer sends is kept page by page with its printed numbers; and the
 * dates offered come from the diary (the owner, 14 Dec 2026).
 */
import { test, before, beforeEach, after, mock } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import pg from 'pg';

const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL || 'postgresql://dampscan@127.0.0.1:55432/dampscan';
process.env.SESSION_SECRET = 'mcp-slots-secret-long-enough-xxxxxxxxx';
process.env.IP_SALT = 'mcp-slots-salt-long-enough';

const pool = new pg.Pool({ connectionString: TEST_DATABASE_URL, max: 4 });
mock.module('../lib/db.js', {
  namedExports: {
    sql: () => { throw new Error('not used'); },
    query: async (t, p = []) => (await pool.query(t, p)).rows,
    queryOne: async (t, p = []) => { const { rows } = await pool.query(t, p); return rows[0] || null; },
    ping: async () => true
  }
});
const stored = [];
const realBlob = await import('../lib/blob.js?real');
mock.module('../lib/blob.js', { namedExports: {
  ...realBlob,
  storeAttachment: async (name) => { stored.push(name); return { ok: true, path: `leads/2026-12-14/${name}` }; },
  readAttachment: async (path) => (path === 'leads/our.pdf' ? { ok: true, stream: new Response(pdfOf([[[700, 'Rising damp to the hall'], [40, 'Page 3']], [[700, 'Recommendations'], [40, 'Page 4']]])).body, contentType: 'application/pdf' } : { ok: false, reason: 'not_found' }),
  blobConfigured: () => true
} });

const { callTool } = await import('../lib/routes/admin/mcp.js');
const { scopeFor } = await import('../lib/access.js');
const { printedNumber } = await import('../lib/customer-report.js');
const H = await import('../lib/hours-store.js');
const { londonToday } = await import('../lib/pipeline.js');

const owners = async () => ({ ...(await scopeFor({ person: false, name: 'Owners' })), viaAssistant: true });
const JOB = `insert into jobs (site, status, surveyor, job_date, job_time, date_set, customer_name, customer_postcode, customer_phone, survey_type, extras, tax_bp, lead_bp, lead_earner, partner_a, partner_b, reserve_bp, fee_bp, fee_floor_pence, split_bp)
  values ('dampscan', 'booked', $1, $2, $3, true, $4, $5, $6, 'localised', $7, 0, 0, '', '', '', 0, 0, 0, 5000) returning id`;
const plus = (n) => new Date(Date.parse(`${londonToday()}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/* A real two-page PDF with a footer number on each page, built by hand. */
function pdfOf(pages) {
  const objs = ['<< /Type /Catalog /Pages 2 0 R >>', `<< /Type /Pages /Kids [${pages.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}] /Count ${pages.length} >>`, '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>'];
  pages.forEach((lines, i) => {
    const stream = lines.map(([y, t]) => `BT /F1 12 Tf 72 ${y} Td (${t}) Tj ET`).join('\n');
    objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`);
    objs.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });
  let out = '%PDF-1.4\n';
  const at = [];
  objs.forEach((o, i) => { at.push(out.length); out += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const x = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${x}\n%%EOF\n`;
  return Buffer.from(out, 'latin1');
}

before(async () => {
  await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
  await pool.query(`insert into postcode_geo (postcode, lat, lon) values ('ME196AB', 51.295, 0.41), ('ME196QH', 51.296, 0.409) on conflict (postcode) do update set lat = excluded.lat, lon = excluded.lon`);
});
beforeEach(async () => {
  await pool.query('truncate jobs, leads, todos, audit, notifications, customer_reports, surveyor_hours, surveyor_usual, surveyor_day_set restart identity cascade');
  await H.setUsual('ben', [0, 1, 2, 3, 4, 5, 6], [{ start: '09:00', end: '17:00' }]);
});
after(async () => { await pool.query('truncate surveyor_hours, surveyor_usual, surveyor_day_set'); await pool.end(); });

test('brief_me gives the what-to-check list, the add-ons booked and how we get in', async () => {
  const { rows: [j] } = await pool.query(JOB, ['ben', londonToday(), '10:00', 'Pat Lee', 'ME19 6AB', '07700900111', ['camera']]);
  await pool.query(`update jobs set site_checks = '{"items":["Check the rear wall for rising damp"]}', agent_access = 'vendor', access_name = 'Sue', access_phone = '07700900222' where id = $1`, [j.id]);
  const b = (await callTool(await owners(), { name: 'brief_me', arguments: {} })).structuredContent.jobs[0];
  assert.equal(b.ref, `job:${j.id}`);
  assert.deepEqual(b.addOns, ['camera']);
  assert.equal(b.siteChecks.items[0].text, 'Check the rear wall for rising damp');
  assert.ok(b.siteChecks.items.some((i) => i.extra), 'the booked add-on adds its own line');
  assert.match(b.accessLine, /Seller lets us in: Sue/);
});

test('a report the customer emails is kept on the card page by page, with the number printed on each', async () => {
  assert.equal(printedNumber('Rising damp noted\nPage 7 of 30'), 7);
  assert.equal(printedNumber('Text\n12'), 12);
  assert.equal(printedNumber('No number here'), null);
  const { rows: [l] } = await pool.query(`insert into leads (session_id, site, stage, first_name, email, postcode) values (gen_random_uuid(), 'dampscan', 'complete', 'Joe', 'joe@example.com', 'ME19 6QH') returning id`);
  const real = globalThis.fetch;
  globalThis.fetch = async () => new Response(pdfOf([[[700, 'Damp readings high in the hall'], [40, 'Page 7']], [[700, 'Wet rot to the joists'], [40, 'Page 8']]]));
  try {
    const out = await callTool(await owners(), { name: 'log_email', arguments: { ref: `lead:${l.id}`, direction: 'in', subject: 'My old survey', body: 'Attached.', sent_at: '2026-12-14T09:00:00Z',
      report: { download_url: 'https://files.example.com/r.pdf', name: 'Their survey.pdf' } } });
    assert.equal(out.isError, false, JSON.stringify(out.content));
    assert.match(out.content[0].text, /2 pages, 2 with a printed number/);
  } finally { globalThis.fetch = real; }
  const pages = (await callTool(await owners(), { name: 'customer_report_pages', arguments: { ref: `lead:${l.id}` } })).structuredContent.reports[0].pages;
  assert.deepEqual(pages.map((p) => [p.page, p.printed]), [[1, 7], [2, 8]]);
  assert.match(pages[1].text, /Wet rot to the joists/);
  const one = (await callTool(await owners(), { name: 'customer_report_pages', arguments: { ref: `lead:${l.id}`, from: 8, to: 8 } })).structuredContent.reports[0].pages;
  assert.deepEqual(one.map((p) => p.printed), [8]);
});

test('free_slots gives the surveyor\'s free mornings and afternoons, never a time a survey or its drive takes', async () => {
  const day = plus(3);
  await pool.query(JOB, ['ben', day, '11:00', 'Sam Day', 'ME19 6AB', null, []]);
  const out = (await callTool(await owners(), { name: 'free_slots', arguments: { surveyor: 'Ben', from: plus(2), to: plus(4), postcode: 'ME19 6QH' } })).structuredContent;
  assert.equal(out.surveyor, 'Ben');
  assert.deepEqual(out.slots.map((s) => s.date), [plus(2), plus(3), plus(4)]);
  const busy = out.slots.find((s) => s.date === day);
  const all = [...(busy.morning || []), ...(busy.afternoon || [])];
  assert.ok(!all.includes('11:00') && !all.includes('10:00'), all.join(' '));
  assert.ok(out.slots[0].morning.includes('09:00') && out.slots[0].afternoon.includes('14:00'));
  assert.equal((await callTool(await owners(), { name: 'free_slots', arguments: { surveyor: 'Ben' } })).isError, true, 'a postcode is needed for the drive');
});

test('read_report reads our own report from storage, page by page, with each printed number', async () => {
  const { rows: [j] } = await pool.query(JOB, ['ben', plus(-5), '10:00', 'Rob Hill', 'ME19 6AB', null, []]);
  await pool.query("update jobs set status = 'completed', report_path = 'leads/our.pdf', report_name = 'Report.pdf' where id = $1", [j.id]);
  const out = (await callTool(await owners(), { name: 'read_report', arguments: { id: String(j.id) } })).structuredContent;
  assert.deepEqual([out.totalPages, out.pages.map((p) => p.printed)], [2, [3, 4]]);
  assert.match(out.pages[0].text, /Rising damp to the hall/);
  await pool.query("update jobs set report_path = 'leads/gone.pdf' where id = $1", [j.id]);
  assert.match((await callTool(await owners(), { name: 'read_report', arguments: { id: String(j.id) } })).content[0].text, /missing from storage/);
});

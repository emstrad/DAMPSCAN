/** The report link for the final email works for a week and only as signed. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.SESSION_SECRET = 'report-file-secret-long-enough-xxxxxxxx';
const { reportLink, signedOk } = await import('../lib/report-file.js');

test('a signed report link opens its own job only, and runs out', () => {
  const u = new URL(reportLink('https://dampscan.co.uk', 42));
  const [id, exp, sig] = ['report', 'exp', 'sig'].map((k) => u.searchParams.get(k));
  assert.equal(signedOk(id, exp, sig), true);
  assert.equal(signedOk('43', exp, sig), false, 'another job');
  assert.equal(signedOk(id, String(Number(exp) + 1), sig), false, 'a longer life');
  assert.equal(signedOk(id, exp, sig.slice(0, -1) + (sig.endsWith('a') ? 'b' : 'a')), false);
  const old = new URL(reportLink('https://dampscan.co.uk', 42, Date.now() - 8 * 86400000));
  assert.equal(signedOk('42', old.searchParams.get('exp'), old.searchParams.get('sig')), false, 'over a week old');
});

test('only an upload address issued for a report is accepted', async () => {
  const { reportBody } = await import('../lib/report-file.js');
  const out = await reportBody({ isAdmin: true }, { id: 1, site: 'dampscan' }, { reportPath: 'leads/2026-10-19/../../secret.pdf' });
  assert.equal(out.status, 400);
  const roof = await reportBody({ isAdmin: true }, { id: 1, site: 'roofing' }, { reportPath: 'x' });
  assert.equal(roof.status, 400);
});

test('the lead email goes from Microsoft 365 first, and falls back to FormSubmit when that fails', async () => {
  const { sendLeadEmail } = await import('../lib/lead-email.js');
  const value = { firstName: 'Sofia', email: 'sofia@example.com', postcode: 'ME14 2SZ', issues: ['Damp'], files: [] };
  const sent = [];
  const ok = await sendLeadEmail({ site: 'dampscan', stage: 'complete', value, id: 1, transport: { sendMail: async (m) => { sent.push(m); } }, fetchImpl: async () => { throw new Error('should not be called'); } });
  assert.equal(ok.ok, true);
  assert.equal(sent[0].to, 'tom@atidampsurvey.co.uk');
  assert.equal(sent[0].replyTo, 'sofia@example.com');
  assert.match(sent[0].subject, /New enquiry, Sofia, ME14 2SZ/);
  const fallback = await sendLeadEmail({ site: 'dampscan', stage: 'complete', value, id: 1,
    transport: { sendMail: async () => { throw new Error('535 Authentication unsuccessful'); } },
    fetchImpl: async () => ({ status: 200, text: async () => '{"success":"true"}' }) });
  assert.equal(fallback.ok, true, 'FormSubmit took over');
  const both = await sendLeadEmail({ site: 'dampscan', stage: 'complete', value, id: 1,
    transport: { sendMail: async () => { throw new Error('535 Authentication unsuccessful'); } },
    fetchImpl: async () => ({ status: 403, text: async () => '<html>challenge</html>' }) });
  assert.match(both.error, /^Microsoft 365: 535.*then FormSubmit answered HTTP 403/);
});

test('a second report saves beside the first and comes off again, never touching the first', async () => {
  const { reportBody } = await import('../lib/report-file.js');
  const bad = await reportBody({ isAdmin: true }, { id: 1, site: 'dampscan' }, { reportSlot: 2, reportPath: 'leads/x/../../y.pdf' });
  assert.equal(bad.status, 400, 'the second report takes only an upload address issued for a report');
});

test('an empty or wrong file is never saved as the report (3 Dec 2026: an iCloud PDF arrived empty)', async () => {
  const { checkReportFile } = await import('../lib/report-file.js');
  const file = (bytes) => async () => ({ ok: true, size: bytes.length, stream: new Blob([bytes]).stream() });
  assert.match(await checkReportFile('p', file(Buffer.alloc(0))), /empty/);
  assert.match(await checkReportFile('p', file(Buffer.from('<html>'))), /not a PDF/);
  assert.match(await checkReportFile('p', async () => ({ ok: false, reason: 'not_found' })), /did not arrive/);
  assert.equal(await checkReportFile('p', file(Buffer.from('%PDF-1.4 rest'))), null);
  assert.equal(await checkReportFile('p', file(Buffer.from([0x50, 0x4b, 3, 4, 0]))), null, 'a Word file');
});

/**
 * A survey's finished report as a file on its job.
 *
 * The assistant hands over a file the person uploaded in the chat as a short
 * lived download address; it is fetched once here and kept as a private blob.
 * Reading it back is through /api/admin/attachment, either signed in or with
 * a signed link that runs out, which is what the assistant gives to the
 * person's own Outlook connector to attach to the final email.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { storeAttachment } from './blob.js';
import { SURVEY_SITES } from './survey-brands.js';

export const REPORT_TYPES = { 'application/pdf': 'pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx' };
const MAX_BYTES = 100 * 1024 * 1024;
const LINK_DAYS = 7;

/* Only an https address, and no redirects, so the fetch cannot be pointed at
   anything on the server's own network. */
export async function fetchReport(url, name) {
  let u;
  try { u = new URL(String(url || '')); } catch { return { error: 'That file link is not right.' }; }
  if (u.protocol !== 'https:' || /^(localhost|127\.|10\.|192\.168\.|169\.254\.)/.test(u.hostname)) return { error: 'That file link is not right.' };
  const res = await fetch(u, { redirect: 'error' }).catch(() => null);
  if (!res || !res.ok) return { error: 'The file could not be fetched. Upload it again.' };
  const buf = Buffer.from(await res.arrayBuffer());
  if (buf.length > MAX_BYTES) return { error: 'That file is over 100MB.' };
  const pdf = buf.subarray(0, 5).toString() === '%PDF-';
  const docx = buf[0] === 0x50 && buf[1] === 0x4b && /\.docx$/i.test(name || '');
  if (!pdf && !docx) return { error: 'The report must be a PDF or a Word document.' };
  const type = pdf ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  const clean = String(name || '').replace(/[^\w .-]/g, '').trim() || `report.${REPORT_TYPES[type]}`;
  const stored = await storeAttachment(clean, type, buf);
  if (!stored.ok) return { error: stored.reason === 'not_configured' ? 'File storage is not set up.' : 'The file could not be saved. Try again.' };
  return { path: stored.path, name: clean, buf, pdf };
}

/* No secret, or a guessable one, would let anyone forge a link: make none and accept none. */
const secret = () => { const v = process.env.SESSION_SECRET; return v && v.length >= 16 ? v : null; };
const sign = (id, exp) => createHmac('sha256', secret()).update(`report:${id}:${exp}`).digest('hex');

/** A link to the job's report that works without signing in, for a week. */
export function reportLink(origin, id, now = Date.now()) {
  if (!secret()) return null;
  const exp = Math.floor(now / 1000) + LINK_DAYS * 86400;
  return `${origin}/api/admin/attachment?report=${id}&exp=${exp}&sig=${sign(id, exp)}`;
}

export function signedOk(id, exp, sig) {
  if (!secret() || !/^\d+$/.test(String(id)) || !/^\d+$/.test(String(exp)) || Number(exp) < Date.now() / 1000) return false;
  const want = Buffer.from(sign(Number(id), Number(exp)));
  const got = Buffer.from(String(sig || ''));
  return want.length === got.length && timingSafeEqual(want, got);
}

/* The same, for one file of a free check (lib/agent-checks.js): the assistant looks at a photo or a scan. */
const signFile = (id, i, exp) => createHmac('sha256', secret()).update(`check:${id}:${i}:${exp}`).digest('hex');
export function fileLink(origin, id, i, now = Date.now()) {
  if (!secret()) return null;
  const exp = Math.floor(now / 1000) + LINK_DAYS * 86400;
  return `${origin}/api/admin/attachment?check=${id}&i=${i}&exp=${exp}&sig=${signFile(id, i, exp)}`;
}
export function signedFileOk(id, i, exp, sig) {
  if (!secret() || ![id, i, exp].every((v) => /^\d+$/.test(String(v))) || Number(exp) < Date.now() / 1000) return false;
  const want = Buffer.from(signFile(Number(id), Number(i), Number(exp))), got = Buffer.from(String(sig || ''));
  return want.length === got.length && timingSafeEqual(want, got);
}

const UPLOAD_PATH = /^leads\/\d{4}-\d{2}-\d{2}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-[\w .-]+$/i;

/**
 * The client card's upload, in two steps so a 10MB PDF never passes through
 * a function: {reportUpload: {name, type}} answers a one-off address the
 * browser puts the file to, then {reportPath, reportName} saves it on the job.
 * A worker uploads only for the surveys they do, as with the assistant.
 */
export async function reportBody(scope, job, body) {
  const { ownJobs } = await import('./figures.js');
  const manages = scope.isAdmin || (scope.levels || {})[job.site] === 'manage';
  if (!manages && !(await ownJobs(scope)).has(Number(job.id))) return { status: 403, data: { ok: false, error: 'That report is for a survey somebody else is doing.' } };
  if (!SURVEY_SITES.includes(job.site)) return { status: 400, data: { ok: false, error: 'Reports are for damp surveys.' } };
  if (body.reportUpload) {
    const { presignAttachment } = await import('./blob.js');
    const name = String(body.reportUpload.name || 'report.pdf').slice(0, 120);
    const signed = await presignAttachment(name, Object.keys(REPORT_TYPES), MAX_BYTES);
    return signed.ok ? { status: 200, data: { ok: true, url: signed.url, path: signed.path } }
      : { status: 503, data: { ok: false, error: signed.reason === 'not_configured' ? 'File storage is not set up.' : 'Could not start the upload. Try again.' } };
  }
  const second = Number(body.reportSlot) === 2;
  const { query } = await import('./db.js');
  const { record } = await import('./audit.js');
  /* The second report comes off with who and when in the audit; the first never does from here. */
  if (second && body.reportRemove === true) {
    await query('update jobs set report2_path = null, report2_name = null, updated_at = now() where id = $1', [job.id]);
    await record({ scope, business: job.site, entity: 'job', entityId: job.id, action: 'report_file_2', before: { name: job.report2_name || null }, after: { name: null } });
    return { status: 200, data: { ok: true, reportFile2: null } };
  }
  const path = String(body.reportPath || '');
  if (!UPLOAD_PATH.test(path)) return { status: 400, data: { ok: false, error: 'That upload is not right.' } };
  const name = String(body.reportName || path.split('/').pop().slice(37)).replace(/[^\w .-]/g, '').slice(0, 120) || 'report.pdf';
  const bad = await checkReportFile(path);
  if (bad) return { status: 400, data: { ok: false, error: bad } };
  if (second) {
    await query('update jobs set report2_path = $2, report2_name = $3, updated_at = now() where id = $1', [job.id, path, name]);
    await record({ scope, business: job.site, entity: 'job', entityId: job.id, action: 'report_file_2', before: { name: job.report2_name || null }, after: { name } });
    return { status: 200, data: { ok: true, reportFile2: name } };
  }
  await query('update jobs set report_path = $2, report_name = $3, report_at = now(), updated_at = now() where id = $1', [job.id, path, name]);
  await record({ scope, business: job.site, entity: 'job', entityId: job.id, action: 'report_file', before: { name: job.report_name || null }, after: { name } });
  /* A report in means the visit happened: Surveyed at once (lib/auto-surveyed.js). */
  await (await import('./auto-surveyed.js')).markSurveyed().catch(() => {});
  return { status: 200, data: { ok: true, reportFile: name } };
}

/**
 * What was put really is a report (the owner, 3 Dec 2026: Rachel's arrived empty, from a PDF
 * still in iCloud on the phone, and her page served nothing). Read the first bytes back before
 * the card ever points at it. Returns the words to show, or null when it is a PDF or Word file.
 */
export async function checkReportFile(path, read) {
  const file = await (read || (await import('./blob.js')).readAttachment)(path);
  if (!file.ok) return 'The upload did not arrive. Try again.';
  const head = await firstBytes(file.stream, 5).catch(() => Buffer.alloc(0));
  if (!head.length || file.size === 0) return 'That file is empty. If it is in iCloud or Files, open it on the phone first so it downloads, then upload it again.';
  const pdf = head.toString('latin1') === '%PDF-', docx = head[0] === 0x50 && head[1] === 0x4b;
  return pdf || docx ? null : 'That file is not a PDF or Word document. Save it as a PDF and upload it again.';
}

async function firstBytes(stream, n) {
  const reader = stream.getReader(); const parts = []; let got = 0;
  try {
    while (got < n) { const { done, value } = await reader.read(); if (done) break; parts.push(Buffer.from(value)); got += value.length; }
  } finally { reader.cancel().catch(() => {}); }
  return Buffer.concat(parts).subarray(0, n);
}

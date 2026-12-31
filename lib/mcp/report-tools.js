/**
 * The finished survey report as a file. The surveyor uploads the PDF in the
 * chat and says whose it is; attach_report keeps it on that job. For the
 * final email, get_report_file gives a link that works for a week, which the
 * person's own Outlook connector can attach to a draft. Nothing is emailed
 * from here (the owners chose drafts in Outlook, checked and sent by them).
 *
 * The report holds the customer's details, so a work-level surveyor reaches
 * only the reports of the jobs they survey or were handed, the same rule as
 * the phone and email.
 */
import { query } from '../db.js';
import { record } from '../audit.js';
import { fetchReport, reportLink } from '../report-file.js';
import { reportsFor, readPages } from '../customer-report.js';
import { readAttachment } from '../blob.js';
import { ownJobs } from '../figures.js';
import { staffBase } from '../alert-words.js';
import { read, write, fail, notFound, jobInScope, canManage, ID } from './shared.js';
import { isSurveySite } from '../survey-brands.js';

const isDamp = isSurveySite;
const ok = (data) => ({ status: 200, data: { ok: true, ...data } });

async function reachable(scope, id) {
  const found = await jobInScope(scope, id);
  if (!found) return { error: notFound() };
  if (!isDamp(found.job.site)) return { error: fail('Reports are for ATi and DampScan surveys.') };
  if (!canManage(scope, found.job.site) && !(await ownJobs(scope)).has(Number(found.job.id))) return { error: fail('That report is for a survey somebody else is doing.') };
  return found;
}

async function attach(scope, { id, report }) {
  const found = await reachable(scope, id);
  if (found.error) return found.error;
  const file = report && typeof report === 'object' ? report : {};
  const got = await fetchReport(file.download_url, file.name || file.file_name);
  if (got.error) return fail(got.error);
  const j = found.job;
  await query('update jobs set report_path = $2, report_name = $3, report_at = now(), updated_at = now() where id = $1', [j.id, got.path, got.name]);
  await record({ scope, business: j.site, entity: 'job', entityId: j.id, action: 'report_file', before: { name: j.report_name || null }, after: { name: got.name } });
  return ok({ said: `Report ${got.name} saved on ${j.customer_name || 'the job'}'s card.`, name: got.name });
}

async function getFile(scope, { id }) {
  const found = await reachable(scope, id);
  if (found.error) return found.error;
  const j = found.job;
  if (!j.report_path) return fail('No report file on that job yet. Upload the PDF in the chat and ask to attach it.');
  /* The address the assistant reached us on: that deployment signed the link, so it is the one that can check it. */
  const origin = scope.origin || staffBase().replace(/\/staff$/, '');
  return ok({ name: j.report_name, uploadedAt: j.report_at, customerEmail: j.customer_email || null, link: reportLink(origin, Number(j.id)),
    said: `The report is ${j.report_name}. The link works for 7 days.` });
}

const attachTool = write('attach_report', 'Attach the survey report',
  'Saves the finished survey report (a PDF or Word file the person uploaded in this chat) on the client\'s card. Pass the uploaded file as report.',
  { id: ID, report: { type: 'object', description: 'The uploaded file.', properties: { download_url: { type: 'string' }, file_id: { type: 'string' }, name: { type: 'string' } }, required: ['download_url'] } },
  ['id', 'report'], attach, { idempotent: true });
/* Tells ChatGPT which argument is a file from the conversation. */
attachTool._meta = { 'openai/fileParams': ['report'] };

/* Our own report on the card, read straight from storage page by page (the owner, 16 Dec 2026: going back
   through every report for its findings, where a download link would only add a step that can fail). */
async function readReport(scope, { id, from, to }) {
  const found = await reachable(scope, id);
  if (found.error) return found.error;
  const j = found.job;
  if (!j.report_path) return fail('No report file on that card yet.');
  if (!/\.pdf$/i.test(j.report_name || j.report_path)) return fail(`The report is ${j.report_name || 'a Word file'}: only a PDF can be read here.`);
  const file = await readAttachment(j.report_path);
  if (!file.ok) return fail(file.reason === 'not_found' ? 'The report file is missing from storage: upload it again.' : 'The report could not be read just now. Try again.');
  const buf = Buffer.from(await new Response(file.stream).arrayBuffer());
  const pages = await readPages(buf).catch(() => null);
  if (!pages) return fail('That PDF could not be read.');
  const a = Math.max(1, Number(from) || 1), b = Math.min(pages.length, Number(to) || a + 19);
  return ok({ ref: `job:${j.id}`, name: j.report_name, customer: j.customer_name, postcode: j.customer_postcode, totalPages: pages.length,
    pages: pages.filter((p) => p.page >= a && p.page <= b),
    tip: b < pages.length ? `Pages ${a} to ${b} of ${pages.length}: call again with from ${b + 1} for the rest.` : 'That is the whole report.' });
}

/* The report the customer sent us, page by page with the number printed on each, for a job (reachable as above) or an enquiry. */
async function customerPages(scope, { ref, id, from, to }) {
  const m = /^(job|lead):(\d{1,9})$/.exec(String(ref || '').trim());
  let card;
  if (m && m[1] === 'lead') {
    const [l] = await query('select id, site from leads where id = $1 and site = any($2::text[])', [Number(m[2]), scope.businesses]);
    if (!l || !canManage(scope, l.site)) return fail('No enquiry with that ref for you.');
    card = { kind: 'lead', id: Number(l.id) };
  } else {
    const found = await reachable(scope, m ? Number(m[2]) : id);
    if (found.error) return found.error;
    card = { kind: 'job', id: Number(found.job.id) };
  }
  const want = (p) => (from == null || (p.printed ?? p.page) >= from) && (to == null || (p.printed ?? p.page) <= to);
  const reports = (await reportsFor(card)).map((r) => ({ name: r.name, received: r.created_at, filedBy: r.created_by,
    pages: (r.pages || []).filter(want).map((p) => ({ page: p.page, printed: p.printed, text: p.text, ...(p.blank ? { blank: true } : {}) })) }));
  return ok({ ref: `${card.kind}:${card.id}`, reports,
    tip: reports.length ? 'Cite the printed number (printed); where it is null, say "page N of the PDF" with page. A blank page has no words to read (a scan or a photo): open the file and look, and say so if you cannot.' : 'No report from the customer on this card. One sent by email is kept when log_email files it with the PDF as report.' });
}

export const REPORT_TOOLS = [
  attachTool,
  read('read_report', 'Read the survey report', 'Our own survey report on a client\'s card, its text page by page (20 pages at a time; from and to for more), read straight from storage. Use it to pull a report\'s findings for save_findings, or to quote it.',
    { id: ID, from: { type: 'integer' }, to: { type: 'integer' } }, readReport),
  read('customer_report_pages', 'The customer\'s own report, page by page', 'A survey report the customer sent us (theirs, not ours), its text page by page with the page number printed on each, so a reply cites pages exactly. ref from any lookup (job:150 or lead:405) or id as words; from and to narrow it to printed page numbers.',
    { ref: { type: 'string' }, id: ID, from: { type: 'integer' }, to: { type: 'integer' } }, customerPages),
  read('get_report_file', 'Get the survey report file', 'The saved survey report on a client\'s card: its name, the customer\'s email and a download link that works for 7 days. For the final email, draft it in the person\'s own Outlook (their connector) with this file attached, for them to check and send, then mark_report_sent once they have.',
    { id: ID }, getFile)
];

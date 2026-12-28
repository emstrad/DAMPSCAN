/**
 * The customer portal: one private link per ATi or DampScan survey, where the
 * customer sees the one next step, their booking, payments, history and, once
 * paid in full, their report. Served through /api/quote (doc=portal) so it
 * adds no function of its own.
 *
 * The link is its own key (a long random token, separate from the quote and
 * rating tokens) and lasts 12 months from when it was made (the owner's
 * choice). Sending a new one replaces the old. Only what the customer should
 * see leaves here: never staff notes, to-dos, pay, or anyone else's diary.
 *
 * Built in the Lab first: it goes to customers once Twilio and Revolut are
 * set up, so for now only the owners make links (lib/routes/admin/hours.js).
 */
import { movesItself } from './portal-move.js';
import { sharesFor } from './agent-share.js';
import { randomBytes } from 'node:crypto';
import { canMove, moveAsked } from './portal-asks.js';
import { canRebook, rebookAsked } from './portal-rebook.js';
import { receiptCompany } from './company-details.js';
import { Readable } from 'node:stream';
import { query, queryOne } from './db.js';
import { ipHash } from './http.js';
import { buildView, FILE } from './portal-view.js';
import { logEvent, deviceOf } from './portal-events.js';
import { notify } from './notify.js';
import { customer, jobPage } from './alert-words.js';
import { readAttachment } from './blob.js';
import { SURVEY_IN, SURVEY_BRANDS } from './survey-brands.js';

const TOKEN_RE = /^[A-Za-z0-9_-]{20,64}$/;
const LIFE_MS = 365 * 86400000;
/* Each brand's own site, from the registry: a link for one brand never points at another's host. */
const ORIGIN = Object.fromEntries(Object.entries(SURVEY_BRANDS).map(([k, b]) => [k, b.origin]));

const day = (v) => (v == null ? null : (v instanceof Date ? v.toISOString() : String(v)).slice(0, 10));

/** A fresh link for a survey; any older link stops working. */
export async function issuePortal(jobId) {
  const token = randomBytes(24).toString('base64url');
  const j = await queryOne(`update jobs set portal_token = $2, portal_issued_at = now(), portal_opened_at = null
                             where id = $1 and site in ${SURVEY_IN} returning site`, [jobId, token]);
  return j ? `${ORIGIN[j.site]}/my.html?t=${token}` : null;
}

/** The customer's link for a text: the one they already have while it has a month left, else a fresh one. */
export async function portalLinkFor(jobId) {
  const j = await queryOne(`select site, portal_token from jobs where id = $1 and site in ${SURVEY_IN}
      and portal_token is not null and portal_issued_at > now() - interval '11 months'`, [jobId]);
  if (j) return `${ORIGIN[j.site]}/my.html?t=${j.portal_token}`;
  return issuePortal(jobId);
}

const SELECT = `select j.*, j.job_date::text as job_day, r.label as survey_label, a.name as agent_name, a.branch as agent_branch,
       l.address_line1, l.town, l.created_at as lead_at, l.notes as lead_notes, l.source_path as lead_source, l.issues as lead_issues, coalesce(l.files, '{}') || coalesce(j.customer_files, '{}') as lead_files, b.payment_details,
       coalesce((select sum(p.amount_pence) from job_payments p where p.job_id = j.id and p.label <> 'refund'), 0)
       + coalesce((select sum(b.amount_pence) from bank_transactions b where b.job_id = j.id and b.amount_pence > 0), 0) as paid_pence,
       coalesce((select -sum(p.amount_pence) from job_payments p where p.job_id = j.id and p.label = 'refund'), 0) as refunded_pence
  from jobs j left join job_rates r on r.key = j.survey_type left join estate_agents a on a.id = j.estate_agent_id
  left join leads l on l.id = j.lead_id left join businesses b on b.slug = j.site
 where j.portal_token = $1 and j.site in ${SURVEY_IN}`;

/** The survey behind a link, or { gone } when the link is unknown or past its 12 months (the job comes too, for a new-link request). */
export async function findPortal(token, now = Date.now()) {
  if (!TOKEN_RE.test(token || '')) return { gone: 'not_found' };
  const j = await queryOne(SELECT, [token]);
  if (!j) return { gone: 'not_found' };
  if (now - new Date(j.portal_issued_at).getTime() > LIFE_MS) return { gone: 'expired', site: j.site, job: j };
  return { job: j };
}

/**
 * A receipt for every payment in (the owners' plan): issued in the customer's
 * name for the property, with the company's own details from Settings.
 * Refunds are listed too, each with its own note (sent back to the card, or by bank).
 */
async function receiptsFor(j) {
  const rows = await query(`select 'p' || id as id, amount_pence, paid_on::text as day, label, external_ref, null as how from job_payments where job_id = $1
      union all select 'b' || id, amount_pence, posted_on::text, 'payment', null, 'Bank transfer' from bank_transactions where job_id = $1 and amount_pence > 0
      order by day, id`, [j.id]).catch(() => []);
  if (!rows.length) return null;
  return {
    company: await receiptCompany(),
    to: { name: j.customer_name || null, address: [j.customer_address || j.address_line1, j.customer_postcode].filter(Boolean).join(', ') || null },
    items: rows.map((r) => ({ number: `R-${j.id}-${r.id.toUpperCase()}`, day: r.day, pence: Number(r.amount_pence), refund: r.label === 'refund',
      how: r.label === 'refund' ? (/-refund:/.test(r.external_ref || '') ? 'To the card you paid with' : 'Sent back to you')
        : r.how || (/^(revolut|stripe):/.test(r.external_ref || '') ? 'Card or wallet, online' : 'Payment received') }))
  };
}

/** Everything the page shows, customer-safe (lib/portal-view.js), and the visit noted. */
export async function portalView(j, today, req = null, { quiet = false } = {}) {
  /* The page checking for news every half minute (quiet) is not the customer opening it again. */
  if (!quiet) {
    if (!j.portal_opened_at) await query('update jobs set portal_opened_at = now() where id = $1', [j.id]);
    await logEvent(j.id, 'opened', { ipHash: req ? ipHash(req) : null, device: req ? deviceOf(req) : null });
  }
  return { ...buildView(j, today), shares: await sharesFor(j), move: { can: canMove(j), asked: rebookAsked(j) || moveAsked(j), self: await movesItself(j), again: canRebook(j) }, receipts: await receiptsFor(j), expiresOn: day(new Date(new Date(j.portal_issued_at).getTime() + LIFE_MS)) };
}


/* Only these are ever sent back from a customer's page, and never as a page that could run. */
const SERVE = new Set(['image/jpeg', 'image/png', 'image/heic', 'image/heif', 'image/webp', 'image/gif', 'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document']);
function stream(res, file, name, download) {
  res.statusCode = 200;
  res.setHeader('Content-Type', SERVE.has(String(file.contentType).toLowerCase()) ? file.contentType : 'application/octet-stream');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'");
  if (file.size) res.setHeader('Content-Length', String(file.size));
  if (download) res.setHeader('Content-Disposition', `attachment; filename="${String(name).replace(/["\\\r\n]/g, '')}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  Readable.fromWeb(file.stream).pipe(res);
}
const refuse = (res, code, error) => { res.statusCode = code; res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ ok: false, error })); };

/**
 * The report file: only once paid in full and reported. The private link is
 * the protection (the owner's choice, 15 Nov 2026: the postcode was printed on
 * the same page, so asking for it guarded nothing). Every download is logged.
 */
export async function portalReport(req, res, j, { agent = false, second = false } = {}) {
  const view = buildView(j);
  /* The second report, when there is one, unlocks with the first. */
  const path = second ? j.report2_path : j.report_path;
  if (view.state !== 'report' || !path) return refuse(res, 404, 'not_ready');
  const meta = { ipHash: ipHash(req), device: deviceOf(req) };
  const file = await readAttachment(path);
  if (!file.ok) return refuse(res, file.reason === 'not_found' ? 404 : 502, 'unavailable');
  /* An empty file is no report: never served as one, nor counted as downloaded. */
  if (file.size === 0) return refuse(res, 404, 'unavailable');
  if (!agent) await logEvent(j.id, 'report', meta);
  /* The first download is the report reaching them (the buyer's, not their agent's). */
  if (!agent) await query('update jobs set report_downloaded_at = coalesce(report_downloaded_at, now()) where id = $1', [j.id]);
  stream(res, file, second ? j.report2_name || 'Second report.pdf' : j.report_name || 'Survey report.pdf', true);
}

/** One of the photos they sent with their enquiry, by its place in the list. */
export async function portalPhoto(res, j, index) {
  const photos = (j.lead_files || []).filter((f) => FILE.test(f));
  const path = photos[Number(index)];
  if (!path) return refuse(res, 404, 'not_found');
  const file = await readAttachment(path);
  if (!file.ok) return refuse(res, file.reason === 'not_found' ? 404 : 502, 'unavailable');
  stream(res, file, /\.pdf$/i.test(path) ? 'Your file.pdf' : 'photo', false);
}

/**
 * An expired link asks for a new one. The team sends it (nothing goes to a
 * customer by itself): one to-do and one alert, at most once a day.
 */
export async function requestNewLink(req, j) {
  const recent = await queryOne(`select 1 from portal_events where job_id = $1 and kind = 'newlink' and at > now() - interval '24 hours'`, [j.id]);
  await logEvent(j.id, 'newlink', { ipHash: ipHash(req), device: deviceOf(req) });
  if (recent) return { ok: true, already: true };
  const view = buildView(j);
  await query(`insert into todos (site, job_id, text, set_by_name, source, for_owners) select $1, $2, $3, 'Website', 'manual', true
      where not exists (select 1 from todos where job_id = $2 and done_at is null and text like '%asked for a new link%')`,
    [j.site, j.id, `${view.firstName || 'A customer'} asked for a new link to their survey page (theirs had expired). Make one in the job card and send it.`]);
  await notify({ business: j.site, kind: 'portal_link', ref: j.id, tags: 'link', priority: 3, path: jobPage(j.site, j.id),
    title: `New link requested: ${view.brand.name}`, message: `${customer(j.customer_name, j.customer_postcode)} asked for a new link to their survey page.` });
  return { ok: true };
}

/** Damp surveys matching a name or postcode, for the Lab's link maker. */
export async function portalSearch(q) {
  const like = `%${String(q || '').trim().replace(/[%_]/g, '')}%`;
  if (like.length < 4) return [];
  return (await query(`select id, customer_name, customer_postcode, job_date::text as job_date, portal_token is not null as has_link
      from jobs where site in ${SURVEY_IN} and (customer_name ilike $1 or replace(customer_postcode, ' ', '') ilike replace($1, ' ', ''))
      order by id desc limit 8`, [like])).map((r) => ({ id: Number(r.id), name: r.customer_name, postcode: r.customer_postcode, date: r.job_date, hasLink: r.has_link }));
}

/**
 * A survey report the customer sent us (someone else's, never ours), kept on
 * their card with its text page by page and the page number printed on each
 * (the owner, 14 Dec 2026: page numbers were worked out by hand from the PDF),
 * so a reply can cite "page 7" exactly and the surveyor can read it on the day.
 */
import { extractText, getDocumentProxy } from 'unpdf';
import { query, queryOne } from './db.js';
import { fetchReport } from './report-file.js';
import { numberPages } from './page-numbers.js';

const MAX_PAGE_CHARS = 12000;

/* Pages in order, each with its printed number and whether it has any words: a scan or a photo page has none, so it is looked at, never guessed. */
function numbered(pages) {
  const printed = numberPages(pages.map((p) => p.text));
  return pages.map((p, i) => ({ page: p.page, printed: printed[i], text: p.text.slice(0, MAX_PAGE_CHARS), ...(blank(p.text) ? { blank: true } : {}) }));
}
const blank = (t) => String(t || '').replace(/\s/g, '').length < 5;

/** Each page's text with its printed number (null where none is printed). */
export async function readPages(buf) {
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const { text } = await extractText(pdf, { mergePages: false });
  return numbered((Array.isArray(text) ? text : [text]).map((t, i) => ({ page: i + 1, text: String(t || '') })));
}

/** Saves a report the customer sent on their card (a job, or an enquiry with no job yet). */
export async function saveCustomerReport(card, file, by = 'Staff') {
  const got = await fetchReport(file && file.download_url, file && (file.name || file.file_name));
  if (got.error) return { error: got.error };
  const pages = got.pdf ? await readPages(got.buf).catch(() => []) : [];
  const row = await queryOne(
    `insert into customer_reports (job_id, lead_id, path, name, pages, created_by) values ($1, $2, $3, $4, $5::jsonb, $6) returning id`,
    [card.kind === 'job' ? card.id : null, card.kind === 'lead' ? card.id : null, got.path, got.name, JSON.stringify(pages), by]);
  return { id: Number(row.id), name: got.name, pages: pages.length, printed: pages.filter((p) => p.printed != null).length, blank: pages.filter((p) => p.blank).map((p) => p.page) };
}

/** Every report the customer sent, for a job (its enquiry's too) or an enquiry. The numbers are worked out afresh, so one kept
    before 31 Dec 2026 is put right as it is read; a page long enough to have been cut keeps what was read from the whole of it. */
export async function reportsFor(card) {
  const leadId = card.kind === 'lead' ? card.id : (await queryOne('select lead_id from jobs where id = $1', [card.id]) || {}).lead_id || null;
  const rows = await query(`select id, name, path, pages, created_at, created_by from customer_reports
    where ($1::bigint is not null and job_id = $1) or ($2::bigint is not null and lead_id = $2) order by created_at`,
  [card.kind === 'job' ? card.id : null, leadId]);
  return rows.map((r) => {
    const kept = r.pages || [], fresh = numbered(kept);
    return { ...r, pages: fresh.map((p, i) => (p.printed == null && p.text.length >= MAX_PAGE_CHARS ? { ...p, printed: kept[i].printed ?? null } : p)) };
  });
}

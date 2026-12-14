/**
 * A survey report the customer sent us (someone else's, never ours), kept on
 * their card with its text page by page and the page number printed on each
 * (the owner, 14 Dec 2026: page numbers were worked out by hand from the PDF),
 * so a reply can cite "page 7" exactly and the surveyor can read it on the day.
 */
import { extractText, getDocumentProxy } from 'unpdf';
import { query, queryOne } from './db.js';
import { fetchReport } from './report-file.js';

const MAX_PAGE_CHARS = 12000;

/** The number printed on a page: "Page 7", "Page 7 of 30", "7 / 30", or a lone number on the last or first line. */
export function printedNumber(text) {
  const t = String(text || '');
  const page = [...t.matchAll(/\bpage\s+(\d{1,4})(?:\s*(?:of|\/)\s*\d{1,4})?\b/gi)].pop();
  if (page) return Number(page[1]);
  const slash = [...t.matchAll(/(?:^|\s)(\d{1,4})\s*\/\s*\d{1,4}(?:\s|$)/g)].pop();
  if (slash) return Number(slash[1]);
  const lines = t.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  for (const l of [lines[lines.length - 1], lines[0]]) if (l && /^\d{1,4}$/.test(l)) return Number(l);
  return null;
}

/** Each page's text with its printed number (null where none is printed). */
export async function readPages(buf) {
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const { text } = await extractText(pdf, { mergePages: false });
  return (Array.isArray(text) ? text : [text]).map((t, i) => ({ page: i + 1, printed: printedNumber(t), text: String(t || '').slice(0, MAX_PAGE_CHARS) }));
}

/** Saves a report the customer sent on their card (a job, or an enquiry with no job yet). */
export async function saveCustomerReport(card, file, by = 'Staff') {
  const got = await fetchReport(file && file.download_url, file && (file.name || file.file_name));
  if (got.error) return { error: got.error };
  const pages = got.pdf ? await readPages(got.buf).catch(() => []) : [];
  const row = await queryOne(
    `insert into customer_reports (job_id, lead_id, path, name, pages, created_by) values ($1, $2, $3, $4, $5::jsonb, $6) returning id`,
    [card.kind === 'job' ? card.id : null, card.kind === 'lead' ? card.id : null, got.path, got.name, JSON.stringify(pages), by]);
  return { id: Number(row.id), name: got.name, pages: pages.length, printed: pages.filter((p) => p.printed != null).length };
}

/** Every report the customer sent, for a job (its enquiry's too) or an enquiry. */
export async function reportsFor(card) {
  const leadId = card.kind === 'lead' ? card.id : (await queryOne('select lead_id from jobs where id = $1', [card.id]) || {}).lead_id || null;
  return query(`select id, name, pages, created_at, created_by from customer_reports
    where ($1::bigint is not null and job_id = $1) or ($2::bigint is not null and lead_id = $2) order by created_at`,
  [card.kind === 'job' ? card.id : null, leadId]);
}

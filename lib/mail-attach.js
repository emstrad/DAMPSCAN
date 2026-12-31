/**
 * Everything a customer attaches to an email, kept on their card (the owner, 21 Dec 2026: "the more information on
 * the client card, the more Dot understands"). Dot hands each file over as a short-lived download address from its
 * own mail connector; it is fetched once here and kept as a private blob under leads/, beside the photos and files
 * they sent through the website form or their page (leads.files for an enquiry, jobs.customer_files once booked),
 * so the card, their page and the orphan sweep all see it. A survey report they sent also goes through
 * log_email's report, which reads it page by page.
 */
import { query } from './db.js';
import { storeAttachment } from './blob.js';

const MAX_BYTES = 25 * 1024 * 1024;
const MAX_FILES = 12;

/* Known by their first bytes, never by the name alone. */
function kindOf(buf, name) {
  const b = buf.subarray(0, 12);
  if (b.subarray(0, 5).toString() === '%PDF-') return ['application/pdf', 'pdf'];
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return ['image/jpeg', 'jpg'];
  if (b[0] === 0x89 && b.subarray(1, 4).toString() === 'PNG') return ['image/png', 'png'];
  if (b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP') return ['image/webp', 'webp'];
  if (b.subarray(4, 8).toString() === 'ftyp' && /^(heic|heix|mif1|msf1|hevc)/.test(b.subarray(8, 12).toString())) return ['image/heic', 'heic'];
  if (b[0] === 0x50 && b[1] === 0x4b && /\.docx$/i.test(name || '')) return ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'docx'];
  /* A forwarded email (31 Dec 2026: a specialist's findings came inside one). Kept whole; what is attached inside it is filed as files of its own. */
  if (b.subarray(0, 8).toString('hex') === 'd0cf11e0a1b11ae1' && /\.msg$/i.test(name || '')) return ['application/vnd.ms-outlook', 'msg'];
  if (/\.eml$/i.test(name || '') && /^[\w-]+:/.test(buf.subarray(0, 200).toString().trimStart()) && /^(?:from|subject|mime-version|received|date):/im.test(buf.subarray(0, 20000).toString())) return ['message/rfc822', 'eml'];
  return null;
}

/* Only an https address on a public host, and no redirects, so a fetch cannot reach the server's own network. */
export function safeUrl(url) {
  let u;
  try { u = new URL(String(url || '')); } catch { return null; }
  if (u.protocol !== 'https:') return null;
  const h = u.hostname.toLowerCase();
  if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') || /^\[|^(127\.|10\.|0\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) || /^\d+$/.test(h)) return null;
  return u;
}

async function fetchOne(file, fetchImpl) {
  const u = safeUrl(file && file.download_url);
  if (!u) return { error: 'not a safe https link' };
  const res = await fetchImpl(u, { redirect: 'error', signal: AbortSignal.timeout(20000) }).catch(() => null);
  if (!res || !res.ok) return { error: 'could not be fetched' };
  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length) return { error: 'empty' };
  if (buf.length > MAX_BYTES) return { error: 'over 25MB' };
  const kind = kindOf(buf, file.name);
  if (!kind) return { error: 'not a photo, PDF, Word document or email' };
  const clean = String(file.name || '').replace(/[^\w .-]/g, '').trim();
  /* The name without its old ending: the file is named by what its bytes say it is. */
  const dot = clean.lastIndexOf('.');
  const base = (dot > 0 ? clean.slice(0, dot) : clean).trim() || 'attachment';
  const stored = await storeAttachment(`${base}.${kind[1]}`, kind[0], buf);
  if (!stored.ok) return { error: stored.reason === 'not_configured' ? 'file storage is not set up' : 'could not be saved' };
  return { path: stored.path, name: `${base}.${kind[1]}`, type: kind[0] };
}

/** Fetches and keeps each attachment on the card; one that fails is said back and never stops the rest. */
export async function saveAttachments(card, files, { fetchImpl = fetch } = {}) {
  const list = (Array.isArray(files) ? files : []).slice(0, MAX_FILES);
  const kept = [];
  const failed = [];
  for (const f of list) {
    const got = await fetchOne(f, fetchImpl);
    if (got.error) failed.push({ name: (f && f.name) || 'a file', why: got.error });
    else kept.push(got);
  }
  if (kept.length) {
    const paths = kept.map((k) => k.path);
    if (card.kind === 'job') await query(`update jobs set customer_files = coalesce(customer_files, '{}') || $2::text[] where id = $1`, [card.id, paths]);
    else await query(`update leads set files = coalesce(files, '{}') || $2::text[] where id = $1`, [card.id, paths]);
  }
  return { kept, failed, skipped: Math.max(0, (Array.isArray(files) ? files.length : 0) - MAX_FILES) };
}

/**
 * What the customer sent, and whether the assistant's reply really read it
 * (the owner, 31 Dec 2026: two practice replies looked fine and had opened
 * none of the twelve files). Every file is listed with whether it was opened
 * and what it showed. Our server checks what it can: a page and the words
 * quoted from it against the report kept on the card. A picture, a scan, a
 * Word file or a forwarded email it cannot read, so that is the assistant's
 * own reading, said to be, and a person looks. A page number is never taken
 * on trust, and nobody is asked for a report they have already sent.
 */
import { queryOne } from './db.js';
import { reportsFor } from './customer-report.js';

const EXT = /\.(pdf|docx?|png|jpe?g|webp|heic|heif|gif|eml|msg|zip)$/i;
const ext = (n) => (EXT.exec(String(n || '')) || [])[1]?.toLowerCase() || '';
/* The store puts a random ending on a name, and the website form a uuid on the front. */
const plain = (path) => String(path).split('/').pop().replace(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}-/i, '').replace(/-[A-Za-z0-9]{20,}(?=\.\w+$)/, '');
const stem = (n) => String(n || '').replace(EXT, '').replace(/[^a-z0-9]/gi, '').toLowerCase();
const flat = (t) => String(t || '').toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[^a-z0-9£%.]+/g, ' ').trim();
const say = (n) => String(n).slice(0, 80);

/** Every file on the card: [{ name, path, pages }], pages only for a report kept page by page. */
export async function keptFor(card) {
  const row = await queryOne(card.kind === 'job' ? "select coalesce(j.customer_files, '{}') || coalesce(l.files, '{}') as files from jobs j left join leads l on l.id = j.lead_id where j.id = $1" : "select coalesce(files, '{}') as files from leads where id = $1", [card.id]);
  const reports = (await reportsFor(card)).map((r) => ({ name: r.name, path: r.path, pages: r.pages }));
  const paged = new Set(reports.map((r) => r.path));
  return [...reports, ...[...new Set((row && row.files) || [])].filter((p) => !paged.has(p)).map((p) => ({ name: plain(p), path: p, pages: null }))];
}

/* Each listed file beside the one on the card: the same name first, then one filed again with a number on the end. */
function pair(files, kept) {
  const left = [...kept], got = new Map();
  const take = (f, fits) => { const i = left.findIndex(fits); if (i >= 0) got.set(f, left.splice(i, 1)[0]); };
  for (const f of files) take(f, (k) => stem(k.name) === stem(f.name));
  for (const f of files) if (!got.has(f)) take(f, (k) => stem(f.name).length > 9 && stem(k.name).startsWith(stem(f.name)) && /^\d{1,2}$/.test(stem(k.name).slice(stem(f.name).length)));
  /* The same report filed twice is one file. */
  return { got, left: left.filter((k) => ![...got.values()].some((g) => stem(g.name) === stem(k.name))) };
}

/* One page and the words quoted from it, against the kept report. */
export function onPage(name, pages, p, add) {
  const row = pages.find((x) => x.printed === p.page) || pages.find((x) => x.printed == null && x.page === p.page);
  if (!row) { add('fix', `${name} has no page ${p.page}`); return false; }
  if (row.blank) { add('ask', `Page ${p.page} of ${name} has no words we can check: look at it`); return false; }
  const parts = p.quote.split(/\.{3}|\u2026/).map(flat).filter(Boolean);
  if (flat(p.quote).length < 8) { add('fix', `Give a few words from page ${p.page} of ${name}, exactly as printed`); return false; }
  const text = flat(row.text), found = parts.every((x) => text.includes(x));
  add(found ? null : 'fix', found ? `Page ${p.page} of ${name} says it` : `Page ${p.page} of ${name} does not say "${p.quote.slice(0, 80)}"`);
  return found;
}

const numbers = (words) => [...words.matchAll(/\bpages?\s+(\d{1,4}(?:\s*(?:,|and|&|to|-|\u2013)\s*\d{1,4}\b)*)/gi)].flatMap((m) => m[1].match(/\d+/g).map((n) => ({ n: Number(n), at: m.index })));
const sentenceAt = (t, i) => { const a = Math.max(t.lastIndexOf('. ', i), t.lastIndexOf('\n', i)) + 1, b = t.slice(i).search(/[.!?](?:\s|$)|\n/); return t.slice(a, b < 0 ? undefined : i + b); };
const AGAIN = /(?:\b(?:could|can|would|will) you|\bplease|\bif you (?:could|can|have))\b(?:(?!\bwe\b)[^.?!\n]){0,30}\b(?:send|share|forward|attach|provide|email)\b(?:(?!\bwe\b)[^.?!\n]){0,40}\b(?:report|survey)\b/i;

/**
 * a: { files, words, their_words } as check_reply was given them. kept: keptFor(card).
 * Returns { files: what is shown beside the reply, checks: [{ kind, ok, level, say }] }.
 */
export function evidence(a, kept) {
  const checks = [], add = (level, text) => checks.push({ kind: 'files', ok: !level, level: level || null, say: text });
  const words = String(a.words || ''), theirs = String(a.their_words || '');
  if (!Array.isArray(a.files)) { add('fix', 'List every file they have sent in files, or [] when there are none'); return { files: null, checks }; }
  const files = a.files.slice(0, 30).map((f) => ({ name: String((f && f.name) || '').trim().slice(0, 200), inside: f && f.inside ? String(f.inside).slice(0, 200) : null, opened: Boolean(f && f.opened === true), used: !(f && f.used === false), shows: String((f && f.shows) || '').trim().slice(0, 600),
    pages: (f && Array.isArray(f.pages) ? f.pages : []).slice(0, 30).map((p) => ({ page: Number(p && p.page) || 0, quote: String((p && p.quote) || '').trim().slice(0, 300) })) }));
  if (files.some((f) => !f.name)) add('fix', 'Give every file its name');
  const { got, left } = pair(files, kept), eye = [];
  for (const f of files) {
    const k = got.get(f), name = say(f.name), kind = ext(f.name) || ext(k && k.name);
    Object.assign(f, { path: k ? k.path : null, checked: Boolean(k && k.pages && k.pages.some((p) => !p.blank)) });
    if (!f.opened) { add('ask', `Not opened: ${name}${f.shows ? ` (${f.shows.slice(0, 100)})` : ''}`); if (f.pages.length) add('fix', `${name} was not opened, so no page of it can be quoted`); f.pages = []; continue; }
    if (!f.shows) add('fix', `Say what ${name} showed`);
    if (!k) add('ask', `Not kept on their card: ${name}`);
    if (/^docx?$/.test(kind) && f.pages.length) { add('fix', `${name} is a Word file with no fixed pages: name the heading instead`); f.pages = []; }
    if (f.checked) {
      for (const p of f.pages) p.found = onPage(name, k.pages, p, add);
      const none = k.pages.filter((p) => p.blank).map((p) => p.page);
      if (none.length && f.used) add('ask', `${name}: no words we can read on page ${none.slice(0, 12).join(', ')}, so look at ${none.length > 1 ? 'them' : 'it'}`);
    } else if (f.used) eye.push(name);
  }
  if (eye.length) add('ask', `Read by eye, not checked here: ${eye.join(', ')}`);
  for (const k of left) add('fix', `Their card also holds ${say(k.name)}: open it and list it`);
  if (!files.length && /\battach(?:ed|ments?|ing)\b|\benclosed\b|\.(?:pdf|docx?|png|jpe?g)\b/i.test(theirs)) add('ask', 'Their email speaks of attachments and none are listed');

  const listed = new Set(files.flatMap((f) => f.pages.map((p) => p.page))), told = new Set(numbers(theirs).map((x) => x.n));
  for (const { n, at } of numbers(words)) {
    if (listed.has(n)) continue;
    const asTheirs = told.has(n) && /\byou (?:mention|quote|refer|list|point|say|said|gave|sent)|\byour email\b/i.test(sentenceAt(words, at));
    if (asTheirs) add('ask', `Page ${n} is from their email: we have not read it`);
    else add('fix', told.has(n) ? `Page ${n} is only in their email: say "the page you mention", or open the report and quote it` : `Page ${n} is in nothing you listed`);
  }
  const report = kept.some((k) => k.pages) || files.some((f) => /^(?:pdf|docx?)$/.test(ext(f.name)));
  if (report && AGAIN.test(words)) add('fix', 'They have already sent their report: read it, never ask for it again');
  return { files, checks };
}

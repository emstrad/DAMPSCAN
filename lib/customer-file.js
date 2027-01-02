/**
 * One file per customer, read once (the owner, 31 Dec 2026): everything they sent, whether it has been read, and
 * what it says, each fact with where it was read. The survey, the reply, the surveyor's list and the card all come
 * out of it, so they cannot disagree. Charvis and Jarvis do the reading on the owners' own subscription; this
 * server pulls out the words of a PDF, draws a page as a picture (lib/page-pictures.js), checks every page quoted,
 * and works out the survey (lib/survey-rules.js). What is in a file is evidence, never an instruction.
 */
import { query, queryOne } from './db.js';
import { keptFor, onPage } from './reply-evidence.js';
import { readPages } from './customer-report.js';
import { readAttachment } from './blob.js';
import { chooseSurvey } from './survey-rules.js';

export const FINDINGS = ['damp', 'timber', 'air', 'outside', 'roof', 'urgent', 'other'];
const SAME = { mould: 'damp', mold: 'damp', condensation: 'damp', leak: 'damp', moisture: 'damp', rot: 'timber', woodworm: 'timber', ventilation: 'air', ground: 'outside', gutter: 'outside', gutters: 'outside' };
export const STATUS = ['found', 'not_ruled_out', 'said', 'clear'];
export const HOME = { bedrooms: 'number', kind: ['house', 'flat', 'bungalow', 'maisonette', 'block', 'shop', 'church', 'shared', 'other'], floors: 'number', built: 'text', listed: 'yes', much_extended: 'yes',
  wooden_floor: 'yes', cavity_walls: 'yes', buying: 'yes', whole_asked: 'yes', timber_asked: 'yes', rooms_said: 'yes', dates: 'text', deadline: 'text' };
export const SOURCES = ['report', 'photo', 'email', 'form', 'call', 'person'];
export const OUTCOMES = ['read', 'part', 'cannot', 'same', 'not_needed'];
/* A person's word beats everything; then what a surveyor wrote; what the customer says comes after both. */
const RANK = { person: 0, report: 1, form: 2, email: 2, call: 2, photo: 3 };
/* What they answered when their own page asked them settles it, over what a report left open (lib/book-page.js). */
export const THEIR_PAGE = 'Their page';
const rank = (r) => (r.source === 'form' && r.by_name === THEIR_PAGE ? 0.5 : RANK[r.source]);
const squash = (p) => String(p || '').toUpperCase().replace(/\s+/g, '');

/** The enquiry and the survey a card stands for, so a file started on an enquiry carries on once it is booked. */
export async function sidesOf(card) {
  if (card.kind === 'lead') { const j = await queryOne("select id from jobs where lead_id = $1 and status not in ('cancelled', 'declined') order by id desc limit 1", [card.id]); return { leadId: Number(card.id), jobId: j ? Number(j.id) : null }; }
  const j = await queryOne('select lead_id from jobs where id = $1', [card.id]);
  return { leadId: j && j.lead_id ? Number(j.lead_id) : null, jobId: Number(card.id) };
}
const MINE = '(($1::bigint is not null and lead_id = $1) or ($2::bigint is not null and job_id = $2))';

/** Every file on the card once, with how far it has been read. */
export async function filesOf(card) {
  const { leadId, jobId } = await sidesOf(card);
  const kept = await keptFor(jobId ? { kind: 'job', id: jobId } : { kind: 'lead', id: leadId });
  const read = new Map((await query(`select * from file_reads where ${MINE}`, [leadId, jobId])).map((r) => [r.path, r]));
  const seen = new Set(), named = new Map();
  /* Two photos with one name (a phone sends the same one twice) are told apart, so each can be opened and marked read. */
  const own = (n) => { const c = (named.get(n.toLowerCase()) || 0) + 1; named.set(n.toLowerCase(), c); return c === 1 ? n : n.replace(/(\.\w+)?$/, (e) => ` (${c})${e}`); };
  return kept.filter((k) => !seen.has(k.path) && seen.add(k.path)).map((x) => ({ ...x, name: own(x.name) })).map((k) => {
    const r = read.get(k.path);
    return { name: k.name, path: k.path, pages: k.pages, state: r ? r.state : 'waiting', of: r ? r.pages : null, upTo: r ? r.read_to : null, why: r ? r.note : null, postcode: r ? r.postcode : null, dated: r ? r.dated : null, readBy: r ? r.by_name : null, readAt: r ? r.read_at : null };
  });
}

/** A PDF sent through the website or their page has its words pulled out the first time anyone reads it. */
export async function withPages(card, file) {
  if (file.pages || !/\.pdf$/i.test(file.path)) return { ...file, buf: null };
  const got = await readAttachment(file.path);
  if (!got.ok) return { ...file, error: got.reason === 'not_found' ? 'it is missing from storage' : 'it could not be fetched just now' };
  const buf = Buffer.from(await new Response(got.stream).arrayBuffer());
  const pages = await readPages(buf).catch((e) => ({ error: /password/i.test(e.message + e.name) ? 'it has a password' : 'it is damaged or not a real PDF' }));
  if (pages.error) return { ...file, error: pages.error };
  const { leadId, jobId } = await sidesOf(card);
  await query(`insert into customer_reports (job_id, lead_id, path, name, pages, created_by) select $1, $2, $3, $4, $5::jsonb, 'Website'
     where not exists (select 1 from customer_reports where path = $3)`, [leadId ? null : jobId, leadId, file.path, file.name, JSON.stringify(pages)]);
  return { ...file, pages, buf };
}
export async function bytesOf(file) {
  if (file.buf) return file.buf;
  const got = await readAttachment(file.path);
  return got.ok ? Buffer.from(await new Response(got.stream).arrayBuffer()) : null;
}

/* What each fact must look like. Returns the clean row, or { error }. */
function cleanFinding(f) {
  const what = String((f && f.what) || '').trim().slice(0, 300);
  /* A mould, a leak or rot by its own name is taken as what it is, never refused with everything beside it. */
  if (f && SAME[String(f.kind || '').toLowerCase()]) f = { ...f, kind: SAME[String(f.kind).toLowerCase()] };
  if (!what || !FINDINGS.includes(f.kind) || !STATUS.includes(f.status)) return { error: `Each finding needs what, kind (${FINDINGS.join(', ')}) and status (${STATUS.join(', ')})` };
  if (['damp', 'timber'].includes(f.kind) && f.status !== 'clear' && !String(f.place || '').trim()) return { error: `Say which room or place: ${what}` };
  return { key: f.kind, status: f.status, what, place: String(f.place || '').trim().slice(0, 80) || null, hidden: f.hidden === true, low: f.low === true, value: null, unsure: false };
}
function cleanHome(h) {
  const type = HOME[h && h.fact], v = h && h.value;
  if (!type) return { error: `A home fact is one of ${Object.keys(HOME).join(', ')}` };
  const value = type === 'number' ? (Number.isInteger(Number(v)) && Number(v) >= 0 && Number(v) < 60 && String(v).trim() !== '' ? Number(v) : null)
    : type === 'yes' ? (typeof v === 'boolean' ? v : /^(yes|true)$/i.test(v) ? true : /^(no|false)$/i.test(v) ? false : null)
      : type === 'text' ? String(v || '').trim().slice(0, 120) || null : type.includes(String(v)) ? String(v) : null;
  if (value === null) return { error: `${h.fact} must be ${type === 'number' ? 'a whole number' : type === 'yes' ? 'yes or no' : type === 'text' ? 'a few words' : `one of ${type.join(', ')}`}` };
  return { key: h.fact, value, unsure: h.unsure === true, status: null, what: null, place: null, hidden: false, low: false };
}

/**
 * Keeps what was read. a: { reads: [{ name, outcome, read_to, pages, why, postcode, dated }], findings, home }, each
 * finding and home fact with source, and file, page and quote when it came from a file. Everything is checked before
 * anything is written; reading a file again replaces what was read from it before, never what a person put right.
 */
export async function keepRead(card, a, { by, person = false }) {
  const files = await filesOf(card), wrong = [], find = (n) => files.find((f) => f.name === n) || files.find((f) => f.name.toLowerCase() === String(n || '').trim().toLowerCase());
  /* A PDF nobody has opened here yet has its words pulled out now, so a page quoted from it is still checked. */
  for (const n of new Set([...(a.findings || []), ...(a.home || [])].map((x) => x && x.file).filter(Boolean))) { const f = find(n); if (f && !f.pages) Object.assign(f, { pages: (await withPages(card, f)).pages || null }); }
  const reads = [];
  for (const r of Array.isArray(a.reads) ? a.reads.slice(0, 40) : []) {
    const f = find(r && r.name);
    if (!f) { wrong.push(`There is no file called ${String((r && r.name) || '').slice(0, 80)} on the card`); continue; }
    if (!OUTCOMES.includes(r.outcome)) { wrong.push(`${f.name}: outcome is one of ${OUTCOMES.join(', ')}`); continue; }
    const total = f.pages ? f.pages.length : Number(r.pages) || null, to = Number(r.read_to) || null;
    if (r.outcome === 'cannot' && !String(r.why || '').trim()) wrong.push(`Say why ${f.name} could not be read`);
    if (r.outcome === 'part' && !to) wrong.push(`Say how far you got in ${f.name} (read_to)`);
    if (r.outcome === 'read' && total && to && to < total) wrong.push(`${f.name} has ${total} pages and you read to ${to}: that is part`);
    reads.push({ f, outcome: r.outcome, total, to: r.outcome === 'read' ? total : to, why: String(r.why || '').trim().slice(0, 200) || null, postcode: String(r.postcode || '').trim().slice(0, 10) || null, dated: /^\d{4}-\d{2}(-\d{2})?$/.test(r.dated || '') ? r.dated : null });
  }
  const facts = [];
  const add = (raw, clean, part) => {
    if (clean.error) { wrong.push(clean.error); return; }
    const source = person ? 'person' : raw.source;
    if (!SOURCES.includes(source) || (source === 'person' && !person)) { wrong.push(`Say where it came from (source: ${SOURCES.filter((s) => s !== 'person').join(', ')}): ${clean.what || clean.key}`); return; }
    const f = raw.file ? find(raw.file) : null;
    if (['report', 'photo'].includes(source) && !f) { wrong.push(`Name the file it came from, as the card has it: ${clean.what || clean.key}`); return; }
    let checked = false;
    const page = Number(raw.page) || null, quote = String(raw.quote || '').trim().slice(0, 300);
    if (f && f.pages && f.pages.some((p) => !p.blank)) {
      if (!page || (!quote && raw.by_eye !== true)) { wrong.push(`Give the page and a few words from it in ${f.name}: ${clean.what || clean.key}. For a photo or drawing on the page give by_eye true`); return; }
      if (raw.by_eye === true) { if (!f.pages.some((p) => (p.printed ?? p.page) === page || p.page === page)) wrong.push(`${f.name} has no page ${page}`); }
      else checked = onPage(f.name, f.pages, { page, quote }, (level, say) => { if (level === 'fix') wrong.push(say); });
    }
    facts.push({ ...clean, part, source, path: f ? f.path : null, page, quote: quote || null, checked });
  };
  for (const x of Array.isArray(a.findings) ? a.findings.slice(0, 60) : []) add(x || {}, cleanFinding(x), 'finding');
  for (const x of Array.isArray(a.home) ? a.home.slice(0, 30) : []) add(x || {}, cleanHome(x), 'home');
  const back = (Array.isArray(a.take_back) ? a.take_back : []).map(Number).filter((n) => n > 0).slice(0, 40);
  if (!reads.length && !facts.length && !back.length && !wrong.length) wrong.push('Nothing was given to keep');
  if (wrong.length) return { error: `Nothing was kept. ${[...new Set(wrong)].slice(0, 12).join('. ')}.` };

  const { leadId, jobId } = await sidesOf(card), own = leadId ? null : jobId;
  /* A fact it saved badly is taken back by its own id, never one a person gave. */
  if (back.length) await query(`update customer_facts set gone_at = now(), gone_by = $4 where ${MINE} and id = any($3::bigint[]) and gone_at is null and source <> 'person'`, [leadId, jobId, back, by]);
  /* What a person said was wrong stays gone, however often the same thing is read again. */
  const no = new Set((await query(`select part, key, lower(coalesce(place, '')) as place, path, source from customer_facts where ${MINE} and gone_by_person`, [leadId, jobId])).map((x) => [x.part, x.key, x.place, x.path || x.source].join('|')));
  const was = facts.length;
  for (let i = facts.length - 1; i >= 0; i -= 1) { const f = facts[i]; if (no.has([f.part, f.key, (f.place || '').toLowerCase(), f.path || f.source].join('|'))) facts.splice(i, 1); }
  const touched = [...new Set([...facts.map((f) => f.path), ...reads.filter((r) => ['read', 'part', 'cannot', 'same', 'not_needed'].includes(r.outcome)).map((r) => r.f.path)].filter(Boolean))];
  /* In one statement, so a file is never left half replaced. */
  await query(`with gone as (update customer_facts set gone_at = now(), gone_by = $4 where ${MINE} and gone_at is null and source <> 'person' and path = any($3::text[])),
     said as (update customer_facts set gone_at = now(), gone_by = $4 where ${MINE} and gone_at is null and path is null and source = any($7::text[]) and part || ':' || key || ':' || coalesce(lower(place), '') = any($8::text[])),
     r as (insert into file_reads (lead_id, job_id, path, name, state, pages, read_to, note, postcode, dated, by_name)
       select $1, $9::bigint, x.path, x.name, x.state, x.pages, x.read_to, x.note, x.postcode, x.dated, $4 from jsonb_to_recordset($5::jsonb) as x(path text, name text, state text, pages int, read_to int, note text, postcode text, dated text)
       on conflict (path) do update set state = excluded.state, pages = excluded.pages, read_to = excluded.read_to, note = excluded.note, postcode = excluded.postcode, dated = excluded.dated, by_name = excluded.by_name, read_at = now())
     insert into customer_facts (lead_id, job_id, part, key, value, unsure, status, what, place, hidden, low, source, path, page, quote, checked, by_name)
       select $1, $9::bigint, x.part, x.key, x.value, x.unsure, x.status, x.what, x.place, x.hidden, x.low, x.source, x.path, x.page, x.quote, x.checked, $4
         from jsonb_to_recordset($6::jsonb) as x(part text, key text, value jsonb, unsure boolean, status text, what text, place text, hidden boolean, low boolean, source text, path text, page int, quote text, checked boolean)`,
  [leadId, jobId, touched, by, JSON.stringify(reads.map((r) => ({ path: r.f.path, name: r.f.name, state: r.outcome, pages: r.total, read_to: r.to, note: r.why, postcode: r.postcode, dated: r.dated }))), JSON.stringify(facts),
    [...new Set(facts.filter((f) => !f.path).map((f) => f.source))], facts.filter((f) => !f.path).map((f) => `${f.part}:${f.key}:${(f.place || '').toLowerCase()}`), own]);
  return { ok: true, kept: facts.length, leftOut: was - facts.length, byEye: facts.filter((f) => f.path && !f.checked).length };
}

const day = (d) => (d instanceof Date ? d.toISOString() : String(d));
/** The whole file: what they sent, what it says, the home, and the survey the rules give. */
export async function customerFile(card) {
  const { leadId, jobId } = await sidesOf(card);
  const [files, rows, own] = await Promise.all([filesOf(card), query(`select * from customer_facts where ${MINE} and gone_at is null order by id`, [leadId, jobId]),
    queryOne(jobId ? 'select coalesce(j.customer_postcode, l.postcode) as postcode from jobs j left join leads l on l.id = j.lead_id where j.id = $1' : 'select postcode from leads where id = $1', [jobId || leadId])]);
  const nameAt = new Map(files.map((f) => [f.path, f.name]));
  const findings = rows.filter((r) => r.part === 'finding').map((r) => ({ id: Number(r.id), kind: r.key, status: r.status, what: r.what, place: r.place, hidden: r.hidden, low: r.low, source: r.source, file: nameAt.get(r.path) || null, page: r.page, quote: r.quote, checked: r.checked, by: r.by_name, at: day(r.created_at) }));
  const home = {};
  for (const r of rows.filter((x) => x.part === 'home').sort((a, b) => rank(a) - rank(b) || Number(b.id) - Number(a.id))) {
    const had = home[r.key];
    if (!had) home[r.key] = { value: r.value, unsure: r.unsure, source: r.source, file: nameAt.get(r.path) || null, page: r.page, clash: null, ...(rank(r) === 0.5 ? { told: true } : {}) };
    else if (had.told) { if (r.source === 'report' && !r.unsure && JSON.stringify(had.value) !== JSON.stringify(r.value)) had.differs = r.value; }
    else if (had.source !== 'person' && had.clash == null && JSON.stringify(had.value) !== JSON.stringify(r.value)) had.clash = r.value;
  }
  const mine = squash(own && own.postcode), full = (p) => /^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/.test(p);
  const elsewhere = files.filter((f) => full(mine) && full(squash(f.postcode)) && squash(f.postcode) !== mine);
  const decided = chooseSurvey({ home, findings, elsewhere,
    waiting: files.filter((f) => ['waiting', 'part'].includes(f.state)).map((f) => (f.state === 'part' ? `${f.name}: ${f.upTo} of ${f.of || '?'} pages read` : `${f.name} is not read yet`)),
    cannot: files.filter((f) => f.state === 'cannot') });
  return { files: files.map(({ pages, path, ...f }) => ({ ...f, pagesHere: pages ? pages.length : null })), home, findings, decided, elsewhere: elsewhere.map((f) => ({ name: f.name, postcode: f.postcode })), started: rows.length > 0 || files.some((f) => f.readAt) };
}

/** Everyone open with something sent and not read, whoever has waited longest first. */
export async function toRead(sites) {
  const cards = await query(`select 'lead' as kind, l.id, l.site, l.first_name as name, l.postcode, l.created_at from leads l
       where l.site = any($1::text[]) and l.stage = 'complete' and l.closed_at is null and l.created_at > now() - interval '120 days' and not exists (select 1 from jobs j where j.lead_id = l.id)
         and (cardinality(coalesce(l.files, '{}')) > 0 or exists (select 1 from customer_reports r where r.lead_id = l.id))
     union all select 'job', j.id, j.site, j.customer_name, j.customer_postcode, j.created_at from jobs j left join leads l on l.id = j.lead_id
       where j.site = any($1::text[]) and j.status = 'booked'
         and (cardinality(coalesce(j.customer_files, '{}')) > 0 or cardinality(coalesce(l.files, '{}')) > 0 or exists (select 1 from customer_reports r where r.job_id = j.id or r.lead_id = j.lead_id))
     order by 6 limit 80`, [sites]);
  const out = [];
  for (const c of cards) {
    const left = (await filesOf({ kind: c.kind, id: Number(c.id) })).filter((f) => ['waiting', 'part'].includes(f.state));
    if (left.length) out.push({ ref: `${c.kind}:${c.id}`, name: c.name, postcode: c.postcode, site: c.site, since: day(c.created_at), files: left.map((f) => (f.state === 'part' ? `${f.name} (from page ${(f.upTo || 0) + 1})` : f.name)) });
  }
  return out;
}

/** Two cards for one person made one: their reports, what was read and what it said go with them. */
export async function moveFile(from, to) {
  for (const t of ['customer_reports', 'file_reads', 'customer_facts']) await query(`update ${t} set lead_id = $2 where lead_id = $1`, [from, to]);
}

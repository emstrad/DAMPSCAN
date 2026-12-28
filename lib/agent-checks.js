/**
 * The free check (the owner, 28 Dec 2026: "every agent gets a free check on their page"): an estate agent sends us a
 * survey they have received and gets the damp points back in plain English, by the end of the next working day. The
 * assistant drafts it (lib/mcp/check-tools.js); an owner reads every one and sends it (lib/check-answers.js), so
 * nothing reaches an agent by itself. The buyer's survey is their own private report: the agent ticks that they
 * agreed, or sends them the link (/c/<token>, lib/check-share.js) to send it themselves.
 */
import { randomBytes } from 'node:crypto';
import { query, queryOne } from './db.js';
import { normalisePostcode, addressLine } from './validate.js';
import { readPages } from './customer-report.js';
import { readAttachment } from './blob.js';
import { notify } from './notify.js';
import { addWorkingDays, londonDay, londonAt } from './working-days.js';
import { AGENT_SITES } from './agent-referrals.js';
import { brandName, page } from './alert-words.js';
import { SURVEY_BRANDS } from './survey-brands.js';

export const MAX_FILES = 6;
const MONTH_MANY = 10;
const PATH = /^leads\/\d{4}-\d{2}-\d{2}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-[\w.-]{1,120}$/i;
const KIND = /\.(pdf|jpe?g|png|webp|heic|heif)$/i;
const clean = (v, n) => String(v || '').trim().slice(0, n);
const district = (pc) => String(pc || '').trim().toUpperCase().split(/\s+/)[0];
export const nameOf = (p) => String(p).split('/').pop().replace(/^[0-9a-f-]{37}/i, '');
export const goodPaths = (list) => (Array.isArray(list) ? list : []).map(String).filter((p) => PATH.test(p) && KIND.test(p)).slice(0, MAX_FILES);

/** When an answer is due: five o'clock on the next working day. */
export const dueAt = (now = new Date()) => londonAt(addWorkingDays(londonDay(now), 1), 17);

/* One of ours: its own words say so (every brand's report names the company). */
const OURS = new RegExp(['damp surveying limited', ...Object.values(SURVEY_BRANDS).map((b) => `\\b${b.name}\\b`)].join('|'), 'i');

/** Each PDF's text, page by page. A photo or a scan has none: a person reads the picture. */
export async function readFiles(paths, read = readAttachment) {
  const out = [];
  for (const p of paths) {
    if (!/\.pdf$/i.test(p)) { out.push({ file: nameOf(p), readable: false, pages: [] }); continue; }
    let pages = [];
    try {
      const f = await read(p);
      if (f.ok) pages = await readPages(Buffer.from(await new Response(f.stream).arrayBuffer()));
    } catch (err) { console.warn('check file not read:', err.message); }
    out.push({ file: nameOf(p), readable: pages.reduce((t, x) => t + x.text.trim().length, 0) > 200, pages: pages.slice(0, 120) });
  }
  return out;
}

const alertOwners = (a, c, title) => notify({ business: a.site, kind: 'agent_check', ref: Number(c.id), tags: 'mag', priority: 4, path: page('agents.html', a.site, `#check-${c.id}`),
  title, message: `${a.name}${c.postcode ? `, ${district(c.postcode)}` : ''}. Answer due ${new Date(c.due_at).toLocaleDateString('en-GB', { weekday: 'long', timeZone: 'Europe/London' })} by 5pm.` });

/** A survey in: from the agent's page, or from the buyer through the link. Returns { id } , { own } or { error }. */
export async function receive(a, id, { paths, words, consent }, { read, now = new Date() } = {}) {
  const files = goodPaths(paths), text = clean(words, 20000);
  if (!files.length && text.length < 20) return { error: 'nothing' };
  const pages = files.length ? await readFiles(files, read) : [];
  const all = pages.flatMap((f) => f.pages.map((x) => x.text)).join(' ');
  if (OURS.test(all)) {
    const c = await queryOne('select postcode from agent_checks where id = $1', [id]);
    const j = c && c.postcode ? await queryOne(`select j.id from jobs j left join leads l on l.id = j.lead_id where j.site = $2 and (j.estate_agent_id = $1 or l.referred_by = $1 or l.estate_agent_id = $1)
        and replace(upper(j.customer_postcode), ' ', '') = replace(upper($3), ' ', '') order by j.id desc limit 1`, [a.id, a.site, c.postcode]) : null;
    return { own: true, job: j ? Number(j.id) : null };
  }
  const row = await queryOne(`update agent_checks set files = (files || $2::text[])[1:12], words = nullif(concat_ws(E'\\n\\n', words, nullif($3, '')), ''), pages = pages || $4::jsonb, consent = coalesce(consent, $5),
      status = 'new', need = null, received_at = $6, due_at = $7, warned_at = null where id = $1 and status in ('asked', 'new', 'need') returning *`,
  [id, files, text, JSON.stringify(pages), consent, now, dueAt(now)]);
  if (!row) return { error: 'not_open' };
  await alertOwners(a, row, `Free check to answer: ${brandName(a.site)}`);
  return { id: Number(row.id), dueAt: row.due_at };
}

/** The agent sends one from their page. No tick, no survey: the buyer has to have agreed. */
export async function sendCheck(a, b, opts = {}) {
  if (b.agreed !== true) return { error: 'agree' };
  if (!goodPaths(b.paths).length && clean(b.words, 20000).length < 20) return { error: 'nothing' };
  const postcode = b.postcode ? normalisePostcode(b.postcode) : null;
  if (b.postcode && !postcode) return { errors: { postcode: 'Check the postcode.' } };
  const row = await queryOne(`insert into agent_checks (agent_id, site, address, postcode, status) values ($1, $2, $3, $4, 'asked') returning id`,
    [a.id, a.site, addressLine(b.address) || null, postcode]);
  const out = await receive(a, row.id, { paths: b.paths, words: b.words, consent: 'agent' }, opts);
  if (out.own || out.error) { await query('delete from agent_checks where id = $1 and status = $2', [row.id, 'asked']); return out; }
  await manyThisMonth(a);
  return { ok: true, ...out };
}

/** Another page, or a clearer copy we asked for. */
export async function addToCheck(a, id, b, opts = {}) {
  const c = await queryOne(`select id, consent from agent_checks where id = $1 and agent_id = $2 and status in ('new', 'need')`, [Number(id) || 0, a.id]);
  if (!c) return { error: 'not_found' };
  const out = await receive(a, c.id, { paths: b.paths, words: b.words, consent: c.consent }, opts);
  return out.error || out.own ? out : { ok: true, ...out };
}

/** The buyer's link: to send the survey themselves, then to read the answer. One per check. */
export async function checkLink(a, b) {
  let id = Number(b.check) || 0;
  if (!id) {
    const postcode = b.postcode ? normalisePostcode(b.postcode) : null, line1 = addressLine(b.address);
    const errors = {};
    if (!line1) errors.address = 'Type the first line of the address.';
    if (!postcode) errors.postcode = 'Check the postcode.';
    if (Object.keys(errors).length) return { errors };
    /* Asked twice for the same house: the same link. */
    const had = await queryOne(`select id from agent_checks where agent_id = $1 and status = 'asked' and lower(address) = lower($2) and postcode = $3 order by id desc limit 1`, [a.id, line1, postcode]);
    id = Number((had || await queryOne(`insert into agent_checks (agent_id, site, address, postcode, status) values ($1, $2, $3, $4, 'asked') returning id`, [a.id, a.site, line1, postcode])).id);
  }
  const c = await queryOne('update agent_checks set share_token = coalesce(share_token, $3) where id = $1 and agent_id = $2 returning share_token, address, postcode, status', [id, a.id, randomBytes(18).toString('base64url')]);
  return c && AGENT_SITES[a.site] ? { ok: true, url: `${AGENT_SITES[a.site]}/c/${c.share_token}`, line1: c.address || c.postcode || 'the property', answered: c.status === 'answered' } : { error: 'not_found' };
}

/* Past ten in a month from one branch we keep answering, and Tom rings to see what they need: said once a month. */
async function manyThisMonth(a) {
  const n = await queryOne(`select count(*)::int as n from agent_checks where agent_id = $1 and received_at > now() - interval '30 days'`, [a.id]);
  if (n.n !== MONTH_MANY + 1) return;
  await query(`insert into todos (site, text, set_by_name, source, for_owners) values ($1, $2, 'Agent page', 'manual', true)`,
    [a.site, `Ring ${a.name}${a.branch ? ` (${a.branch})` : ''}${a.phone ? ` on ${a.phone}` : ''}: more than ${MONTH_MANY} free checks in a month. See what they need.`]);
}

/** What the agent's page and the buyer's link show: never the file, only the answer. */
export function publicAnswer(c) {
  const a = c.answer;
  return a ? { ...a, at: c.answered_at, corrected: (c.earlier || []).length > 0, earlier: (c.earlier || []).map((e) => ({ at: e.at, says: e.answer.says, worry: e.answer.worry })) } : null;
}
export async function checksFor(agentId) {
  const rows = await query(`select id, address, postcode, status, need, received_at, due_at, created_at, answer, answered_at, earlier, lead_id, cardinality(files) as files from agent_checks
      where agent_id = $1 and (status <> 'asked' or created_at > now() - interval '30 days') order by coalesce(answered_at, created_at) desc limit 300`, [agentId]);
  return rows.map((c) => ({ id: Number(c.id), address: c.address, postcode: c.postcode, status: c.status, need: c.need, dueAt: c.due_at, at: c.received_at || c.created_at, answer: publicAnswer(c), booked: Boolean(c.lead_id) }));
}

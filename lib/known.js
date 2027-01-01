/**
 * What we know about a customer's home, for their card (the owner, 31 Dec 2026: "one card, from first email to report"):
 * what they sent, what it shows and where, and the survey our rules give from it (lib/customer-file.js). The surveyor
 * reads the same before the visit. A manager puts a wrong fact right here once, and that stands however often the file
 * is read again.
 */
import { query, queryOne } from './db.js';
import { customerFile, sidesOf, HOME } from './customer-file.js';
import { surveySaid } from './survey-rules.js';

const ORDER = { urgent: 0, damp: 1, timber: 2, air: 3, roof: 4, outside: 5, other: 6 };
const LABEL = { bedrooms: 'Bedrooms', kind: 'Home', floors: 'Floors', built: 'Built', listed: 'Listed', much_extended: 'Heavily extended', wooden_floor: 'Wooden floor', cavity_walls: 'Cavity walls', buying: 'Buying', whole_asked: 'Report asks for the whole home', timber_asked: 'Report asks for timbers', dates: 'Wants', deadline: 'Needs it by' };
const say = (v) => (v === true ? 'Yes' : v === false ? 'No' : String(v));
const FROM = { email: 'their email', call: 'a call', form: 'the form', person: 'us', photo: 'a photo' };

/** Null when they sent nothing and nothing has been read. */
export async function knownOf(card) {
  const f = await customerFile(card);
  if (!f.started && !f.files.length) return null;
  const left = f.files.filter((x) => ['waiting', 'part'].includes(x.state));
  return {
    started: f.started, waiting: left.length, files: f.files.map((x) => ({ name: x.name, state: x.state, why: x.why, of: x.of, upTo: x.upTo })),
    survey: f.started ? { state: f.decided.state, said: surveySaid(f.decided) } : null,
    findings: [...f.findings].sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || a.id - b.id).map((x) => ({ id: x.id, what: x.what, place: x.place, status: x.status, file: x.file, page: x.page,
      from: x.page ? `page ${x.page}` : x.file || FROM[x.source] || x.source, byEye: Boolean(x.file) && !x.checked })),
    home: Object.entries(f.home).filter(([k]) => LABEL[k]).map(([k, h]) => ({ key: k, label: LABEL[k], value: say(h.value), unsure: h.unsure, clash: h.clash == null ? null : say(h.clash), from: h.page ? `page ${h.page}` : FROM[h.source] || h.source }))
  };
}

const MINE = '(($1::bigint is not null and lead_id = $1) or ($2::bigint is not null and job_id = $2))';
/* A survey suggested from what has just changed comes off when it no longer fits (lib/suggested-survey.js). */
const settle = async (card) => (await import('./suggested-survey.js')).settleSuggestion(card);
/** A manager says a fact is wrong: it goes, and stays gone. */
export async function factWrong(card, id, by) {
  const { leadId, jobId } = await sidesOf(card);
  const r = await queryOne(`update customer_facts set gone_at = now(), gone_by = $4, gone_by_person = true where ${MINE} and id = $3 and gone_at is null returning what, key`, [leadId, jobId, Number(id) || 0, by]);
  if (r) await settle(card);
  return r ? { ok: true, said: r.what || LABEL[r.key] || r.key } : { error: 'That has already been changed.' };
}
/** How many bedrooms, from a person: it beats every report. */
export async function setBedrooms(card, n, by) {
  const v = Number(n);
  if (!HOME.bedrooms || !Number.isInteger(v) || v < 0 || v > 40) return { error: 'Give the number of bedrooms.' };
  const { leadId, jobId } = await sidesOf(card);
  await query(`update customer_facts set gone_at = now(), gone_by = $3 where ${MINE} and gone_at is null and part = 'home' and key = 'bedrooms' and source = 'person'`, [leadId, jobId, by]);
  await query("insert into customer_facts (lead_id, job_id, part, key, value, source, checked, by_name) values ($1, $2, 'home', 'bedrooms', $3::jsonb, 'person', true, $4)", [leadId, leadId ? null : jobId, JSON.stringify(v), by]);
  await settle(card);
  return { ok: true, said: `${v} bedroom${v === 1 ? '' : 's'}` };
}

/**
 * Vetting before a surveyor is offered to customers (Dot's W3, the owner, 21 Dec 2026: "Dot should be able to vet
 * and quality and partner agreement the surveyors"). Seven checks, each recorded with when it was done, when it runs
 * out and where the evidence is kept (a reference, never the document itself). The latest of each kind counts.
 *
 * Only a person marked vetting_required is gated (everyone given a login from a Recruits hire from now on; the
 * surveyors already working are not): until every check is in and none has run out, they are never offered a time
 * (mayGo in lib/patches.js reads isVetted in lib/staff.js, worked out here in SQL with the staff cache).
 */
import { query } from './db.js';

export const CHECKS = {
  insurance: { name: 'Insurance (professional indemnity and public liability)', expires: true },
  qualification: { name: 'Qualification (CSRT, CSSW or equal)', expires: false },
  id: { name: 'Photo ID', expires: false },
  right_to_work: { name: 'Right to work in the UK', expires: false },
  sample_report: { name: 'A sample report, read and good enough', expires: false },
  trial_survey: { name: 'A trial survey, checked', expires: false },
  agreement: { name: 'The partner agreement, signed (its version in the reference)', expires: false }
};
export const KINDS = Object.keys(CHECKS);
const SOON_DAYS = 30;

/* The SQL every gate shares: true when this person needs no vetting, or every check is in and in date today. */
export const VETTED_SQL = `(not p.vetting_required or (select count(distinct c.kind) from (
    select distinct on (kind) kind, expires_on from surveyor_checks where person_key = p.surveyor_key order by kind, created_at desc, id desc) c
  where c.kind = any($2::text[]) and (c.expires_on is null or c.expires_on >= (now() at time zone 'Europe/London')::date)) = cardinality($2::text[]))`;

const plus = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);
const iso = (v) => (v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

/** One person's checks as of a day: each kind done, missing, expired or expiring soon, and whether they may be offered. */
export async function statusOf(key, required, today) {
  const rows = await query(`select distinct on (kind) kind, done_on, expires_on, reference, note, recorded_by, created_at
      from surveyor_checks where person_key = $1 order by kind, created_at desc, id desc`, [key]);
  const latest = new Map(rows.map((r) => [r.kind, r]));
  const checks = KINDS.map((kind) => {
    const r = latest.get(kind);
    const expires = r ? iso(r.expires_on) : null;
    const state = !r ? 'missing' : expires && expires < today ? 'expired' : expires && expires <= plus(today, SOON_DAYS) ? 'expiring' : 'done';
    return { kind, name: CHECKS[kind].name, state, doneOn: r ? iso(r.done_on) : null, expiresOn: expires, reference: r ? r.reference : null, by: r ? r.recorded_by : null };
  });
  const gaps = checks.filter((c) => c.state === 'missing' || c.state === 'expired');
  return { required: Boolean(required), vetted: !required || !gaps.length, checks, gaps: gaps.map((c) => c.kind), expiringSoon: checks.filter((c) => c.state === 'expiring').map((c) => c.kind) };
}

/** Checks a record before it is kept: { value } or { error }. */
export function validateCheck({ kind, done_on: doneOn, expires_on: expiresOn, reference, note }, today) {
  if (!KINDS.includes(kind)) return { error: `The check is one of ${KINDS.join(', ')}.` };
  const done = String(doneOn || today).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(done) || done > today) return { error: 'When it was done: a date, not in the future.' };
  const ends = expiresOn ? String(expiresOn).slice(0, 10) : null;
  if (ends && !/^\d{4}-\d{2}-\d{2}$/.test(ends)) return { error: 'When it runs out: a date.' };
  if (CHECKS[kind].expires && !ends) return { error: `${CHECKS[kind].name} runs out: give the date on the certificate.` };
  if (ends && ends < done) return { error: 'It cannot run out before it was done.' };
  const ref = String(reference || '').trim().slice(0, 300);
  if (!ref) return { error: 'Say where the evidence is kept (the certificate\'s number, the email it came in, the file\'s name).' };
  return { value: { kind, done, ends, ref, note: String(note || '').trim().slice(0, 500) || null } };
}

export async function recordCheck(key, v, by) {
  await query(`insert into surveyor_checks (person_key, kind, done_on, expires_on, reference, note, recorded_by) values ($1, $2, $3, $4, $5, $6, $7)`,
    [key, v.kind, v.done, v.ends, v.ref, v.note, by]);
}

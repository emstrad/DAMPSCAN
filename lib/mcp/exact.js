/**
 * Exact matching for anything that changes a card (the owner, 14 Dec 2026:
 * "Joe ME17 4NG" changed Joel Saldanha's card because Joe was close enough).
 * A change only goes to the card that is exactly the customer said: their
 * email, their phone, or their name at their postcode (the first name is
 * enough when the card holds only that, as the same-person rule has it).
 * Anything less is refused with the near matches, so the person picks.
 * Reading stays forgiving (lib/find-words.js); this is only for changes.
 */
import { query } from '../db.js';
import { findJobs } from './find-job.js';
import { findLeads } from '../lead-status.js';

const PC = /\b([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})\b/i;
const EMAIL = /[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+/;
const PHONE = /(?:\+?44|0)[\d\s()-]{9,16}\d/;

const tidyPc = (s) => String(s || '').replace(/\s+/g, '').toUpperCase();
const last10 = (s) => String(s || '').replace(/\D/g, '').slice(-10);
const tokens = (s) => String(s || '').toLowerCase().replace(/[^a-z' -]/g, ' ').split(/[\s-]+/).filter(Boolean);

/** What the words hold: an email, a phone, a full postcode and the name left over. */
export function parseWho(words) {
  let rest = String(words || '');
  const email = (rest.match(EMAIL) || [])[0];
  if (email) rest = rest.replace(email, ' ');
  const phone = (rest.match(PHONE) || [])[0];
  if (phone) rest = rest.replace(phone, ' ');
  const pc = rest.match(PC);
  if (pc) rest = rest.replace(pc[0], ' ');
  return {
    email: email ? email.toLowerCase() : null,
    phone: phone && last10(phone).length === 10 ? last10(phone) : null,
    postcode: pc ? tidyPc(pc[1] + pc[2]) : null,
    name: tokens(rest)
  };
}

/* The name said is the card's: the same first name, and every other word the same where both have them. */
export function nameFits(said, stored) {
  const card = tokens(stored);
  if (!said.length || !card.length || said[0] !== card[0]) return false;
  if (said.length === 1 || card.length === 1) return true;
  return said.join(' ') === card.join(' ');
}

export function isExact(row, who) {
  if (who.email && String(row.email || '').toLowerCase().trim() === who.email) return true;
  if (who.phone && last10(row.phone) === who.phone) return true;
  return Boolean(who.postcode && tidyPc(row.postcode) === who.postcode && nameFits(who.name, row.name));
}

const enough = (who) => Boolean(who.email || who.phone || (who.postcode && who.name.length));

/** Jobs that are exactly the customer said. */
export async function exactJobs(scope, words) {
  const who = parseWho(words);
  if (!enough(who)) return [];
  const rows = await query(
    `select j.id, j.site, j.status, j.job_date, j.date_set, coalesce(j.customer_name, l.first_name) as name,
            coalesce(j.customer_postcode, l.postcode) as postcode, coalesce(j.customer_phone, l.phone) as phone,
            coalesce(j.customer_email, l.email) as email
       from jobs j left join leads l on l.id = j.lead_id
      where j.site = any($1::text[])
        and (($2::text is not null and lower(coalesce(j.customer_email, l.email)) = $2)
          or ($3::text is not null and right(regexp_replace(coalesce(j.customer_phone, l.phone, ''), '\\D', '', 'g'), 10) = $3)
          or ($4::text is not null and upper(replace(coalesce(j.customer_postcode, l.postcode, ''), ' ', '')) = $4))
      order by j.created_at desc limit 40`,
    [scope.businesses, who.email, who.phone, who.postcode]);
  return rows.filter((r) => isExact(r, who));
}

/** Finished enquiries with no job yet that are exactly the customer said; an open one before a closed copy of them. */
export async function exactLeads(scope, words) {
  const who = parseWho(words);
  if (!enough(who)) return [];
  const rows = await query(
    `select l.id, l.site, l.first_name as name, l.postcode, l.phone, l.email, l.created_at, l.closed_at is null as open
       from leads l
      where l.site = any($1::text[]) and l.stage = 'complete' and not exists (select 1 from jobs j where j.lead_id = l.id)
        and (($2::text is not null and lower(l.email) = $2)
          or ($3::text is not null and right(regexp_replace(coalesce(l.phone, ''), '\\D', '', 'g'), 10) = $3)
          or ($4::text is not null and upper(replace(l.postcode, ' ', '')) = $4))
      order by l.created_at desc limit 40`,
    [scope.businesses, who.email, who.phone, who.postcode]);
  const hits = rows.filter((r) => isExact(r, who));
  const open = hits.filter((r) => r.open);
  return hits.length > 1 && open.length === 1 ? open : hits;
}

const when = (d) => (d ? new Date(d).toISOString().slice(0, 10) : null);
export const describe = (r, kind) => `${r.name || 'No name'}, ${r.postcode || 'no postcode'} (${kind === 'lead' ? 'enquiry' : r.status}${kind === 'job' && r.date_set !== false && r.job_date ? ` ${when(r.job_date)}` : ''})`;

/** Close but not exact: the cards the person may have meant, for the refusal. */
export async function nearMatches(scope, words) {
  const who = parseWho(words);
  const tries = [words, who.name.join(' '), who.postcode].filter(Boolean);
  const seen = new Map();
  for (const t of tries) {
    for (const j of await findJobs(scope, t)) if (!seen.has(`j${j.id}`)) seen.set(`j${j.id}`, { ref: `job:${j.id}`, kind: 'booked', name: j.name, postcode: j.postcode, stage: j.status, text: describe(j, 'job') });
    for (const l of await findLeads(scope, t)) if (!seen.has(`l${l.id}`)) seen.set(`l${l.id}`, { ref: `lead:${l.id}`, kind: 'enquiry', name: l.first_name, postcode: l.postcode, stage: l.status, text: describe({ name: l.first_name, postcode: l.postcode }, 'lead') });
    if (seen.size >= 5) break;
  }
  return [...seen.values()].slice(0, 5);
}

/** The refusal when nothing is exactly the customer said. */
export async function noExact(scope, words, what = 'customer') {
  const who = parseWho(words);
  const near = await nearMatches(scope, words);
  const need = enough(who) ? '' : ' To change a card, give their full name and postcode, or their email or phone.';
  const meant = near.length ? ` Did you mean ${near.map((n) => n.text).join('; ')}? Ask the person, then call again with that one\'s ref.` : '';
  return { ok: false, code: 'no_exact_match', error: `No ${what} matches "${String(words).trim()}" exactly. Nothing was changed.${need}${meant}`, near };
}

export function many(rows, kind) {
  return {
    ok: false, code: 'ambiguous',
    error: `More than one ${kind === 'lead' ? 'enquiry' : 'card'} matches exactly. Nothing was changed. Ask the person which one (${rows.map((r) => describe(r, kind)).join('; ')}), then call again with that one's ref.`,
    matches: rows.map((r) => ({ ref: `${kind === 'lead' ? 'lead' : 'job'}:${r.id}`, name: r.name, postcode: r.postcode, kind: kind === 'lead' ? 'enquiry' : 'booked', stage: kind === 'lead' ? (r.open ? 'open' : 'closed') : r.status, text: describe(r, kind) }))
  };
}

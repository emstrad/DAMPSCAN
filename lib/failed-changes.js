/**
 * A failed change ticks itself off once the very same change has gone through (the owner, 31 Dec 2026). Kept with
 * each failure from then on: the tool, whose card, and what was asked. Only the same tool, on the same customer,
 * with everything that decides the change the same (the day, the time, the surveyor, the amount) closes it; free
 * words may differ. In any doubt it stays for a person. Failures from before carry none of this and are left alone.
 */
import { query } from './db.js';

/* Words, not decisions: a second try is often said a little differently. */
const LOOSE = new Set(['said', 'note', 'text', 'body', 'subject', 'reason', 'why', 'message', 'how', 'address', 'town', 'force', 'site', 'business', 'attachments', 'agent_branch', 'agent_name', 'agent_email', 'agent_phone']);
const WHO = new Set(['id', 'ref', 'job', 'job_id', 'client_job_id', 'enquiry', 'lead_id', 'customer', 'name', 'customer_name', 'email', 'phone', 'postcode']);
/* Adding somebody is done once that person is there, whatever else was said. */
const ADDS = new Set(['add_enquiry']);

const flat = (v) => (typeof v === 'object' && v !== null ? JSON.stringify(v) : String(v)).toLowerCase().replace(/\s+/g, ' ').trim();
const tel = (v) => String(v || '').replace(/\D/g, '').replace(/^44/, '0');
const pc = (v) => String(v || '').replace(/\s/g, '').toLowerCase();

/** What is kept of a call: { tool, card, who, asks }. card: { kind, id } or null. */
export function changeOf(tool, args = {}, card = null) {
  const given = Object.entries(args).filter(([, v]) => v !== undefined && v !== null && v !== '');
  const get = (...ks) => { const f = given.find(([k]) => ks.includes(k)); return f ? f[1] : null; };
  return { tool, card: card ? `${card.kind}:${card.id}` : null,
    who: { name: flat(get('name', 'customer_name') || ''), email: flat(get('email') || ''), phone: tel(get('phone')), postcode: pc(get('postcode')), words: flat(get('ref', 'id', 'enquiry', 'job', 'job_id', 'customer') || '') },
    asks: Object.fromEntries(given.filter(([k]) => !LOOSE.has(k) && !WHO.has(k)).map(([k, v]) => [k, flat(v)])) };
}

function samePerson(a, b) {
  if (a.card && b.card) return a.card === b.card;
  const x = a.who, y = b.who;
  if (x.email && y.email) return x.email === y.email;
  if (x.phone && y.phone) return x.phone === y.phone;
  if (x.name && y.name) return x.name === y.name && Boolean(x.postcode) && x.postcode === y.postcode;
  return Boolean(x.words) && x.words === y.words;
}

/** Whether this change, now done, is the one that failed. */
export function sameChange(failed, done) {
  if (!failed || failed.tool !== done.tool || !samePerson(failed, done)) return false;
  return ADDS.has(failed.tool) || Object.entries(failed.asks).every(([k, v]) => done.asks[k] === v);
}

/** Ticks off the caller's failures that this change has now put right. Returns how many. */
export async function closeFailed(scope, change) {
  const open = await query("select id, tried from todos where source = 'failed' and done_at is null and tried is not null and tried->>'tool' = $1 and for_person_id is not distinct from $2", [change.tool, scope.personId ?? null]);
  const ids = open.filter((t) => sameChange(t.tried, change)).map((t) => t.id);
  if (ids.length) await query('update todos set done_at = now() where id = any($1::bigint[])', [ids]);
  return ids.length;
}

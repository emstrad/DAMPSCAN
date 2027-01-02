/**
 * One inbox list (the owner, 31 Dec 2026: 58 old copies buried the real jobs). The inbox sweep names everyone still
 * waiting for an email reply; they are kept here a person at a time, and the owners see one "Inbox" to-do, rewritten
 * each sweep, never another copy. Nobody drops off because a list was cut short: someone the sweep does not mention
 * stays, marked as such, until they are answered (an email or text from us since, on their card), their enquiry or
 * survey is closed, or the sweep says they are done. A sweep that failed or stopped part way changes nothing.
 */
import { query, queryOne } from './db.js';

const HEAD = 'Inbox: ';
const clean = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
const keyOf = (w) => (w.ref ? String(w.ref).toLowerCase().replace('enquiry:', 'lead:') : clean(w.who, 80).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim());
const REF = /^(lead|job):\d+$/;

/* Answered since, or closed: read from the card, never guessed. From 2027 only an email answers an email (lib/owed-reply.js). */
const SETTLE = `update inbox_waiting w set done_at = now(), done_why = x.why from (
    select w.id, case when coalesce(j.status, '') in ('cancelled', 'declined') or (j.id is null and l.closed_at is not null) then 'closed' else 'answered' end as why
      from inbox_waiting w
      left join jobs j on w.ref = 'job:' || j.id or (w.ref like 'lead:%' and j.lead_id = substring(w.ref from 6)::bigint)
      left join leads l on l.id = coalesce(j.lead_id, case when w.ref like 'lead:%' then substring(w.ref from 6)::bigint end)
     where w.done_at is null and w.ref is not null and (coalesce(j.status, '') in ('cancelled', 'declined') or (j.id is null and l.closed_at is not null)
       or exists (select 1 from jsonb_array_elements(coalesce(j.sched_log, '[]') || coalesce(l.sched_log, '[]')) e
            where ((e->>'dir' = 'out' and (e->>'how' = 'email' or (e->>'how' in ('text', 'whatsapp') and (e->>'at')::timestamptz < '2027-01-01'))) or (e->>'how' = 'note' and e->>'note' ~* '^already answered')) and (e->>'at')::timestamptz > coalesce(w.since, w.first_at)))
  ) x where x.id = w.id and w.done_at is null returning w.id`;

const days = (since, now) => { let n = 0; for (let d = new Date(since); d < now; d = new Date(d.getTime() + 86400000)) if (![0, 6].includes(d.getUTCDay())) n += 1; return n; };

/** The one to-do rewritten from who is still waiting; ticked once nobody is. Returns how many are waiting. */
export async function writeList(now = new Date()) {
  const rows = await query('select who, asks, next, chased, since, first_at, seen_at, seen_at < (select max(seen_at) from inbox_waiting) as old from inbox_waiting where done_at is null order by chased desc, coalesce(since, first_at), id');
  const line = (r, i) => `${i + 1}. ${r.who}${r.chased ? ', CHASED' : ''} (${days(r.since || r.first_at, now)} working day${days(r.since || r.first_at, now) === 1 ? '' : 's'})${r.asks ? `: ${r.asks}` : ''}${r.next ? ` Next: ${r.next}` : ''}${r.old ? ' (not checked in the last sweep)' : ''}`;
  const text = `${HEAD}${rows.length} waiting for an email reply\n${rows.map(line).join('\n')}`;
  const open = await queryOne("select id from todos where source = 'inbox' and done_at is null order by id desc limit 1");
  if (!rows.length) { if (open) await query('update todos set done_at = now() where id = $1', [open.id]); return 0; }
  if (open) await query('update todos set text = $2, created_at = now() where id = $1 and text <> $2', [open.id, text]);
  else await query("insert into todos (text, for_owners, set_by_name, source) values ($1, true, 'Inbox sweep', 'inbox')", [text]);
  return rows.length;
}

/** Anyone answered or closed since leaves the list (hourly, and after each sweep). */
export async function settleInbox() {
  const gone = await query(SETTLE);
  if (gone.length) await writeList();
  return gone.length;
}

/**
 * A finished sweep's list. waiting: [{ who, ref, asks, next, since, chased }], everyone it found waiting; answered: [who or ref].
 * Returns { waiting, kept, tidied }: kept are those it did not mention and nobody has answered.
 */
export async function saveInbox({ waiting = [], answered = [] }) {
  const at = new Date(), seen = [];
  for (const w of waiting.slice(0, 100)) {
    const who = clean(w.who, 80);
    if (!who) continue;
    const ref = REF.test(String(w.ref || '').replace('enquiry:', 'lead:')) ? String(w.ref).replace('enquiry:', 'lead:') : null, since = w.since && !Number.isNaN(Date.parse(w.since)) ? new Date(w.since) : null;
    /* First listed by name alone, now with their card: the same person, not a second one. */
    if (ref) await query('update inbox_waiting w set key = $1, ref = $1 where done_at is null and ref is null and key = $2 and not exists (select 1 from inbox_waiting o where o.done_at is null and o.key = $1)', [ref, keyOf({ who })]);
    const row = await queryOne(`insert into inbox_waiting (key, who, ref, asks, next, chased, since, seen_at) values ($1, $2, $3, $4, $5, $6, $7, $8)
        on conflict (key) where done_at is null do update set who = excluded.who, ref = coalesce(excluded.ref, inbox_waiting.ref), asks = excluded.asks, next = excluded.next, chased = excluded.chased,
          since = coalesce(least(excluded.since, inbox_waiting.since), excluded.since, inbox_waiting.since), seen_at = excluded.seen_at returning id`,
    [keyOf({ who, ref }), who, ref, clean(w.asks, 300) || null, clean(w.next, 200) || null, w.chased === true, since, at]);
    seen.push(Number(row.id));
  }
  const done = answered.map((a) => keyOf(REF.test(String(a)) ? { ref: a } : { who: a })).filter(Boolean);
  if (done.length) await query("update inbox_waiting set done_at = now(), done_why = 'the sweep said so' where done_at is null and key = any($1::text[])", [done]);
  await query(SETTLE);
  /* The copies each sweep used to add: done, never deleted, now that one full list stands in for them. */
  const old = await query("update todos set done_at = now() where done_at is null and source = 'assistant' and text ~* '^inbox sweep' returning id");
  const n = await writeList(at);
  const kept = await query('select who from inbox_waiting where done_at is null and not (id = any($1::bigint[])) order by id', [seen]);
  return { waiting: n, kept: kept.map((k) => k.who), tidied: old.length };
}

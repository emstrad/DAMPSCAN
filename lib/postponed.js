/**
 * A survey put off to a date unknown (the owner, 14 Dec 2026; the Postponed column, 18 Dec 2026).
 * Postponing takes it off the diary (date_set false), stamps postponed_at and puts it in the
 * Postponed column of the Scheduling board (sched_stage 'postponed', kept in step with
 * postponed_at by a trigger in schema.sql). Its old job_date stays, so every list that asks
 * "has the visit happened?" asks ON_DIARY first: a postponed survey is never owed money,
 * never chased for a deposit, never a report to write.
 *
 * It is quiet until its check-in date (jobs.postpone_check_on), which no filed email or
 * follow-up moves; with no check-in date we wait for them to get in touch.
 */
import { query, queryOne } from './db.js';
import { moneyOf } from './portal-view.js';
import { moneyCols } from './money-sql.js';
import { CONTACT, dayFor } from './next-contact.js';
import { londonToday } from './pipeline.js';

/** On the diary: a date set and not postponed. Every "the visit has happened" check starts here. */
export const ON_DIARY = (a = 'j') => `(${a}.date_set and ${a}.postponed_at is null)`;

const pounds = (p) => `£${(Number(p) / 100).toFixed(Number(p) % 100 ? 2 : 0)}`;

/** The deposit as it really stands: held (money still with us), refunded, or none paid. */
export function depositState(j) {
  const m = moneyOf(j);
  if (m.heldPence > 0) return { state: 'held', pence: m.heldPence, words: `${pounds(m.heldPence)} deposit held` };
  if (m.refundedPence > 0) return { state: 'refunded', pence: m.refundedPence, words: `deposit refunded ${pounds(m.refundedPence)}` };
  return { state: 'none', pence: 0, words: 'no deposit paid' };
}

/** The line in their history when it is postponed, true to the money. */
export function postponeNote(dep, checkOn) {
  const money = dep.state === 'held' ? `${dep.words[0].toUpperCase()}${dep.words.slice(1)} until they book again (a full refund if they cancel).`
    : dep.state === 'refunded' ? `Deposit already refunded (${pounds(dep.pence)}): nothing held.` : 'No deposit paid: nothing held.';
  return `Postponed, date unknown. ${money} ${checkOn ? `Check in ${checkOn}.` : 'Waiting for them to get in touch: no check-in.'}`;
}

/* A note saying not to chase them (Mina, 17 Dec 2026: "Wait for Mina to get in touch; do not chase"). */
const NO_CHASE = /\b(do not|don't|dont|no need to) chase\b|\bwait for (her|him|them|the customer|[a-z]+) to (get in touch|contact us|come back)\b/i;
export const saysNoChase = (text) => NO_CHASE.test(String(text || ''));

/** One survey's money columns plus its note, for working out the deposit and the chase. */
export async function postponeFacts(id) {
  return queryOne(`select j.id, j.note, ${moneyCols('j')} from jobs j where j.id = $1`, [id]);
}

/**
 * After a card refund: a tick the money no longer covers comes off (the deposit, paid in
 * full), with a line in their history, so no list counts a refunded deposit as held.
 */
export async function untickRefunded(id, by = 'Staff') {
  const j = await postponeFacts(id);
  if (!j) return null;
  const m = moneyOf(j);
  const offDeposit = j.deposit_paid_at && m.heldPence < m.depositPence;
  const offPaid = j.paid_at && m.heldPence < m.pricePence;
  if (!offDeposit && !offPaid) return null;
  const said = `${offDeposit ? 'Deposit' : 'Paid in full'} no longer ticked: ${pounds(m.refundedPence)} refunded, ${pounds(m.heldPence)} held.`;
  await query(`update jobs set deposit_paid_at = case when $2 then null else deposit_paid_at end, tick_deposit_pence = case when $2 then null else tick_deposit_pence end,
      paid_at = case when $3 then null else paid_at end, tick_paid_pence = case when $3 then null else tick_paid_pence end,
      sched_log = coalesce(sched_log, '[]'::jsonb) || $4::jsonb where id = $1`,
    [id, Boolean(offDeposit), Boolean(offPaid), JSON.stringify([{ at: new Date().toISOString(), by, how: 'note', note: said }])]);
  return said;
}

/** Why it was put off: the reason given, else the newest line of the card's note that speaks of it. */
export function postponeReason(j) {
  if (j.postpone_reason) return j.postpone_reason;
  const line = String(j.note || '').split('\n').reverse().find((l) => /postpon|on hold/i.test(l));
  return line ? line.replace(/^\d{1,2} [A-Z][a-z]{2}:\s*/, '').replace(/^Postponed:\s*/i, '').trim().slice(0, 200) || null : null;
}

/**
 * A contact logged on a postponed card. Their own email, call or text after it was put off brings
 * it back today (they wrote to us: never a chase). One of ours after it was put off is the check-in
 * done: the next one is the date chosen, else none (wait for them). Anything from before it was put
 * off (an inbox sweep filing late) changes nothing.
 */
export async function postponedContact(id, entry, next) {
  const j = await queryOne('select postponed_at from jobs where id = $1 and postponed_at is not null and not date_set', [id]);
  if (!j || !entry || !entry.at || Date.parse(entry.at) <= Date.parse(j.postponed_at)) return;
  let on;
  if (entry.dir === 'in' && CONTACT.includes(entry.how)) on = londonToday();
  else if (CONTACT.includes(entry.how)) on = next === undefined ? null : dayFor(next);
  else on = next === undefined ? undefined : dayFor(next);
  if (on === undefined) return;
  await query('update jobs set postpone_check_on = $2::date where id = $1', [id, on]);
}

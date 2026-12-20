/**
 * A survey company's Payouts tab (the owner, 20 Dec 2026: "like our Pay tab"): each surveyor's fees, what
 * is owed now, what is still coming and what went out, when and how (by Stripe or by hand). One place.
 *
 * A fee is owed once the customer has paid in full; with payouts on it goes by Stripe at that moment
 * (lib/payouts.js), so what stays owed is what Stripe could not send (paid by bank, no account set up,
 * refused), for the owners to pay by hand and mark paid here. A fee on a survey not yet paid in full is
 * coming. A cancelled survey drops out.
 */
import { query, queryOne } from './db.js';
import { sitesOf } from './survey-brands.js';
import { payoutsOn } from './payouts.js';

const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/** Every survey of the business with a surveyor's fee, and what has gone out against it. */
async function lines(business) {
  const rows = await query(`select j.id, j.customer_name, j.customer_postcode, j.job_date::text as day, j.paid_at, lower(j.surveyor) as person,
        j.surveyor_fee_pence::bigint as fee,
        coalesce(sum(t.pence) filter (where t.status = 'sent'), 0)::bigint as sent,
        coalesce(sum(t.pence) filter (where t.status = 'by_hand' and t.paid_at is not null), 0)::bigint as hand_paid,
        max(t.created_at) filter (where t.status = 'sent') as sent_at, max(t.paid_at) as hand_at,
        (array_agg(t.why order by t.created_at desc) filter (where t.status = 'by_hand' and t.paid_at is null))[1] as why
      from jobs j left join payout_transfers t on t.job_id = j.id and t.person = lower(j.surveyor)
      where j.site = any($1) and j.surveyor is not null and coalesce(j.surveyor_fee_pence, 0) > 0
        and j.status not in ('cancelled', 'declined', 'refunded') and j.date_set
      group by j.id order by j.job_date desc nulls last, j.id desc limit 500`, [sitesOf(business)]);
  return rows.map((r) => {
    const fee = Number(r.fee), out = Number(r.sent) + Number(r.hand_paid);
    const state = !r.paid_at ? 'coming' : out >= fee ? 'paid' : 'owed';
    return {
      jobId: Number(r.id), person: r.person, name: cap(r.person), day: r.day, fee, state,
      customer: String(r.customer_name || '').trim().split(/\s+/)[0], district: String(r.customer_postcode || '').split(' ')[0],
      owed: state === 'owed' ? fee - out : 0,
      paidAt: r.sent_at || r.hand_at, how: Number(r.sent) > 0 ? (Number(r.hand_paid) > 0 ? 'Stripe and by hand' : 'Stripe') : Number(r.hand_paid) > 0 ? 'By hand' : null,
      why: state === 'owed' ? r.why || (payoutsOn(business) ? 'Going out by Stripe' : 'Payouts are off: pay by hand') : null
    };
  });
}

/** The tab: a summary, then one row per surveyor with their statement, then the Stripe accounts. */
export async function payoutsView(business) {
  const [all, accounts] = await Promise.all([lines(business), query('select person, ready from payout_accounts order by person')]);
  const people = new Map();
  for (const l of all) {
    const p = people.get(l.person) || { person: l.person, name: l.name, owed: 0, coming: 0, paid: 0, lines: [] };
    if (l.state === 'owed') p.owed += l.owed;
    if (l.state === 'coming') p.coming += l.fee;
    if (l.state === 'paid') p.paid += l.fee;
    p.lines.push(l);
    people.set(l.person, p);
  }
  const ready = new Map(accounts.map((a) => [a.person, a.ready]));
  const list = [...people.values()].map((p) => ({ ...p, account: ready.has(p.person) ? (ready.get(p.person) ? 'ready' : 'started') : 'none' }));
  for (const a of accounts) if (!people.has(a.person)) list.push({ person: a.person, name: cap(a.person), owed: 0, coming: 0, paid: 0, lines: [], account: a.ready ? 'ready' : 'started' });
  return {
    on: payoutsOn(business),
    owed: list.reduce((t, p) => t + p.owed, 0), coming: list.reduce((t, p) => t + p.coming, 0),
    paidThisMonth: all.filter((l) => l.state === 'paid' && l.paidAt && new Date(l.paidAt) >= new Date(new Date().getFullYear(), new Date().getMonth(), 1))
      .reduce((t, l) => t + l.fee, 0),
    people: list.sort((a, b) => b.owed - a.owed || a.name.localeCompare(b.name))
  };
}

/** A fee paid by hand: marks what Stripe could not send as paid, or records it when nothing was tried. */
export async function markPaid({ jobId, person } = {}, business, by) {
  const who = String(person || '').toLowerCase();
  const j = await queryOne(`select id, surveyor_fee_pence, paid_at from jobs where id = $1 and lower(surveyor) = $2 and site = any($3)`, [Number(jobId) || 0, who, sitesOf(business)]);
  if (!j) return { error: 'No such survey for them.' };
  if (!j.paid_at) return { error: 'The customer has not paid in full yet.' };
  const open = await query(`update payout_transfers set paid_at = now(), paid_by = $3 where job_id = $1 and person = $2 and status = 'by_hand' and paid_at is null returning id`, [j.id, who, by]);
  if (!open.length) {
    const done = await queryOne(`select coalesce(sum(pence), 0)::bigint as out from payout_transfers where job_id = $1 and person = $2 and (status = 'sent' or paid_at is not null)`, [j.id, who]);
    const left = Number(j.surveyor_fee_pence) - Number(done.out);
    if (left <= 0) return { error: 'Already paid.' };
    await query(`insert into payout_transfers (job_id, person, pence, status, why, paid_at, paid_by) values ($1, $2, $3, 'by_hand', 'Paid by hand', now(), $4)`, [j.id, who, left, by]);
  }
  await query(`update jobs set sched_log = coalesce(sched_log, '[]'::jsonb) || $2::jsonb where id = $1`,
    [j.id, JSON.stringify([{ at: new Date().toISOString(), by, how: 'note', note: `${cap(who)}'s fee paid by hand.` }])]);
  return { ok: true };
}

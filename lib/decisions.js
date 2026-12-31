/**
 * For Scott and Tom (the owner, 31 Dec 2026: what do the two of them need to discuss): one short list of decisions only
 * they can make, their agenda for every meeting. Either of them, or an assistant, adds one; only an owner signed in to
 * the staff area says it is agreed, with what was agreed. Nothing is deleted: a slip is put back, never erased.
 */
import { query, queryOne } from './db.js';

const tidy = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
const out = (r) => ({ id: Number(r.id), what: r.what, why: r.why || null, by: r.added_by, at: r.added_at, agreed: r.agreed || null, agreedBy: r.agreed_by || null, agreedAt: r.agreed_at || null });

export async function decisions() {
  const [open, done] = await Promise.all([query('select * from owner_decisions where agreed_at is null order by added_at, id'), query('select * from owner_decisions where agreed_at is not null order by agreed_at desc limit 20')]);
  return { open: open.map(out), done: done.map(out) };
}

/** The same words already waiting are the same decision, not a second one. */
export async function addDecision({ what, why }, by) {
  const words = tidy(what, 300);
  if (words.length < 3) return { error: 'Say what needs deciding.' };
  const row = await queryOne(`insert into owner_decisions (what, why, added_by) values ($1, $2, $3) on conflict (lower(what)) where agreed_at is null do nothing returning id`, [words, tidy(why, 600) || null, by]);
  return { added: Boolean(row), said: row ? 'Added to Scott and Tom\'s list.' : 'Already on Scott and Tom\'s list.' };
}

export async function agreeDecision(id, agreed, by) {
  const row = await queryOne('update owner_decisions set agreed_at = now(), agreed_by = $2, agreed = $3 where id = $1 and agreed_at is null returning id', [Number(id) || 0, by, tidy(agreed, 600) || null]);
  return row ? { said: 'Agreed.' } : { error: 'That one is already agreed.' };
}

export async function reopenDecision(id) {
  const d = await queryOne('select what from owner_decisions where id = $1 and agreed_at is not null', [Number(id) || 0]);
  if (!d) return { error: 'That one is already on the list.' };
  if (await queryOne('select 1 from owner_decisions where agreed_at is null and lower(what) = lower($1)', [d.what])) return { error: 'The same decision is already on the list.' };
  await query('update owner_decisions set agreed_at = null, agreed_by = null, agreed = null where id = $1', [Number(id)]);
  return { said: 'Back on the list.' };
}

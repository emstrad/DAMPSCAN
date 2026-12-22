/**
 * Dot's limits and its pause switch (the owner, 21 Dec 2026). Dot signs in with the owners' code, so the connector
 * cannot tell Dot from an owner: through it, a cap can only go down and the switch only to paused. Lifting a pause or
 * raising a cap is done in Settings, signed in on the staff site, never through an assistant. Asking customers for
 * reviews is a switch of its own, off until the owners turn it on there (Tom's assistant asks for them today).
 */
import { query } from './db.js';
import { controls } from './outreach.js';

export const AUDIENCES = { agents: 'Estate and letting agents', surveyors: 'Surveyors', other: 'Other partners', buyers: 'Firms to buy' };
const MAX = 200;

/** { caps, paused, pausedWhy } as they stand, with what each audience is for. */
export async function readControls() {
  const c = await controls();
  return { ...c, audiences: Object.entries(AUDIENCES).map(([key, name]) => ({ key, name, cap: Number(c.caps[key]) || 0 })) };
}

/**
 * Saves new caps and the switch. safeOnly (through an assistant): a cap may only go down and the switch only to
 * paused; anything else is refused with why, and nothing is saved.
 */
export async function setControls({ caps, paused, why, reviewAsks }, by, { safeOnly = false } = {}) {
  const now = await controls();
  const next = { ...now.caps };
  for (const [k, v] of Object.entries(caps || {})) {
    if (!AUDIENCES[k]) return { error: `The limits are for ${Object.keys(AUDIENCES).join(', ')}.` };
    const n = Math.round(Number(v));
    if (!Number.isFinite(n) || n < 0 || n > MAX) return { error: `A limit is a whole number from 0 to ${MAX}.` };
    if (safeOnly && n > (Number(now.caps[k]) || 0)) return { error: `Only the owners raise a limit, in Settings. ${AUDIENCES[k]} stays at ${now.caps[k]} a day.` };
    next[k] = n;
  }
  if (paused === false && now.paused && safeOnly) return { error: 'Only the owners lift a pause, in Settings.' };
  if (reviewAsks === true && !now.reviewAsks && safeOnly) return { error: 'Only the owners switch review asking on, in Settings.' };
  const on = paused === undefined ? now.paused : Boolean(paused);
  await query(`insert into dot_controls (key, value, set_by, updated_at) values ('caps', $1::jsonb, $2, now())
      on conflict (key) do update set value = excluded.value, set_by = excluded.set_by, updated_at = now()`, [JSON.stringify(next), by]);
  await query(`insert into dot_controls (key, value, set_by, updated_at) values ('paused', $1::jsonb, $2, now())
      on conflict (key) do update set value = excluded.value, set_by = excluded.set_by, updated_at = now()`,
  [JSON.stringify({ on, why: on ? String(why || now.pausedWhy || '').trim().slice(0, 200) || null : null }), by]);
  if (reviewAsks !== undefined) {
    await query(`insert into dot_controls (key, value, set_by, updated_at) values ('review_asks', $1::jsonb, $2, now())
        on conflict (key) do update set value = excluded.value, set_by = excluded.set_by, updated_at = now()`, [JSON.stringify({ on: Boolean(reviewAsks) }), by]);
  }
  return { ok: true, ...(await readControls()) };
}

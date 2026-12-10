/**
 * What to check at the property (the owner, 10 Dec 2026): the points agreed
 * with the customer over email, kept on the survey so the surveyor has them on
 * the doorstep instead of reading back through every message. ChatGPT drafts
 * the list from the emails it already reads (set_site_checks, after the
 * person's yes); a manager can edit it on the card; the surveyor ticks each
 * one on site. Each extra booked adds its own standard line, so a survey with
 * a camera check says so even before anyone writes a list. Never shown to the
 * customer or the agent.
 *
 * jobs.site_checks: { items: [text], ticked: { text: { by, at } }, by, at }. The
 * emails often settle it before the booking, so an enquiry keeps one too
 * (leads.site_checks), carried onto the survey when it is booked (lib/lead-booked.js).
 */
import { query, queryOne } from './db.js';

const MAX_ITEMS = 20;
const MAX_LEN = 300;

/* The standard line each bookable extra adds (content/prices.js keys). */
export const EXTRA_LINES = {
  invasive: 'Invasive checks: only where agreed on the day, and with the owner\'s say so if they are not the customer',
  camera: 'Underfloor camera: the suspended floors, joists and the ventilation under them',
  cavity: 'Cavity bridging check: low on the damp cavity wall, up to three points',
  drone: 'Drone roof check: roof, chimneys, flashings, valleys and gutters, if it is safe and allowed to fly',
  'timber-localised': 'Timber: the accessible timbers in the rooms agreed',
  'timber-full': 'Timber: every accessible timber in the house, roof included'
};

/** Tidies a list as typed or sent: one point a line, no bullets, no repeats. */
export function cleanItems(input) {
  const lines = Array.isArray(input) ? input : String(input || '').split(/\r?\n/);
  const seen = new Set();
  const out = [];
  for (const raw of lines) {
    const t = String(raw || '').replace(/^\s*(?:[-*•]|\d+[.)])\s*/, '').replace(/\s+/g, ' ').trim().slice(0, MAX_LEN);
    const key = t.toLowerCase();
    if (!t || seen.has(key)) continue;
    seen.add(key); out.push(t);
    if (out.length >= MAX_ITEMS) break;
  }
  return out;
}

/** The list the card shows: what was written, then a line for each extra booked not already covered, each with its tick. */
export function checksView(stored, extras) {
  const s = stored && typeof stored === 'object' ? stored : {};
  const items = Array.isArray(s.items) ? s.items : [];
  const said = items.join(' ').toLowerCase();
  const fromExtras = (extras || []).map((k) => EXTRA_LINES[k]).filter((t) => t && !said.includes(t.split(':')[0].toLowerCase()));
  const ticked = s.ticked && typeof s.ticked === 'object' ? s.ticked : {};
  const list = [...items.map((t) => ({ text: t, extra: false })), ...fromExtras.map((t) => ({ text: t, extra: true }))]
    .map((c) => ({ ...c, done: Boolean(ticked[c.text]), doneBy: ticked[c.text] ? ticked[c.text].by : null }));
  if (!list.length) return null;
  return { items: list, by: s.by || null, at: s.at || null, left: list.filter((c) => !c.done).length };
}

const historyLine = (by, note) => `coalesce(sched_log, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('at', now(), 'by', ${by}, 'how', 'note', 'note', ${note}))`;

/**
 * Sets the whole list (managers, ChatGPT after a yes). Ticks on points kept
 * are kept; the list it replaced goes into the customer's history, so nothing
 * is lost. An empty list clears it.
 */
export async function setChecks(jobId, input, by = 'Staff', kind = 'job') {
  const table = kind === 'lead' ? 'leads' : 'jobs';
  const items = cleanItems(input);
  const j = await queryOne(`select id, site_checks from ${table} where id = $1`, [jobId]);
  if (!j) return { error: 'No such survey.' };
  const before = j.site_checks && Array.isArray(j.site_checks.items) ? j.site_checks.items : [];
  const oldTicks = (j.site_checks && j.site_checks.ticked) || {};
  /* Ticks on points kept stay, and so do those on the extras' own lines, which no edit touches. */
  const extraLines = Object.values(EXTRA_LINES);
  const ticked = Object.fromEntries(Object.entries(oldTicks).filter(([t]) => items.includes(t) || extraLines.includes(t)));
  const value = items.length ? { items, ticked, by, at: new Date().toISOString() } : null;
  const note = before.length
    ? `What to check changed. It was: ${before.join('; ')}`
    : `What to check set (${items.length} point${items.length === 1 ? '' : 's'}).`;
  await query(`update ${table} set site_checks = $2, sched_log = ${historyLine('$3::text', '$4::text')}, updated_at = now() where id = $1`,
    [jobId, value ? JSON.stringify(value) : null, by, note]);
  return { items };
}

/** Ticks or unticks one point (managers, or the survey's own surveyor on site). */
export async function tickCheck(jobId, text, done, by = 'Staff') {
  const j = await queryOne('select site_checks, extras from jobs where id = $1', [jobId]);
  if (!j) return { error: 'No such survey.' };
  const view = checksView(j.site_checks, j.extras);
  if (!view || !view.items.some((c) => c.text === text)) return { error: 'That point is not on the list.' };
  const s = j.site_checks && typeof j.site_checks === 'object' ? j.site_checks : { items: [] };
  const ticked = { ...(s.ticked || {}) };
  if (done) ticked[text] = { by, at: new Date().toISOString() }; else delete ticked[text];
  await query('update jobs set site_checks = $2 where id = $1', [jobId, JSON.stringify({ ...s, items: s.items || [], ticked })]);
  return { done: Boolean(done) };
}

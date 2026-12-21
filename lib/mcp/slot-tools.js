/**
 * Free mornings and afternoons for one surveyor (the owner, 14 Dec 2026:
 * dates offered in a reply came from earlier in the chat, not the diary).
 * The same engine as the website's picker and Scheduling (lib/web-booking.js,
 * lib/best-fit.js): their hours, booked surveys and holds, the real drive to
 * and from the customer's postcode, two days' notice.
 */
import { queryOne } from '../db.js';
import { dayTimes } from '../web-booking.js';
import { loadStaff, isActiveSurveyor, surveyorKeys, coveredPatches } from '../staff.js';
import { londonToday } from '../pipeline.js';
import { read, fail } from './shared.js';
import { patchOf, mayGo } from '../patches.js';
import { SURVEY_BRANDS, siteOfPatch, brandName } from '../survey-brands.js';

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const ok = (data) => ({ status: 200, data: { ok: true, ...data } });
const dayName = (d) => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

async function postcodeOf(scope, ref) {
  const m = /^(job|lead):(\d{1,9})$/.exec(String(ref || '').trim());
  if (!m) return null;
  const row = m[1] === 'job'
    ? await queryOne('select coalesce(j.customer_postcode, l.postcode) as pc, j.site from jobs j left join leads l on l.id = j.lead_id where j.id = $1', [Number(m[2])])
    : await queryOne('select postcode as pc, site from leads where id = $1', [Number(m[2])]);
  return row && scope.businesses.includes(row.site) ? { postcode: row.pc, site: row.site } : null;
}

async function freeSlots(scope, { surveyor, from, to, postcode, ref, minutes }) {
  const who = String(surveyor || '').toLowerCase().trim();
  await loadStaff();
  if (!isActiveSurveyor(who)) return fail(`Say whose diary: ${surveyorKeys().map((k) => k[0].toUpperCase() + k.slice(1)).join(', ')}.`);
  const today = londonToday();
  const start = ISO.test(String(from || '')) ? from : today;
  const end = ISO.test(String(to || '')) ? to : new Date(Date.parse(`${start}T12:00:00Z`) + 13 * 86400000).toISOString().slice(0, 10);
  const days = Math.ceil((Date.parse(`${end}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86400000) + 1;
  if (days < 1 || days > 90) return fail('from and to are within the next 90 days, as YYYY-MM-DD.');
  const card = await postcodeOf(scope, ref);
  const pc = String(postcode || (card && card.postcode) || '').trim();
  if (!pc) return fail('Give the customer\'s postcode (or their ref), so the drive to them is counted.');
  /* A survey company's own patch with no surveyor yet (BH until a Bournemouth surveyor has hours): no date to offer. */
  const patch = patchOf(pc);
  const site = card ? card.site : siteOfPatch(patch);
  if (patch && !coveredPatches().has(patch)) {
    const area = (SURVEY_BRANDS[siteOfPatch(patch)] || {}).label || patch;
    return ok({ surveyor: who[0].toUpperCase() + who.slice(1), postcode: pc.toUpperCase(), from: start, to: end, slots: [], nobody: true,
      tip: `Nobody covers ${area} yet: confirm by phone. Offer no dates.` });
  }
  if (site && !mayGo(who, pc, [site])) return fail(`${who[0].toUpperCase() + who.slice(1)} does not survey for ${brandName(site)}: its own surveyors only.`);
  const list = await dayTimes({ postcode: pc, site: card ? card.site : null, today, surveyor: who, days, minutes: Number(minutes) || null });
  const slots = list.filter((d) => d.date >= start && d.date <= end).map((d) => {
    const times = d.times.map((t) => t.time);
    const morning = times.filter((t) => t < '12:00');
    const afternoon = times.filter((t) => t >= '12:00');
    return { date: d.date, day: dayName(d.date), morning: morning.length ? morning : null, afternoon: afternoon.length ? afternoon : null };
  });
  return ok({ surveyor: who[0].toUpperCase() + who.slice(1), postcode: pc.toUpperCase(), from: start, to: end, slots,
    tip: slots.length ? 'Offer these days, mornings and afternoons as listed, never dates from memory. Each time is a start that fits the drive and their hours.' : 'No free time in that range: try further ahead or another surveyor.' });
}

export const SLOT_TOOLS = [
  read('free_slots', 'Free mornings and afternoons', 'One surveyor\'s free starts day by day between from and to (two weeks by default), split into mornings and afternoons, from their hours, booked surveys and holds and the real drive to the customer\'s postcode (postcode, or ref from any lookup). minutes: the survey\'s length on site when known. Use it for every date offered in a reply.',
    { surveyor: { type: 'string' }, from: { type: 'string', description: 'YYYY-MM-DD' }, to: { type: 'string', description: 'YYYY-MM-DD' }, postcode: { type: 'string' }, ref: { type: 'string' }, minutes: { type: 'integer' } }, freeSlots)
];

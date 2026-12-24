/**
 * The money board's race and records, from every payment received (lib/money-board.js):
 * each day of this month, today, this week and month, the best day, week and month before
 * them, how many days running money has come in, and this month against last to the same
 * day and only once last month was a whole month of the company's. Pure, for the tests.
 */
import { CUTOVER } from './pay-book.js';

const at = (d) => new Date(d + 'T12:00:00Z');
const iso = (d) => d.toISOString().slice(0, 10);
export const shift = (d, n) => iso(new Date(at(d).getTime() + n * 86400000));
/** The Monday of a day's week. */
export const monday = (d) => shift(d, -((at(d).getUTCDay() + 6) % 7));
const month = (d) => d.slice(0, 7);

export function boardStats(rows, today) {
  const days = new Map();
  for (const r of rows) days.set(r.day, (days.get(r.day) || 0) + r.pence);
  const by = (key) => { const out = new Map(); for (const [d, p] of days) out.set(key(d), (out.get(key(d)) || 0) + p); return out; };
  const weeks = by(monday), months = by(month);
  const best = (map, now) => [...map].filter(([k]) => k < now).reduce((b, [k, p]) => (p > (b ? b.pence : 0) ? { on: k, pence: p } : b), null);
  const upTo = (m, d) => [...days].filter(([k]) => month(k) === m && Number(k.slice(8)) <= d).reduce((t, [, p]) => t + p, 0);
  const lastMonth = month(shift(today.slice(0, 8) + '01', -1)), dayNo = Number(today.slice(8));
  const inOn = new Set(rows.filter((r) => r.pence > 0).map((r) => r.day));
  /* Today not done yet never breaks it. */
  let streak = 0;
  for (let d = inOn.has(today) ? today : shift(today, -1); inOn.has(d); d = shift(d, -1)) streak += 1;
  const mon = monday(today);
  return {
    days: Array.from({ length: dayNo }, (_, i) => Math.max(0, days.get(today.slice(0, 8) + String(i + 1).padStart(2, '0')) || 0)),
    today: days.get(today) || 0, week: weeks.get(mon) || 0, month: months.get(month(today)) || 0,
    weekDays: Array.from({ length: 5 }, (_, i) => Math.max(0, days.get(shift(mon, i)) || 0)), weekCount: rows.filter((r) => r.pence > 0 && r.day >= mon && r.day <= today).length,
    best: { day: best(days, today), week: best(weeks, mon), month: best(months, month(today)) },
    streak, race: lastMonth + '-01' >= CUTOVER ? { month: lastMonth, then: upTo(lastMonth, dayNo) } : null
  };
}

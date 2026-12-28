/**
 * Working days in England: weekdays that are not a bank holiday, worked out by
 * the rules rather than a list that runs out (Easter by the usual sum; a holiday
 * on a weekend moves to the next weekday). A one-off royal bank holiday is not
 * in the rules. Outreach also rests from Christmas Eve to New Year's Day.
 */
const at = (d) => new Date(d + 'T12:00:00Z');
const iso = (d) => d.toISOString().slice(0, 10);
export const shiftDay = (d, n) => iso(new Date(at(d).getTime() + n * 86400000));
const dow = (d) => at(d).getUTCDay();

function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30;
  const l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - (c % 4)) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), n = h + l - 7 * m + 114;
  return `${y}-${String(Math.floor(n / 31)).padStart(2, '0')}-${String((n % 31) + 1).padStart(2, '0')}`;
}
const kept = new Map();
export function bankHolidays(y) {
  if (kept.has(y)) return kept.get(y);
  const out = new Set(), e = easter(y);
  /* On a weekend it moves to the next weekday not already taken (Boxing Day after Christmas). */
  const add = (d) => { let x = d; while ([0, 6].includes(dow(x)) || out.has(x)) x = shiftDay(x, 1); out.add(x); };
  const monday = (d) => shiftDay(d, (8 - dow(d)) % 7);
  add(`${y}-01-01`); out.add(shiftDay(e, -2)); out.add(shiftDay(e, 1));
  out.add(monday(`${y}-05-01`)); out.add(monday(`${y}-05-25`)); out.add(monday(`${y}-08-25`));
  add(`${y}-12-25`); add(`${y}-12-26`);
  kept.set(y, out);
  return out;
}
export const isWorkingDay = (d) => ![0, 6].includes(dow(d)) && !bankHolidays(Number(d.slice(0, 4))).has(d);
/** The working day `n` after this one (1: the next). */
export function addWorkingDays(d, n) {
  let x = d;
  for (let left = n; left > 0;) { x = shiftDay(x, 1); if (isWorkingDay(x)) left -= 1; }
  return x;
}
export const londonDay = (now = new Date()) => new Date(now).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
/** That day at this hour on London's clock, as a moment. */
export function londonAt(d, hour) {
  const guess = new Date(`${d}T${String(hour).padStart(2, '0')}:00:00Z`);
  const shown = Number(guess.toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hourCycle: 'h23' }));
  return new Date(guess.getTime() - (shown - hour) * 3600000);
}
/** Outreach sends on this day: a working day outside the Christmas break. */
export const outreachDay = (d) => isWorkingDay(d) && !(d.slice(5) >= '12-24' || d.slice(5) <= '01-01');

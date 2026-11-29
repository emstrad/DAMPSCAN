/**
 * When customer texts may go (lib/texts.js): never 9pm to 9am (the owner,
 * 16 Nov 2026: 7am was too early, an antisocial hour); the survey-morning text
 * from 9, or at 8:15 for a survey starting 9:00 to 9:59, since by 9 the
 * surveyor is at the door. One starting before 9 has none: its booked text said when.
 */
export const QUIET = { from: 21, until: 9 };
export const MORNING_HOUR = 9;
export const EARLY_FROM = '08:15';
const londonHm = (d) => d.toLocaleTimeString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hour12: false });
export const isEarly = (now = new Date()) => { const hm = londonHm(now); return hm >= EARLY_FROM && hm < '09:00'; };
/* The hourly run can be late (GitHub's schedule slips), so any run from 9 until
   noon sends what 9 o'clock did not; the day is the key, so it is still once. */
export const MORNING_UNTIL = 12;

/* The every-minute call rests overnight (the owner, 29 Nov 2026: Neon bills the database's awake time, and
   it ran out the free plan's hours): from 9pm, when no text may go, until 8:15, when the early morning text can. */
export const NIGHT = { from: '21:00', until: EARLY_FROM };
const mins = (hm) => Number(hm.slice(0, 2)) * 60 + Number(hm.slice(3, 5));
export const isNight = (now = new Date()) => { const hm = londonHm(now); return hm >= NIGHT.from || hm < NIGHT.until; };
/** Whether the every-minute call is keeping up: seen in the last 15 minutes, or resting since 9pm. */
export function runnerOk(at, now = new Date()) {
  if (!at) return false;
  const since = (now.getTime() - new Date(at).getTime()) / 60000;
  if (since <= 15) return true;
  if (!isNight(now)) return false;
  const into = (mins(londonHm(now)) - mins(NIGHT.from) + 1440) % 1440;
  return since <= into + 15;
}

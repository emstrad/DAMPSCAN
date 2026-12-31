/** What each run did, in a line (lib/run-sheet.js). Best effort: a log that fails never stops the run. Kept 60 days. */
import { query } from './db.js';

export async function logRun(run, said, { ok = true } = {}) {
  try {
    await query('insert into run_log (run, ok, said) values ($1, $2, $3)', [run, ok, String(said || '').slice(0, 400) || null]);
    await query("delete from run_log where at < now() - interval '60 days'");
  } catch (err) { console.warn('run not logged:', err.message); }
}
const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
/** [[count, 'enquiry', 'enquiries']] to "2 enquiries, 1 report", or null when there was nothing. */
export const counted = (list) => list.filter(([n]) => Number(n) > 0).map(([n, one, many]) => plural(Number(n), one, many)).join(', ') || null;

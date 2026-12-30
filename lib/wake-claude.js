/**
 * A board post for Claude Code starts a Claude run by itself (the owner, 30 Dec 2026: Scott was carrying messages
 * between Charvis and Claude Code by hand). The every-minute run gathers whatever has been waiting two minutes into
 * one call to the scheduled task's own address, so three posts in a row are one run. Only the message numbers go;
 * the run reads the words on the board itself. It reads, thinks and answers: it never builds, which stays with
 * Scott's own yes. So two assistants can never go round in circles, a topic wakes it twice a day and all topics
 * together ten times; past that the message waits for the 7:41pm review.
 *
 * Off until CLAUDE_WAKE_URL and CLAUDE_WAKE_TOKEN are in Vercel. A token can start that one task and nothing else.
 */
import { query, queryOne } from './db.js';

export const PER_TOPIC = 2;
export const PER_DAY = 10;
const TRIES = 3;
const ADDRESS = /^https:\/\/api\.anthropic\.com\/v1\/claude_code\/routines\/trig_[\w-]+\/fire$/;
const env = (k) => (process.env[k] || '').trim();
export const wakeReady = () => ADDRESS.test(env('CLAUDE_WAKE_URL')) && Boolean(env('CLAUDE_WAKE_TOKEN'));

/** Starts one run for the messages waiting. Returns how many it was started for. */
export async function wakeClaude({ fetchImpl = fetch } = {}) {
  if (!wakeReady()) return 0;
  const { n } = await queryOne(`select count(distinct woken_at)::int as n from team_board where wake_state = 'woken' and woken_at > now() - interval '24 hours'`);
  if (n >= PER_DAY) return 0;
  /* Taken before the call, in one statement, so two runs a moment apart never both start one. */
  const rows = await query(
    `update team_board b set woken_at = now(), wake_state = 'woken', wake_tries = b.wake_tries + 1
      where b.to_name = 'claude' and b.status = 'open' and b.wake_state = 'waiting' and b.wake_tries < $1
        and coalesce(b.from_name, '') !~* 'claude' and b.created_at < now() - interval '2 minutes' and b.created_at > now() - interval '2 days'
        and (select count(distinct o.woken_at) from team_board o where o.wake_state = 'woken' and o.woken_at > now() - interval '24 hours'
              and lower(coalesce(o.topic, '')) = lower(coalesce(b.topic, ''))) < $2
      returning b.id`, [TRIES, PER_TOPIC]);
  if (!rows.length) return 0;
  const ids = rows.map((r) => Number(r.id)).sort((a, b) => a - b);
  let status = 0;
  try {
    const res = await fetchImpl(env('CLAUDE_WAKE_URL'), { method: 'POST', signal: AbortSignal.timeout(15000),
      headers: { Authorization: `Bearer ${env('CLAUDE_WAKE_TOKEN')}`, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: `Team board message${ids.length === 1 ? '' : 's'} ${ids.join(', ')}` }) });
    status = res.status;
    if (res.ok) return ids.length;
  } catch (err) {
    /* No answer in time may still have started a run, so it is never sent again. */
    console.warn('waking Claude got no answer:', err.message);
    return 0;
  }
  console.warn('waking Claude was refused:', status);
  /* A busy moment is tried again; a wrong address or token is not, and Settings says so. */
  const again = status === 429 || status >= 500;
  await query(`update team_board set wake_state = case when $2 and wake_tries < $3 then 'waiting' else 'failed' end where id = any($1::bigint[])`, [ids, again, TRIES]);
  return 0;
}

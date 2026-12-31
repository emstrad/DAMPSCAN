/**
 * What Charvis and Jarvis did (the owner, 31 Dec 2026): every change an assistant made in the last week, by day, from the
 * same record catch_up reads (lib/catch-up.js), each assistant by its own name. Beside it, the runs that did not go and
 * what is allowed to act by itself (lib/run-sheet.js). Read only, for Scott and Tom.
 */
import { query } from './db.js';
import { connections } from './assistant-signins.js';
import { digest } from './catch-up.js';
import { runSheet } from './run-sheet.js';

const DAY = 86400000, london = (at) => new Date(at).toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
const plain = (who) => String(who).replace(/^ChatGPT via (.+)$/, 'ChatGPT, $1\u2019s sign in');

export async function assistantsDid(scope, { now = new Date(), days = 7 } = {}) {
  const [named, live, got, sheet] = await Promise.all([
    query('select distinct agent_name as name from mcp_signins where agent_name is not null order by 1'), connections(scope),
    digest(scope, { since: new Date(now.getTime() - days * DAY), until: now, includeMine: true, perGroup: 400 }), runSheet(now)]);
  const names = new Set(named.map((n) => n.name)), today = london(now), who = new Map(live.filter((c) => c.name).map((c) => [c.name, { name: c.name, owner: c.owner || null, today: 0, items: [] }]));
  for (const i of got.groups.flatMap((g) => g.items)) {
    if (!names.has(i.who) && !/^ChatGPT via /.test(i.who)) continue;
    const key = plain(i.who); if (!who.has(key)) who.set(key, { name: key, owner: null, today: 0, items: [] });
    const w = who.get(key); if (london(i.at) === today) w.today += 1;
    w.items.push({ at: i.at, day: london(i.at), what: i.what, business: i.business });
  }
  const people = [...who.values()].map((w) => ({ ...w, items: w.items.sort((a, b) => b.at.localeCompare(a.at)) })).sort((a, b) => b.items.length - a.items.length || a.name.localeCompare(b.name));
  return { today, days, people, runs: { bad: sheet.bad, names: sheet.badNames }, switches: sheet.switches };
}

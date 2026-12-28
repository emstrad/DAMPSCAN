/**
 * Outreach on the Agents page (the owner, 28 Dec 2026: "color code the actual pill of the agent to quickly glance if
 * they need a call or not, because Tom can do that"): every agency we have emailed, each with one pill, those needing
 * Tom first; the agents we already work with who have never been asked, to ring first; every email with its words,
 * every reply and every call. One tap after a call says what happened, and what follows is always the same.
 */
import { query, queryOne } from './db.js';
import { record } from './audit.js';
import { ownsBusiness, businessOf } from './survey-brands.js';
import { addWorkingDays, londonDay } from './working-days.js';
import { plusDays, controls, sentToday, AUDIENCE } from './outreach.js';
import { makePartner } from './partners.js';
import { codeFor, linkFor } from './agent-referrals.js';
import { agentPageFor } from './agent-portal.js';

const AGENT_KINDS = Object.keys(AUDIENCE).filter((k) => AUDIENCE[k] === 'agents');
export const OUTCOMES = ['no_answer', 'spoke', 'call_back', 'yes', 'not_now', 'stop'];
const clean = (v, n = 600) => String(v || '').trim().slice(0, n);
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** One contact's pill: { key, date? }. Reply waiting beats a call, a call beats the next email. */
export function pillOf(c, today) {
  if (c.opted_out || ['opted out', 'bounced', 'wrong person'].includes(c.status)) return { key: 'stopped' };
  if (c.status === 'partner') return { key: 'partner' };
  if (c.reply_waiting) return { key: 'reply' };
  if (c.call_on && c.call_on <= today && c.tps !== 'listed') return { key: 'call', date: c.call_on, late: c.call_on < today };
  if (c.last_reply === 'not_now' && c.next_touch_on) return { key: 'later', date: c.next_touch_on };
  if (c.status === 'prospect') return { key: 'new' };
  const next = [c.next_touch_on && ['email', c.next_touch_on], c.call_on && c.tps !== 'listed' && ['call', c.call_on]].filter(Boolean).sort((a, b) => (a[1] < b[1] ? -1 : 1))[0];
  return next ? { key: 'next', what: next[0], date: next[1] } : { key: 'quiet' };
}
const ORDER = { reply: 0, call: 1, next: 2, later: 3, new: 4, quiet: 5, partner: 6, stopped: 7 };

export async function outreachBoard(sites, now = new Date()) {
  const today = londonDay(now);
  const rows = await query(`select c.*, c.call_on::text as call_on, c.next_touch_on::text as next_touch_on,
        (select e.outcome from outreach_events e where e.email = c.email and e.direction = 'received' order by e.at desc, e.id desc limit 1) as last_reply,
        exists (select 1 from outreach_events e where e.email = c.email and e.direction = 'received' and e.outcome in ('interested', 'meeting', 'partner_yes', 'other')
          and not exists (select 1 from outreach_events s where s.email = c.email and s.direction = 'sent' and s.at > e.at)
          and not exists (select 1 from outreach_calls k where k.email = c.email and k.at > e.at)) as reply_waiting,
        coalesce((select jsonb_agg(x order by x.at desc) from (select e.at, e.direction as dir, e.subject, e.outcome, e.body, e.by_name as by from outreach_events e where e.email = c.email
            union all select k.at, 'call', null, k.outcome, k.note, k.by_name from outreach_calls k where k.email = c.email) x), '[]'::jsonb) as log
       from outreach_contacts c where c.site = any($1::text[]) and c.kind = any($2::text[])
      order by c.last_contacted desc nulls last limit 600`, [sites, AGENT_KINDS]);
  const out = rows.map((c) => ({ key: `c:${c.email}`, email: c.email, name: c.name, agency: c.organisation || c.email.split('@')[1], town: c.town, role: c.role, phone: c.phone, line: c.line, site: c.site, touches: c.touches, tps: c.tps,
    agentId: c.partner_agent_id ? Number(c.partner_agent_id) : null, pill: pillOf(c, today), log: c.log }));
  out.sort((a, b) => ORDER[a.pill.key] - ORDER[b.pill.key] || String(a.pill.date || '9').localeCompare(String(b.pill.date || '9')) || a.agency.localeCompare(b.agency));
  /* Agents who have already used us and were never asked: Tom rings these before anybody cold. */
  const known = await query(`select a.id, a.name, a.branch, a.phone, a.email, a.site, a.ring_on::text as ring_on, a.ring_state,
        (select count(*)::int from jobs j left join leads l on l.id = j.lead_id where (j.estate_agent_id = a.id or l.referred_by = a.id) and j.status not in ('cancelled', 'declined')) as surveys,
        (select max(j.job_date)::text from jobs j left join leads l on l.id = j.lead_id where (j.estate_agent_id = a.id or l.referred_by = a.id) and j.date_set and j.status not in ('cancelled', 'declined')) as last,
        coalesce((select jsonb_agg(x order by x.at desc) from (select k.at, 'call' as dir, k.outcome, k.note as body, k.by_name as by from outreach_calls k where k.agent_id = a.id) x), '[]'::jsonb) as log
       from estate_agents a where a.site = any($1::text[]) and coalesce(a.ring_state, '') not in ('partner', 'stop') and a.name not ilike 'Estate agent (name not given)%'
        and not exists (select 1 from outreach_contacts c where c.partner_agent_id = a.id or lower(c.email) = lower(a.email))
      order by a.ring_on nulls first, 9 desc nulls last limit 200`, [sites]);
  const knows = known.filter((a) => a.surveys > 0).map((a) => ({ key: `a:${a.id}`, agency: a.name + (a.branch ? `, ${a.branch}` : ''), name: null, phone: a.phone, email: a.email, site: a.site, surveys: a.surveys, last: a.last, known: true,
    pill: a.ring_on ? (a.ring_on <= today ? { key: 'call', date: a.ring_on, late: a.ring_on < today } : { key: 'later', date: a.ring_on }) : { key: 'knows' }, log: a.log }));
  const caps = await controls(), sent = await sentToday(today);
  return { today, rows: out, known: knows, ring: ringCount(out, knows), sentToday: sent.audience.agents || 0, cap: Number(caps.caps.agents) || 0, paused: caps.paused, pausedWhy: caps.pausedWhy };
}
const ringCount = (rows, known) => [...rows, ...known].filter((r) => r.pill.key === 'call').length;

/** How many agents need a ring today, for What's next. */
export async function toRing(sites, now = new Date()) {
  const today = londonDay(now);
  const r = await queryOne(`select (select count(*)::int from outreach_contacts where site = any($1::text[]) and call_on <= $2::date and not opted_out and status not in ('partner', 'opted out', 'bounced', 'wrong person') and coalesce(tps, '') <> 'listed' and kind = any($3::text[]))
      + (select count(*)::int from estate_agents where site = any($1::text[]) and ring_on <= $2::date and coalesce(ring_state, '') not in ('partner', 'stop')) as n`, [sites, today, AGENT_KINDS]);
  return r.n;
}

const may = (scope, site) => ownsBusiness(scope, businessOf(site));

/** One call, and what follows from it. Returns { ok, links? } or { error }. */
export async function logCall(scope, key, { outcome, note, date }, now = new Date()) {
  if (!OUTCOMES.includes(outcome)) return { error: 'Say what happened.' };
  const [kind, id] = [String(key || '').slice(0, 1), String(key || '').slice(2)], today = londonDay(now), day = DATE.test(date || '') && date > today ? date : null;
  const cold = kind === 'c' ? await queryOne('select email, site, status, opted_out from outreach_contacts where email = $1', [id]) : null;
  const known = kind === 'a' ? await queryOne('select id, site, name, email from estate_agents where id = $1', [Number(id) || 0]) : null;
  const who = cold || known;
  if (!who || !may(scope, who.site)) return { error: 'not_found' };
  if (cold && cold.opted_out) return { error: 'They asked us to stop.' };
  await query('insert into outreach_calls (site, email, agent_id, outcome, note, by_name) values ($1, $2, $3, $4, $5, $6)', [who.site, cold ? cold.email : null, known ? known.id : null, outcome, clean(note) || null, scope.name || 'Owners']);
  await record({ scope, business: who.site, entity: 'outreach', entityId: known ? known.id : null, action: `call_${outcome}`, after: { who: cold ? cold.email : known.name, note: clean(note) || undefined } });
  /* No answer: tried again the next working day, twice, then left to the next email. */
  const misses = async () => (await query(`select outcome from outreach_calls where ${cold ? 'email = $1' : 'agent_id = $1'} order by id desc limit 3`, [cold ? cold.email : known.id])).filter((r, i, l) => l.slice(0, i + 1).every((x) => x.outcome === 'no_answer')).length;
  if (cold) {
    if (outcome === 'yes') { const p = await makePartner({ email: cold.email }); return p.error ? p : { ok: true, links: p }; }
    const set = { no_answer: async () => [`call_on = $2::date`, (await misses()) < 3 ? addWorkingDays(today, 1) : null],
      /* Emails still to come: they carry on. None left: back in two weeks, so nobody is lost. */
      spoke: () => ['call_on = case when next_touch_on is null then $2::date end', addWorkingDays(today, 10)],
      /* They want to hear from a person: the next email waits for it. */
      call_back: () => ['next_touch_on = null, call_on = $2::date', day || addWorkingDays(today, 1)],
      not_now: () => [`status = 'contacted', touches = 0, call_on = null, next_touch_on = $2::date`, day || plusDays(today, 90)],
      stop: () => [`opted_out = true, opted_out_at = now(), status = 'opted out', next_touch_on = null, call_on = $2::date`, null] }[outcome];
    const [sql, v] = await set();
    await query(`update outreach_contacts set ${sql} where email = $1`, [cold.email, v]);
    if (outcome === 'not_now') await query(`insert into outreach_events (email, direction, site, outcome, by_name) values ($1, 'received', $2, 'not_now', $3)`, [cold.email, cold.site, scope.name || 'Owners']);
    return { ok: true };
  }
  const on = { no_answer: (await misses()) < 3 ? addWorkingDays(today, 1) : plusDays(today, 30), spoke: plusDays(today, 90), call_back: day || addWorkingDays(today, 1), not_now: day || plusDays(today, 90), yes: null, stop: null }[outcome];
  await query('update estate_agents set ring_on = $2::date, ring_state = $3 where id = $1', [known.id, on, { yes: 'partner', stop: 'stop' }[outcome] || 'later']);
  /* A no on the phone is a no by email too. */
  if (outcome === 'stop' && known.email) await query(`insert into outreach_contacts (email, organisation, kind, site, status, opted_out, opted_out_at) values (lower($1), $2, 'estate agent', $3, 'opted out', true, now()) on conflict (email) do update set opted_out = true, opted_out_at = now(), status = 'opted out', next_touch_on = null, call_on = null`, [known.email, known.name, known.site]);
  return outcome === 'yes' ? { ok: true, links: { name: known.name, bookingLink: linkFor(known.site, await codeFor(known.id)), theirPage: await agentPageFor(known.id) } } : { ok: true };
}

/** Checked against the Telephone Preference Service lists before a cold call: a listed number is never rung. */
export async function setTps(scope, key, value) {
  const c = await queryOne('select email, site from outreach_contacts where email = $1', [String(key || '').slice(2)]);
  if (!c || !may(scope, c.site) || !['clear', 'listed'].includes(value)) return { error: 'not_found' };
  await query(`update outreach_contacts set tps = $2, call_on = case when $2 = 'listed' then null else call_on end where email = $1`, [c.email, value]);
  return { ok: true };
}

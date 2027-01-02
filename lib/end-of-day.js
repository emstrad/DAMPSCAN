/**
 * Today's enquiries, who has been contacted and who has each one (the owner,
 * 29 Dec 2026: "at 5pm every day give us both an update"). The same list on
 * What's next all day, to the assistants (todays_enquiries), and at 5pm as one
 * alert per survey business to its owners and managers, from the every-minute
 * run (the 17:00 run as its fallback), once a day whatever happens.
 *
 * Counted from 5pm yesterday, so one that came in last night is never lost;
 * anyone older still untouched joins for a fortnight. Contacted means a call,
 * email or text from us, never the automatic thanks.
 */
import { logRun } from './run-log.js';
import { query, queryOne } from './db.js';
import { notify } from './notify.js';
import { liveClaims, claimView } from './claims.js';
import { customer, areaOf } from './alert-words.js';
import { ownerNames } from './owner-names.js';
import { dueFollowUps } from './next-contact.js';
import { SURVEY_SITES, SURVEY_BUSINESSES, sitesOf } from './survey-brands.js';

const BOTS = ['Website', 'Inbox', 'Their page', 'Brain'];
/* The owners' shared code signs its contacts "Owners" or "Staff": here it is a person by name. */
const named = (by) => (['Owners', 'Staff'].includes(by) ? ownerNames().join(' and ') || by : by || null);
const OURS = (e) => ['call', 'email', 'text', 'whatsapp'].includes(e.how) && e.dir !== 'in' && !BOTS.includes(e.by || '');

export async function todaysEnquiries(sites, scope = null) {
  const damp = sites.filter((s) => SURVEY_SITES.includes(s));
  if (!damp.length) return { rows: [], contacted: 0, not: 0, booked: 0 };
  const [rows, live] = await Promise.all([query(
    `select l.id, l.site, l.first_name as name, l.postcode, l.phone, l.created_at, l.sched_stage, l.sched_log, j.id as job_id, j.sched_log as job_log,
            (select max(m.at) from mail_items m where (m.lead_id = l.id or m.job_id = j.id) and m.dir = 'out' and m.at > l.created_at) as mailed
       from leads l left join lateral (select id, sched_log from jobs where lead_id = l.id order by id limit 1) j on true
      where l.site = any($1::text[]) and l.stage = 'complete' and l.closed_at is null
        and (l.created_at >= (((now() at time zone 'Europe/London')::date - 1) + time '17:00') at time zone 'Europe/London'
          or (l.created_at > now() - interval '14 days' and j.id is null and coalesce(l.sched_stage, 'new') = 'new' and l.pencil_date is null))
      order by l.created_at limit 200`, [damp]), liveClaims()]);
  const start = await queryOne(`select ((((now() at time zone 'Europe/London')::date - 1) + time '17:00') at time zone 'Europe/London') as at`);
  const out = [];
  for (const r of rows) {
    const last = [...(r.sched_log || []), ...(r.job_log || [])].filter(OURS).sort((a, b) => String(b.at).localeCompare(String(a.at)))[0];
    const state = r.job_id ? 'booked' : last || r.mailed || ['contacted', 'waiting', 'cold'].includes(r.sched_stage) ? 'contacted' : 'not';
    /* An older one that turns out to have been answered is no news today. */
    if (state !== 'not' && new Date(r.created_at) < new Date(start.at)) continue;
    out.push({ leadId: Number(r.id), jobId: r.job_id ? Number(r.job_id) : null, site: r.site, name: r.name, postcode: r.postcode, phone: r.phone || null, at: r.created_at, state,
      contactedBy: last ? named(last.by) : null, how: last ? last.how : r.mailed && state === 'contacted' ? 'email' : null, contactedAt: last ? last.at : r.mailed || null,
      claim: claimView(live.of({ leadId: Number(r.id), jobId: r.job_id ? Number(r.job_id) : null }), scope) });
  }
  const n = (s) => out.filter((r) => r.state === s).length;
  out.sort((a, b) => (a.state === 'not' ? 0 : 1) - (b.state === 'not' ? 0 : 1) || new Date(a.at) - new Date(b.at));
  return { rows: out, contacted: n('contacted'), not: n('not'), booked: n('booked') };
}

/** The 5pm words: who is still waiting first, then how the rest stand. */
export function roundUpWords(t, followUps = 0) {
  const waiting = t.rows.filter((r) => r.state === 'not');
  const names = waiting.slice(0, 6).map((r) => customer(r.name, r.postcode) + (r.claim ? ` (${r.claim.by} has this)` : ''));
  const parts = [
    waiting.length ? `Not contacted: ${names.join('; ')}${waiting.length > 6 ? ` and ${waiting.length - 6} more` : ''}.` : t.rows.length ? 'Everyone has been contacted.' : 'No new enquiries today.',
    [t.contacted && `${t.contacted} contacted`, t.booked && `${t.booked} booked`].filter(Boolean).join(', '),
    followUps && `${followUps} to get back to`
  ].filter(Boolean);
  return parts.map((p) => (/\.$/.test(p) ? p : p + '.')).join(' ');
}

/* The run sheet's line: counts, never a name. */
const roundUpCounts = (t, due) => [t.contacted && `${t.contacted} contacted`, t.booked && `${t.booked} booked`, t.not && `${t.not} not contacted yet`, due && `${due} to get back to`].filter(Boolean).join(', ') || 'No new enquiries today';

const londonHour = () => Number(new Date().toLocaleString('en-GB', { timeZone: 'Europe/London', hour: '2-digit', hour12: false }));

/** Sends today's round-up from 5pm, once per survey business. A business with nothing at all is only told when it is the main one. */
export async function roundUp(hour = londonHour()) {
  if (hour < 17 || hour >= 21) return 0;
  let sent = 0;
  for (const [key, biz] of Object.entries(SURVEY_BUSINESSES)) {
    const mine = await queryOne(`insert into cron_beats (name, at) values ($1, now()) on conflict (name) do update set at = now()
        where (cron_beats.at at time zone 'Europe/London')::date < (now() at time zone 'Europe/London')::date returning name`, [`round_up_${key}`]);
    if (!mine) continue;
    const sites = sitesOf(key), t = await todaysEnquiries(sites);
    const listed = new Set(t.rows.map((r) => r.leadId));
    const due = (await dueFollowUps(sites)).filter((d) => !(d.kind === 'lead' && listed.has(Number(d.id)))).length;
    if (!t.rows.length && !due && !biz.main) continue;
    await notify({ business: sites[0], kind: 'round_up', tags: 'clipboard', priority: t.not ? 4 : 3, path: `/todo.html?area=${areaOf(sites[0])}#today`, title: `5pm round-up: ${biz.name}`, message: roundUpWords(t, due) });
    sent += 1;
    if (biz.main) await logRun('round_up', roundUpCounts(t, due));
  }
  return sent;
}

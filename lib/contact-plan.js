/**
 * How each customer is answered, and what comes next if they go quiet (the owner, 2 Jan 2027: "If they have emailed, we
 * need to respond by email first... if they haven't answered an email, then we WhatsApp"). People are answered the way
 * they came to us, so the full answer is always in writing where they asked; the next way is only ever a nudge:
 *
 *   emailed     email, then WhatsApp, then a call
 *   messaged    WhatsApp, then a call
 *   website     email the details, then WhatsApp, then a call (the automatic text has already gone)
 *   rang        a call, then WhatsApp, then email
 *
 * Two working days between each (lib/next-contact.js). Whoever answers on another way is carried on with there, since the
 * newest thing they sent decides. An email is answered only by an email or a call that was picked up (lib/owed-reply.js).
 */
import { query } from './db.js';
import { howOf, inward, owedReply, metSince, MACHINES } from './owed-reply.js';
import { SURVEY_BRANDS } from './survey-brands.js';

const LADDER = { email: ['email', 'whatsapp', 'call'], whatsapp: ['whatsapp', 'call'], form: ['email', 'whatsapp', 'call'], call: ['call', 'whatsapp', 'email'] };
const message = (h) => (h === 'text' ? 'whatsapp' : h);
const MOBILE = /^(?:\+?44|0)7\d{9}$/;
const iso = (v) => (v instanceof Date ? v.toISOString() : String(v));

/** The next way to try them: { way, emailed }, way null once every way has been tried. source: leads.source_path. */
export function nextWay(events, { source = null, phone = null, email = null } = {}) {
  const all = events.filter((e) => e && e.at && ['email', 'call', 'text', 'whatsapp'].includes(e.how)).sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  let from = -1; all.forEach((e, i) => { if (inward(e)) from = i; });
  const came = from >= 0 ? message(howOf(all[from])) : source === 'email' ? 'email' : source === 'phone' ? 'call' : 'form';
  const ours = all.slice(from + 1).filter((e) => !inward(e) && !MACHINES.includes(e.by) && !e.notReply), tried = new Set(ours.map((e) => message(howOf(e))));
  const tel = String(phone || '').replace(/[^\d+]/g, ''), can = { email: Boolean(email), whatsapp: MOBILE.test(tel), call: Boolean(tel) };
  return { came, way: LADDER[came].find((w) => can[w] && !tried.has(w)) || null, emailed: tried.has('email') };
}

/** That step in words, now it is due; and what it will be while it is not. */
export const wayWords = ({ way, emailed }) => (way === 'email' ? 'Email them the details' : way === 'whatsapp' ? (emailed ? 'WhatsApp them: have they seen our email?' : 'WhatsApp them') : way === 'call' ? 'Call them' : 'Nothing back any way we tried: move to Gone cold');
export const wayNext = ({ way }) => ({ email: 'Email them', whatsapp: 'WhatsApp them', call: 'Call them' }[way] || 'Last look');

/** Everything said with these cards, in one read: Map of "lead:1" or "job:2" to { name, site, events, owed, next }. */
export async function contactsOf(cards) {
  const ids = (kind) => cards.filter((c) => c.kind === kind).map((c) => Number(c.id)), leadIds = ids('lead'), jobIds = ids('job');
  const rows = cards.length ? await query(`select 'lead' as kind, l.id, l.id as lead_id, l.site, l.first_name as name, l.phone, l.email, l.source_path, l.sched_log, null::jsonb as more, null as status, null::boolean as date_set, null as job_date, null as job_time, null::timestamptz as report_ready_at, null::timestamptz as survey_sent_at
       from leads l where l.id = any($1::bigint[])
     union all select 'job', j.id, j.lead_id, j.site, coalesce(j.customer_name, l.first_name), coalesce(j.customer_phone, l.phone), coalesce(j.customer_email, l.email), l.source_path, j.sched_log, l.sched_log, j.status::text, j.date_set, j.job_date::text, j.job_time::text, j.report_ready_at, j.survey_sent_at
       from jobs j left join leads l on l.id = j.lead_id where j.id = any($2::bigint[])`, [leadIds, jobIds]) : [];
  const leads = rows.map((r) => Number(r.lead_id)).filter(Boolean);
  const mails = rows.length ? await query('select job_id, lead_id, at, dir, subject, left(body, 4000) as body from mail_items where job_id = any($1::bigint[]) or lead_id = any($2::bigint[])', [jobIds, leads]) : [];
  return new Map(rows.map((r) => {
    const read = mails.filter((m) => (r.kind === 'job' && Number(m.job_id) === Number(r.id)) || (r.lead_id && Number(m.lead_id) === Number(r.lead_id))).map((m) => ({ how: 'email', at: iso(m.at), dir: m.dir, subject: m.subject, body: m.body, by: null }));
    const events = [...(r.sched_log || []), ...(r.more || []), ...read].filter(Boolean);
    return [`${r.kind}:${r.id}`, { name: r.name, site: r.site, events, owed: owedReply(events, r.kind === 'job' ? metSince(r) : 0), next: nextWay(events, { source: r.source_path, phone: r.phone, email: r.email }) }];
  }));
}
export const contactOf = async (card) => (await contactsOf([card])).get(`${card.kind}:${card.id}`) || null;

/** Whether an email of theirs still waits for its own answer: what to say to an assistant about to message them, or null. */
export const emailFirst = (c) => (c && c.owed && c.owed.how === 'email' ? `Email first: they emailed on ${new Date(c.owed.last).toLocaleDateString('en-GB', { timeZone: 'Europe/London', weekday: 'short', day: 'numeric', month: 'short' })} and have had no answer by email. They get the full answer there (Charvis, through check_reply); WhatsApp is for two working days after it, if they go quiet.` : null);

/** The nudge itself, ready to send after our email: never a price, a date or anything new. */
export function nudgeWords(c) {
  const ours = c.events.filter((e) => e.how === 'email' && !inward(e)).sort((a, b) => Date.parse(b.at) - Date.parse(a.at))[0];
  if (!ours || c.next.came === 'whatsapp') return null;
  const first = String(c.name || '').trim().split(/\s+/)[0], body = String(ours.body || ''), price = /£\s?\d/.test(body), link = /\/b\//.test(body);
  const what = price && link ? 'We\u2019ve emailed your quote and booking link' : price ? 'We\u2019ve emailed your quote' : 'We\u2019ve replied to your email';
  return `Hi${first ? ` ${first}` : ''}, it\u2019s ${SURVEY_BRANDS[c.site].name}. ${what}. If you can\u2019t see it, have a look in your junk folder. Any questions, just reply here.`;
}

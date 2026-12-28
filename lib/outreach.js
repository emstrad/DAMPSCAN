/**
 * The outreach engine's rules (Dot's W4 to W6, the owner, 21 Dec 2026: "estate agent outreach to 2 a day"; customer
 * enquiries are never limited and never pass through here). Every outreach email any Dot sends from any mailbox is
 * checked here first and counted, so the limits hold whichever assistant or mailbox sends:
 *
 *   the pause switch (the owners'), stops every outreach email at once;
 *   a cap a day per audience, across every mailbox (agents 2, surveyors 10, other partners 5, firms to buy 0);
 *   each mailbox's own warm-up (10 a day in its first week, 10 more each week, up to its cap) and its auto-pause
 *   when too much bounces (3 or more in 7 days and over 5% of what it sent);
 *   weekdays 8am to 6pm London only; three touches at most, four then seven days apart;
 *   never an opted-out address, a firm that asked us to stop, or one of our own customers;
 *   one brand per firm: a firm another brand wrote to in the last 180 days is left to that brand.
 */
import { query, queryOne } from './db.js';
import { addWorkingDays, outreachDay } from './working-days.js';
import { freeSlots } from './availability.js';
import { siblingsOf } from './survey-brands.js';

/* Free mail is one person's own: never a whole firm. */
export const FREE = new Set(['gmail.com', 'googlemail.com', 'hotmail.com', 'hotmail.co.uk', 'outlook.com', 'live.co.uk', 'live.com', 'yahoo.com', 'yahoo.co.uk', 'icloud.com', 'me.com', 'aol.com', 'btinternet.com', 'sky.com', 'virginmedia.com', 'talktalk.net', 'protonmail.com', 'proton.me']);
export const KINDS = ['estate agent', 'broker', 'conveyancer', 'surveyor', 'letting agent', 'landlord', 'housing', 'valuer', 'firm to buy', 'other'];
export const AUDIENCE = { 'estate agent': 'agents', 'letting agent': 'agents', surveyor: 'surveyors', 'firm to buy': 'buyers' };
export const audienceOf = (kind) => AUDIENCE[kind] || 'other';
export const domainOf = (e) => String(e || '').split('@')[1] || '';
export const GAPS = [4, 7];
export const MAX_TOUCHES = 3;

/** London's date and hour now, and whether it is a weekday working hour. */
export function londonNow(now = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', weekday: 'short', hourCycle: 'h23' })
    .formatToParts(now).map((x) => [x.type, x.value]));
  const hour = Number(p.hour);
  /* OUTREACH_HOURS=off only in tests, as SMS_QUIET_HOURS is for the texts. */
  const any = process.env.OUTREACH_HOURS === 'off';
  const date = `${p.year}-${p.month}-${p.day}`;
  /* Never at a weekend, on a bank holiday or from Christmas Eve to New Year's Day (the owner, 28 Dec 2026). */
  return { date, hour, working: any || (outreachDay(date) && hour >= 8 && hour < 18) };
}
export const plusDays = (d, n) => new Date(Date.parse(d + 'T12:00:00Z') + n * 86400000).toISOString().slice(0, 10);

/** A mailbox's limit today: warming up from 10 a day, 10 more each week, never past its own cap. */
export function warmCap(startedOn, cap, today) {
  const weeks = Math.max(0, Math.floor((Date.parse(today) - Date.parse(String(startedOn).slice(0, 10))) / (7 * 86400000)));
  return Math.min(Number(cap) || 40, 10 + 10 * weeks);
}

export async function controls() {
  const rows = await query('select key, value from dot_controls');
  const by = Object.fromEntries(rows.map((r) => [r.key, r.value]));
  return { caps: { agents: 2, surveyors: 10, other: 5, buyers: 0, ...(by.caps || {}) }, paused: Boolean(by.paused && by.paused.on), pausedWhy: (by.paused && by.paused.why) || null,
    reviewAsks: Boolean(by.review_asks && by.review_asks.on) };
}

/** Sent today (London) per audience, and per mailbox. */
export async function sentToday(today) {
  const rows = await query(`select coalesce(kind, '') as kind, coalesce(mailbox, '') as mailbox, count(*)::int as n from outreach_events
      where direction = 'sent' and (at at time zone 'Europe/London')::date = $1::date group by 1, 2`, [today]);
  const audience = {}, mailbox = {};
  for (const r of rows) { const a = audienceOf(r.kind); audience[a] = (audience[a] || 0) + r.n; if (r.mailbox) mailbox[r.mailbox] = (mailbox[r.mailbox] || 0) + r.n; }
  return { audience, mailbox };
}

/** Pauses a mailbox that bounces too much; says why, or null. */
export async function bounceCheck(address) {
  if (!address) return null;
  const r = await queryOne(`select count(*) filter (where direction = 'sent')::int as sent,
      count(*) filter (where direction = 'received' and outcome = 'bounce')::int as bounced
      from outreach_events where mailbox = $1 and at > now() - interval '7 days'`, [address]);
  if (!r || r.bounced < 3 || r.bounced <= r.sent * 0.05) return null;
  const why = `${r.bounced} bounces from ${r.sent} sent in 7 days`;
  await query(`update outreach_mailboxes set paused = true, paused_reason = $2, paused_at = now() where address = $1 and not paused`, [address, why]);
  return why;
}

/* A sole trader or an ordinary partnership is a person in law (PECR): never emailed unless they agreed (the owner, 28
   Dec 2026). A free mail address is one too, but for the surveyors we write to about working with us. */
export const BUSINESS_TYPES = ['company', 'llp', 'sole trader', 'partnership'];
export function needsAgreement({ email, kind, businessType, agreed }) {
  if (agreed) return false;
  return ['sole trader', 'partnership'].includes(businessType) || (FREE.has(domainOf(email)) && kind !== 'surveyor');
}

/** Why this address may not be written to now, or null. */
export async function blockedFor(email, site) {
  const c = await queryOne('select opted_out, status, touches, next_touch_on, site, kind, business_type, agreed from outreach_contacts where email = $1', [email]);
  if (c && c.opted_out) return 'opted out, for good';
  if (c && c.status === 'bounced') return 'bounced: the address does not work';
  if (c && needsAgreement({ email, kind: c.kind, businessType: c.business_type, agreed: c.agreed })) return 'a sole trader or partnership: only if they agreed to emails';
  if (await queryOne('select 1 as x from outreach_domains where domain = $1', [domainOf(email)])) return `everyone at ${domainOf(email)} asked us to stop`;
  if (await queryOne('select 1 as x from leads where lower(email) = $1 union all select 1 from jobs where lower(customer_email) = $1 limit 1', [email])) return 'one of our customers: never a sales email';
  if (c && c.touches >= MAX_TOUCHES && c.status === 'contacted') return `already had ${MAX_TOUCHES} emails with no reply`;
  if (!FREE.has(domainOf(email)) && site) {
    const other = await queryOne(`select e.site from outreach_events e where e.direction = 'sent' and split_part(e.email, '@', 2) = $1 and e.site is not null and e.site <> $2
        and e.at > now() - interval '180 days' limit 1`, [domainOf(email), site]);
    if (other) return 'another of our brands is already talking to this firm';
  }
  return null;
}

const BEHIND = 5;
/**
 * A first email to a new agent waits while we could not look after them (the owner, 28 Dec 2026): Tom behind on his
 * calls, or nobody with a free time in the next week. Follow-ups still go. One person at a branch at a time.
 */
export async function holdNewAgents(site, today) {
  if (process.env.OUTREACH_HOURS === 'off') return null;
  const late = await queryOne(`select count(*)::int as n from outreach_contacts where site = $1 and call_on < $2::date and not opted_out and coalesce(tps, '') <> 'listed'`, [site, today]);
  if (late.n >= BEHIND) return `Tom has ${late.n} calls to catch up on: new agents wait until they are made.`;
  if (!(await freeSlots({ today, days: 6, sites: siblingsOf(site) })).length) return 'Nobody has a free time in the next week: new agents wait until there is one.';
  return null;
}
export async function sameBranch(email) {
  if (FREE.has(domainOf(email))) return null;
  const c = await queryOne(`select b.email from outreach_contacts b left join outreach_contacts me on me.email = $1 where split_part(b.email, '@', 2) = $2 and b.email <> $1 and b.status in ('contacted', 'interested') and not b.opted_out
      and (b.next_touch_on is not null or b.call_on is not null) and (me.town is null or b.town is null or lower(me.town) = lower(b.town)) limit 1`, [email, domainOf(email)]);
  return c ? `${c.email} at the same branch is being written to: one person at a time` : null;
}

/**
 * The gate every outreach email passes before it is sent: { ok, left } or { error }. Nothing is counted until
 * recordSent, so a refused or abandoned send takes nothing from today's limits.
 */
export async function maySend({ email, kind, mailbox, site }, now = new Date()) {
  const t = londonNow(now);
  const c = await controls();
  if (c.paused) return { error: `Outreach is paused by the owners${c.pausedWhy ? `: ${c.pausedWhy}` : ''}.` };
  if (!t.working) return { error: 'Outreach goes on weekdays, 8am to 6pm London time. It waits.' };
  const audience = audienceOf(kind);
  const counts = await sentToday(t.date);
  const cap = Number(c.caps[audience]) || 0;
  const used = counts.audience[audience] || 0;
  if (used >= cap) return { error: cap ? `Today's ${audience} outreach is done: ${cap} a day.` : `No ${audience} outreach: that is for the owners.` };
  let box = null;
  if (mailbox) {
    box = await queryOne('select address, site, started_on, daily_cap, paused, paused_reason from outreach_mailboxes where address = $1', [mailbox]);
    if (!box) return { error: `Register ${mailbox} first (outreach_mailbox).` };
    if (box.paused) return { error: `${mailbox} is paused: ${box.paused_reason || 'by the owners'}.` };
    if ((counts.mailbox[mailbox] || 0) >= warmCap(box.started_on, box.daily_cap, t.date)) return { error: `${mailbox} has sent its ${warmCap(box.started_on, box.daily_cap, t.date)} for today while it warms up.` };
  }
  if (needsAgreement({ email, kind, agreed: Boolean(await queryOne('select 1 as x from outreach_contacts where email = $1 and agreed', [email])) })) return { error: `Not ${email}: a personal address, only if they agreed to emails.` };
  const why = await blockedFor(email, site || (box && box.site));
  if (why) return { error: `Not ${email}: ${why}.` };
  const from = site || (box && box.site) || null;
  if (audience === 'agents') {
    const seen = await queryOne('select touches from outreach_contacts where email = $1', [email]);
    if (!seen || !seen.touches) {
      const wait = (await sameBranch(email)) || (from ? await holdNewAgents(from, t.date) : null);
      if (wait) return { error: `Not ${email} yet: ${wait}` };
    }
  }
  return { ok: true, left: cap - used - 1, site: from };
}

/** Counts a send: the event, the contact's touch and when the next one is due. */
export async function recordSent({ email, kind, town, site, mailbox, subject, words, variant, experimentId, by }, now = new Date()) {
  const today = londonNow(now).date;
  const r = await queryOne(`insert into outreach_contacts (email, kind, town, site, mailbox, status, touches, first_contacted, last_contacted, contacts)
      values ($1, $2, $3, $4, $5, 'contacted', 1, now(), now(), 1)
      on conflict (email) do update set status = 'contacted', touches = outreach_contacts.touches + 1, last_contacted = now(), contacts = outreach_contacts.contacts + 1,
        first_contacted = coalesce(outreach_contacts.first_contacted, now()), kind = coalesce(outreach_contacts.kind, excluded.kind), town = coalesce(outreach_contacts.town, excluded.town),
        site = coalesce(outreach_contacts.site, excluded.site), mailbox = coalesce(excluded.mailbox, outreach_contacts.mailbox)
      returning touches`, [email, kind || null, town || null, site || null, mailbox || null]);
  const gap = GAPS[r.touches - 1];
  /* Tom rings two working days after the first email, and once more after the second (the owner, 28 Dec 2026): agents only,
     never a number on the Telephone Preference Service lists. */
  const ring = audienceOf(kind) === 'agents' ? [2, 3][r.touches - 1] : null;
  await query(`update outreach_contacts set next_touch_on = $2, call_on = case when tps = 'listed' then null else $3::date end where email = $1`, [email, gap ? plusDays(today, gap) : null, ring ? addWorkingDays(today, ring) : null]);
  await query(`insert into outreach_events (email, direction, site, subject, by_name, mailbox, experiment_id, variant, kind, town, body) values ($1, 'sent', $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [email, site || null, subject || null, by || null, mailbox || null, experimentId || null, variant || null, kind || null, town || null, words ? String(words).slice(0, 6000) : null]);
  return { touches: r.touches, nextTouchOn: gap ? plusDays(today, gap) : null };
}

/**
 * The team space (the owner, 21 Dec 2026: "me, Tom, Dot, and you into an interconnected space"): one board where
 * Scott, Tom, each Dot and Claude Code post, pick up and close work, and the outreach record every Dot keeps while
 * it contacts businesses from its own email connectors. Sending needs no build here; what must live in one place is
 * who was contacted and who said stop, so no assistant or mailbox ever writes to someone who opted out, and nobody
 * who is our customer gets a sales email. Owners only (Scott's code, Tom): surveyors never see either.
 */
import { query, queryOne } from '../db.js';
import { read, write, fail } from './shared.js';
import { isOwner } from './brain-docs-tools.js';
import { KINDS, FREE } from '../outreach.js';
import { sendOne } from './outreach-tools.js';

const ok = (data) => ({ status: 200, data: { ok: true, ...data } });
const deny = () => fail('The team space is for Scott, Tom, their assistants and Claude Code.');
const clean = (v, n) => String(v || '').trim().slice(0, n);
const emailOf = (v) => String(v || '').trim().toLowerCase();
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const domainOf = (e) => e.split('@')[1] || '';
export const WHO = ['all', 'scott', 'tom', 'dot', 'claude'];
export { KINDS };

async function post(scope, { to = 'all', topic, message, as }) {
  if (!isOwner(scope)) return deny();
  const words = clean(message, 4000);
  if (!words) return fail('Say what the message is.');
  const row = await queryOne('insert into team_board (from_name, to_name, topic, message) values ($1, $2, $3, $4) returning id',
    [clean(as, 40) || scope.agentName || scope.name || 'Owners', WHO.includes(to) ? to : 'all', clean(topic, 120) || null, words]);
  return ok({ id: Number(row.id), said: `Posted to ${WHO.includes(to) ? to : 'all'}.` });
}

async function board(scope, { for: who, status } = {}) {
  if (!isOwner(scope)) return deny();
  const rows = await query(
    `select id, created_at, from_name, to_name, topic, message, status, picked_by, note, updated_at from team_board
      where ($1::text is null or to_name in ($1, 'all')) and ($2::text is null or status = $2)
      order by case status when 'open' then 0 when 'picked up' then 1 else 2 end, created_at desc limit 100`,
    [WHO.includes(who) && who !== 'all' ? who : null, ['open', 'picked up', 'done'].includes(status) ? status : null]);
  return ok({ board: rows.map((r) => ({ id: Number(r.id), at: r.created_at, from: r.from_name, to: r.to_name, topic: r.topic, message: r.message,
    status: r.status, pickedBy: r.picked_by, note: r.note, updatedAt: r.updated_at })) });
}

async function update(scope, { id, status, note, as }) {
  if (!isOwner(scope)) return deny();
  if (!['picked up', 'done', 'open'].includes(status)) return fail('status is picked up, done or open.');
  const me = clean(as, 40) || scope.agentName || scope.name || 'Owners';
  /* A claim holds for 24 hours, so two assistants never work the same thing; after that anyone may take it. */
  const held = await queryOne(`select picked_by from team_board where id = $1 and status = 'picked up' and picked_by is not null
      and picked_by <> $2 and updated_at > now() - interval '24 hours'`, [Number(id), me]);
  if (held && status === 'picked up') return fail(`${held.picked_by} picked this up in the last 24 hours. Leave it, or post to them.`);
  const row = await queryOne(`update team_board set status = $2, note = coalesce($3, note), picked_by = case when $2 = 'open' then null else coalesce(picked_by, $4) end,
      updated_at = now() where id = $1 returning id`, [Number(id), status, clean(note, 2000) || null, me]);
  return row ? ok({ said: `Message ${row.id} is ${status}.` }) : fail('No message with that id.');
}

/** Whether we may write to this address: not opted out, and not one of our own customers. */
async function check(scope, { emails = [] }) {
  if (!isOwner(scope)) return deny();
  const list = [...new Set((Array.isArray(emails) ? emails : [emails]).map(emailOf).filter(Boolean))].slice(0, 200);
  if (!list.length) return ok({ results: [], tip: 'Give one or more email addresses.' });
  const [known, customers, blocked] = await Promise.all([
    query('select email, opted_out, last_contacted, contacts, site, kind from outreach_contacts where email = any($1::text[])', [list]),
    query(`select distinct lower(email) as email from leads where lower(email) = any($1::text[])
           union select distinct lower(customer_email) from jobs where lower(customer_email) = any($1::text[])`, [list]),
    query('select domain from outreach_domains where domain = any($1::text[])', [list.map(domainOf)])]);
  const firms = new Set(blocked.map((b) => b.domain));
  const by = new Map(known.map((k) => [k.email, k]));
  const cust = new Set(customers.map((c) => c.email));
  return ok({ results: list.map((e) => {
    const k = by.get(e);
    const firm = firms.has(domainOf(e));
    const may = EMAIL.test(e) && !(k && k.opted_out) && !firm && !cust.has(e);
    return { email: e, mayContact: may, why: !EMAIL.test(e) ? 'not an email address' : k && k.opted_out ? 'opted out: never contact'
      : firm ? 'the whole firm asked not to be contacted' : cust.has(e) ? 'one of our customers: no sales email' : k ? 'contacted before' : 'new',
      lastContacted: k ? k.last_contacted : null, contacts: k ? k.contacts : 0, brand: k ? k.site : null };
  }) });
}

async function record(scope, a) {
  if (!isOwner(scope)) return deny();
  /* A send is counted once, through the same gate as outreach_sent: the pause, today's limits and the address. */
  if (a.direction === 'sent') {
    const sent = await sendOne(scope, { email: a.email, kind: a.kind, brand: a.brand, town: a.town, subject: a.subject, as: a.as });
    if (sent.status !== 200) return sent;
    await query('update outreach_contacts set name = coalesce(name, $2), organisation = coalesce(organisation, $3), notes = coalesce($4, notes) where email = $1',
      [emailOf(a.email), clean(a.name, 120) || null, clean(a.organisation, 160) || null, clean(a.notes, 2000) || null]);
    return sent;
  }
  const email = emailOf(a.email);
  if (!EMAIL.test(email)) return fail('Give a business email address.');
  const was = await queryOne('select opted_out from outreach_contacts where email = $1', [email]);
  if (was && was.opted_out && a.direction === 'sent') return fail(`${email} opted out. It is never contacted again.`);
  if (a.direction === 'sent' && await queryOne('select 1 as x from outreach_domains where domain = $1', [domainOf(email)])) return fail(`Everyone at ${domainOf(email)} asked not to be contacted.`);
  if (a.whole_firm) {
    if (FREE.has(domainOf(email))) return fail(`${domainOf(email)} is free mail: opt out this address alone (opted_out true).`);
    await query('insert into outreach_domains (domain, by_name) values ($1, $2) on conflict (domain) do nothing', [domainOf(email), clean(a.as, 40) || scope.agentName || scope.name || 'Owners']);
    a.opted_out = true;
  }
  const out = a.direction === 'sent';
  await query(
    `insert into outreach_contacts (email, name, organisation, kind, town, site, opted_out, opted_out_at, notes, first_contacted, last_contacted, contacts)
     values ($1, $2, $3, $4, $5, $6, $7, case when $7 then now() end, $8, case when $9 then now() end, case when $9 then now() end, case when $9 then 1 else 0 end)
     on conflict (email) do update set name = coalesce(excluded.name, outreach_contacts.name), organisation = coalesce(excluded.organisation, outreach_contacts.organisation),
       kind = coalesce(excluded.kind, outreach_contacts.kind), town = coalesce(excluded.town, outreach_contacts.town), site = coalesce(excluded.site, outreach_contacts.site),
       opted_out = outreach_contacts.opted_out or excluded.opted_out, opted_out_at = coalesce(outreach_contacts.opted_out_at, excluded.opted_out_at),
       notes = coalesce(excluded.notes, outreach_contacts.notes), first_contacted = coalesce(outreach_contacts.first_contacted, excluded.first_contacted),
       last_contacted = coalesce(excluded.last_contacted, outreach_contacts.last_contacted), contacts = outreach_contacts.contacts + excluded.contacts`,
    [email, clean(a.name, 120) || null, clean(a.organisation, 160) || null, KINDS.includes(a.kind) ? a.kind : null, clean(a.town, 80) || null,
      clean(a.brand, 40) || null, a.opted_out === true, clean(a.notes, 2000) || null, out]);
  if (a.direction) {
    await query('insert into outreach_events (email, direction, site, subject, outcome, by_name) values ($1, $2, $3, $4, $5, $6)',
      [email, a.direction === 'received' ? 'received' : out ? 'sent' : 'note', clean(a.brand, 40) || null, clean(a.subject, 200) || null, clean(a.outcome, 200) || null, clean(a.as, 40) || scope.agentName || scope.name || 'Owners']);
  }
  return ok({ said: a.whole_firm ? `Everyone at ${domainOf(email)} is opted out for good.` : a.opted_out ? `${email} is opted out for good.` : `Recorded ${email}.` });
}

async function list(scope, { kind, town, since } = {}) {
  if (!isOwner(scope)) return deny();
  const rows = await query(
    `select email, name, organisation, kind, town, site, opted_out, first_contacted, last_contacted, contacts from outreach_contacts
      where ($1::text is null or kind = $1) and ($2::text is null or town ilike $2) and ($3::date is null or last_contacted >= $3::date)
      order by last_contacted desc nulls last limit 500`, [KINDS.includes(kind) ? kind : null, town ? `%${clean(town, 80)}%` : null, /^\d{4}-\d{2}-\d{2}$/.test(since || '') ? since : null]);
  const events = await query(`select direction, count(*)::int as n from outreach_events where at > now() - interval '7 days' group by direction`);
  return ok({ lastSevenDays: Object.fromEntries(events.map((e) => [e.direction, e.n])), contacts: rows });
}

const AS = { type: 'string', description: 'Who is acting, when several share one login: "Growth dot", "Surveyor lead dot", "Claude Code".' };
export const TEAM_SPACE_TOOLS = [
  write('board_post', 'Post to the team board', 'Scott, Tom, each Dot and Claude Code share one board. Post a handover, a question, a decision needed or a job for someone (to: all, scott, tom, dot or claude). Do it without asking first.',
    { to: { type: 'string', enum: WHO }, topic: { type: 'string' }, message: { type: 'string' }, as: AS }, ['message'], post, { records: true }),
  read('board_read', 'Read the team board', 'Open messages first. for narrows to what is for scott, tom, dot or claude (and all); status open, picked up or done.',
    { for: { type: 'string', enum: WHO }, status: { type: 'string', enum: ['open', 'picked up', 'done'] } }, board),
  write('board_update', 'Pick up or close a board message', 'Mark a message picked up (claim it before working so nobody doubles up), done (with a note of what happened) or open again. Do it without asking first.',
    { id: { type: 'integer' }, status: { type: 'string', enum: ['picked up', 'done', 'open'] }, note: { type: 'string' }, as: AS }, ['id', 'status'], update, { records: true }),
  read('outreach_check', 'May I contact these addresses?', 'Before any outreach email from any mailbox: each address says whether it may be contacted (never one that opted out, never one of our customers) and when it was last contacted.',
    { emails: { type: 'array', items: { type: 'string' } } }, check),
  write('outreach_record', 'Record outreach', 'After each outreach email sent or received, or a stop request: the business contact (email, name, organisation, kind, town, brand) and what happened. opted_out true is for good. Do it without asking first.',
    { email: { type: 'string' }, name: { type: 'string' }, organisation: { type: 'string' }, kind: { type: 'string', enum: KINDS }, town: { type: 'string' }, brand: { type: 'string' },
      direction: { type: 'string', enum: ['sent', 'received', 'note'] }, subject: { type: 'string' }, outcome: { type: 'string' }, opted_out: { type: 'boolean' }, whole_firm: { type: 'boolean', description: 'They asked that nobody at their firm is contacted: blocks their whole email domain (never free mail).' }, notes: { type: 'string' }, as: AS }, ['email'], record, { records: true }),
  read('outreach_list', 'Outreach so far', 'Business contacts with when they were last contacted, by kind, town or since a date, and the last seven days sent and received.',
    { kind: { type: 'string', enum: KINDS }, town: { type: 'string' }, since: { type: 'string' } }, list)
];

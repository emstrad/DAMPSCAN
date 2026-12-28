/**
 * Answering a free check (lib/agent-checks.js): the same five lines every time, drafted by the assistant or a person,
 * and sent only by an owner signed in as themselves, never by an assistant. A correction keeps what was said before,
 * on the page and in the record. Something dangerous in the survey goes at the top of the answer and makes a to-do to
 * ring them now. One close to its time and not answered warns the owners once.
 */
import { query, queryOne } from './db.js';
import { notify } from './notify.js';
import { record } from './audit.js';
import { ownsBusiness, businessOf } from './survey-brands.js';
import { brandName, page } from './alert-words.js';
import { nameOf } from './agent-checks.js';
import { AGENT_SITES } from './agent-referrals.js';

export const WORRY = { low: 'Low', check: 'Worth checking', soon: 'Act soon' };
const WARN_HOURS = 3;
const clean = (v, n = 1500) => String(v || '').trim().slice(0, n);
/* "There is no damp" is never ours to say from paper. */
const NO_DAMP = /\b(?:there(?:'|\u2019)?s|there is|has|have) no damp\b|\bdamp[- ]free\b|\bfree (?:of|from) damp\b/i;

/** The five lines, checked: { answer } or { error }. */
export function answerFrom(b) {
  const a = { says: clean(b.says), worry: WORRY[b.worry] ? b.worry : null, missing: clean(b.missing), ask: clean(b.ask), survey: b.survey === true || b.survey === 'yes', why: clean(b.why), urgent: clean(b.urgent, 400) };
  if (!a.says) return { error: 'Say what the survey says about damp.' };
  if (!a.worry) return { error: 'Say how worried to be: low, worth checking or act soon.' };
  if (!a.missing) return { error: 'Say what the survey doesn\'t tell them.' };
  if (!a.ask) return { error: 'Say what to ask next.' };
  if (!a.why) return { error: 'Say why a damp survey is, or isn\'t, worth it.' };
  if (NO_DAMP.test([a.says, a.why, a.missing].join(' '))) return { error: 'Never say there is no damp: say the survey doesn\'t mention it, or found none where it looked.' };
  if (!a.urgent) delete a.urgent;
  return { answer: a };
}

const mayAnswer = (scope, site) => ownsBusiness(scope, businessOf(site));
const row = (id) => queryOne(`select c.*, a.name as agent, a.branch, a.phone, a.email, a.portal_token, a.notify_texts from agent_checks c join estate_agents a on a.id = c.agent_id where c.id = $1`, [Number(id) || 0]);

/** Keeps a draft for an owner to read: the assistant's, or one started by hand. */
export async function saveDraft(scope, id, b) {
  const c = await row(id);
  if (!c || !mayAnswer(scope, c.site)) return { error: 'No free check with that number.' };
  const got = answerFrom(b);
  if (got.error) return got;
  await query('update agent_checks set draft = $2::jsonb, drafted_by = $3 where id = $1', [c.id, JSON.stringify(got.answer), scope.name || 'Owners']);
  return { ok: true, agent: c.agent };
}

/** Sends the answer to their page, or corrects one already there. A person only. */
export async function sendAnswer(scope, id, b) {
  if (scope.viaAssistant) return { error: 'An owner reads and sends each answer on the Agents page.' };
  const c = await row(id);
  if (!c || !mayAnswer(scope, c.site)) return { error: 'not_found' };
  if (!['new', 'need', 'answered'].includes(c.status)) return { error: 'Nothing has been sent in yet.' };
  const got = answerFrom(b);
  if (got.error) return got;
  const before = c.status === 'answered' ? [{ at: c.answered_at, by: c.answered_by, answer: c.answer }] : [];
  await query(`update agent_checks set answer = $2::jsonb, answered_by = $3, answered_at = now(), status = 'answered', need = null, draft = null, told_agent = false, earlier = earlier || $4::jsonb where id = $1`,
    [c.id, JSON.stringify(got.answer), scope.name || 'Owners', JSON.stringify(before)]);
  await record({ scope, business: c.site, entity: 'agent_check', entityId: c.id, action: before.length ? 'check_corrected' : 'check_answered', before: before.length ? c.answer : undefined, after: got.answer });
  if (got.answer.urgent) {
    await query(`insert into todos (site, text, set_by_name, source, for_owners) values ($1, $2, 'Agent page', 'manual', true)`,
      [c.site, `Ring ${c.agent}${c.phone ? ` on ${c.phone}` : ''} now: their survey${c.address ? ` for ${c.address}` : ''} shows something dangerous. "${got.answer.urgent.slice(0, 200)}"`]);
  }
  return { ok: true, corrected: before.length > 0, email: emailFor(c) };
}

/** A page we cannot read: said plainly on their page, with a box to send a clearer one. */
export async function askClearer(scope, id, need) {
  const c = await row(id), words = clean(need, 300);
  if (!c || !mayAnswer(scope, c.site)) return { error: 'not_found' };
  if (!words) return { error: 'Say which part can\'t be read.' };
  if (c.status !== 'new') return { error: 'Only one still waiting for an answer.' };
  await query(`update agent_checks set status = 'need', need = $2, told_agent = false where id = $1`, [c.id, words]);
  return { ok: true, email: emailFor({ ...c, status: 'need' }) };
}

const linkOf = (c) => (AGENT_SITES[c.site] && c.portal_token ? `${AGENT_SITES[c.site]}/a/${c.portal_token}#check-${c.id}` : null);
/* Words for the person to send from their own mailbox: nothing is sent from here. */
const emailFor = (c) => (c.email ? { to: c.email, subject: `Your free check${c.address ? `: ${c.address}` : ''}`,
  body: `Hello,\n\n${c.status === 'need' ? 'We couldn\'t read part of the survey you sent. Your page says which part, and you can send a clearer copy there' : 'Your answer is on your page'}: ${linkOf(c) || ''}\n\n${brandName(c.site)}` } : null);

/** The owners' list: waiting first, the soonest due at the top, then the last answered. */
export async function checksList(sites, { limit = 40 } = {}) {
  const rows = await query(`select c.*, a.name as agent, a.branch, a.phone, a.email, a.portal_token,
        (c.postcode is not null and exists (select 1 from agent_checks o where o.agent_id <> c.agent_id and o.postcode = c.postcode and o.status <> 'asked')) as twin
       from agent_checks c join estate_agents a on a.id = c.agent_id where c.site = any($1::text[]) and c.status <> 'asked'
      order by (c.status = 'new') desc, case when c.status = 'new' then c.due_at end, coalesce(c.answered_at, c.received_at) desc limit $2`, [sites, limit]);
  return rows.map((c) => ({ id: Number(c.id), site: c.site, agent: c.agent, branch: c.branch, phone: c.phone, address: c.address, postcode: c.postcode, status: c.status, need: c.need, dueAt: c.due_at, receivedAt: c.received_at,
    late: c.status === 'new' && Date.parse(c.due_at) < Date.now() + WARN_HOURS * 3600000, words: c.words, files: (c.files || []).map((p) => ({ path: p, name: nameOf(p) })),
    unread: (c.pages || []).filter((f) => !f.readable).map((f) => f.file), draft: c.draft, draftedBy: c.drafted_by, answer: c.answer, answeredBy: c.answered_by, answeredAt: c.answered_at,
    consent: c.consent, twin: c.twin, email: c.status === 'new' ? null : emailFor(c) }));
}

/** The ones to put on What's next: not answered and due within three hours, or late. */
export const checksDue = (sites) => query(`select c.id, c.site, a.name as agent, c.due_at from agent_checks c join estate_agents a on a.id = c.agent_id
    where c.status = 'new' and c.site = any($1::text[]) order by c.due_at`, [sites]);

/** From the hourly run: one alert for each check nearly due and not answered. */
export async function warnLate(now = new Date()) {
  const rows = await query(`update agent_checks c set warned_at = now() from estate_agents a where a.id = c.agent_id and c.status = 'new' and c.warned_at is null and c.due_at < $1::timestamptz + interval '${WARN_HOURS} hours'
      returning c.id, c.site, a.name`, [now]);
  for (const r of rows) {
    await notify({ business: r.site, kind: 'agent_check', ref: Number(r.id), tags: 'hourglass', priority: 4, path: page('agents.html', r.site, `#check-${r.id}`),
      title: `Free check due soon: ${brandName(r.site)}`, message: `${r.name} is waiting for an answer by 5pm.` });
  }
  return rows.length;
}

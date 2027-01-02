/**
 * The assistant's replies to customers, from checked to sent (the owner,
 * 30 Dec 2026). Practice first: old emails answered again and marked by Scott
 * and Tom, nothing sent. Then live: an owner reads the first twenty; after
 * that a reply whose every fact checked out goes by itself, and anything else
 * still waits for a person. A mistake puts that one kind of fact back to
 * asking until an owner lets it go again. Approving, marking and switching
 * live happen on What's next, signed in, never through an assistant.
 *
 * This server cannot send email, so the assistant sends the exact words given
 * back here from the mailbox, once, and says when it has.
 */
import { query, queryOne } from './db.js';
import { checkReply, KINDS } from './reply-check.js';
import { factsFor } from './reply-facts.js';
import { answered, changedSince } from './reply-standing.js';
import { evidence, keptFor } from './reply-evidence.js';
import { customerFile } from './customer-file.js';
import { fromTheFile } from './reply-file.js';
import { priceOffer } from './price-offer.js';
import { givenLines } from './reply-lines.js';
import { brandedEmail } from './email-html.js';
import { addEmail } from './correspondence.js';
import { record } from './audit.js';
import { notify } from './notify.js';
import { customer, areaOf, brandName } from './alert-words.js';

export const FIRST = 20;
/* Practice goes five at a time, and nothing goes live until the last five were right (the owner, 31 Dec 2026). */
export const ROUND = 5;
const NAME = `coalesce(j.customer_name, l.first_name) as name, coalesce(j.customer_postcode, l.postcode) as postcode`;
const FROM = 'from checked_replies r left join jobs j on j.id = r.job_id left join leads l on l.id = r.lead_id';
const cardOf = (r) => (r.job_id ? { kind: 'job', id: Number(r.job_id) } : { kind: 'lead', id: Number(r.lead_id) });
const reply = (r) => ({ to: r.to_email.split(', '), subject: r.subject, words: r.words, theirWords: r.their_words, questions: r.questions || [] });
/* Naming a page is advice nobody can check, unless every page named was opened and says what was quoted from it. */
function settlePages(checks, files, file) {
  const at = checks.findIndex((c) => c.say === 'It gives advice on something they sent');
  if (at < 0 || !files || !files.length || files.some((f) => f.used && !f.checked)) return;
  const good = new Set([...files.flatMap((f) => f.pages.filter((p) => p.found).map((p) => p.page)), ...file.findings.filter((f) => f.checked && f.page).map((f) => f.page)]);
  if (good.size) checks[at] = { kind: 'files', ok: true, level: null, say: 'Every page named says what was quoted from it' };
}
const sureOf = (checks) => { const c = (checks || []).find((x) => x.kind === 'price' && /^\d+% sure/.test(x.say)); return c ? parseInt(c.say, 10) : null; };
const problems = (checks) => checks.filter((c) => !c.ok).map((c) => c.say);
const full = async (id) => queryOne(`select r.*, ${NAME} ${FROM} where r.id = $1`, [id]);

/* An email practised again after a Not right is still one email: its latest mark is the one that counts. */
/** { live, asking: { price: {why, at, by} }, approved, first } as it stands. */
export async function replyState() {
  const [row, n] = await Promise.all([queryOne("select value from dot_controls where key = 'replies'"),
    queryOne(`with tries as (select distinct on (coalesce(first_try, id)) mark, decided_at, id from checked_replies where not live and status <> 'dropped' and mark is not null order by coalesce(first_try, id), id desc)
     select count(*) filter (where live and decided_at is not null and status in ('approved', 'going', 'sent') and first_words is null and mark is distinct from 'wrong')::int as approved,
      (select count(*)::int from tries) as marked, (select count(*)::int from tries where mark = 'right') as "right",
      (select count(*)::int from tries where mark = 'right' and (decided_at, id) > coalesce((select (decided_at, id) from tries where mark = 'wrong' order by decided_at desc, id desc limit 1), ('-infinity'::timestamptz, 0::bigint))) as streak from checked_replies`)]);
  const v = (row && row.value) || {};
  return { live: v.live === true, asking: v.asking || {}, first: FIRST, approved: n.approved, marked: n.marked, right: n.right, streak: n.streak, round: ROUND, alone: v.live === true && n.approved >= FIRST };
}
const saveState = (v, by) => query(`insert into dot_controls (key, value, set_by, updated_at) values ('replies', $1::jsonb, $2, now())
  on conflict (key) do update set value = excluded.value, set_by = excluded.set_by, updated_at = now()`, [JSON.stringify(v), by]);

const emailOf = (r) => {
  const out = brandedEmail({ site: r.site, subject: r.subject, words: r.words });
  return { id: Number(r.id), to: r.to_email, subject: r.subject, html: out.html, text: out.text, replyToMessage: r.message_id };
};

/** Checks a reply and says what happens next. Returns { error } or { verdict, next, ... }. */
export async function submit(card, a, by) {
  const live = a.practice !== true, state = await replyState();
  /* Practice on a customer still waiting (no day given) is checked as a real one is: today's diary, money and booking. */
  const now = live || !a.at, facts = await factsFor(card, { live: now, ...(now ? {} : { today: a.at }) });
  if (!facts) return { error: 'No such customer.' };
  if (live && !state.live) return { verdict: 'practice_only', next: 'Replies are not live yet. Check it with practice true, or leave the email for Tom.' };
  if (live && !String(a.message_id || '').trim()) return { error: 'Give message_id, the email being answered, so nobody answers it twice.' };
  const to = [].concat(a.to || []).map((x) => String(x).trim().toLowerCase()).filter(Boolean);
  const questions = (Array.isArray(a.questions) ? a.questions : []).slice(0, 20).map((q) => ({ asked: String(q.asked || '').slice(0, 300), answered: q.answered === true }));
  /* Nobody is answered twice, by an email, a text or a colleague (the owner, 31 Dec 2026). */
  const done = now ? answered(facts, { questions, words: a.words, theirWords: a.their_words }) : {};
  if (done.already) return { verdict: 'already', next: done.already };
  /* Once each, and again only after a Not right (the owner, 31 Dec 2026): both tries are kept. */
  if (!live && (await queryOne("select count(*)::int as n from checked_replies where not live and status = 'practice' and mark is null")).n >= ROUND) return { verdict: 'enough', next: `${ROUND} are waiting to be marked. Stop here: read reply_lessons once they are, then do the next ${ROUND}.` };
  const last = live ? null : await queryOne("select id, first_try, mark from checked_replies where not live and status <> 'dropped' and their_words = $1 and job_id is not distinct from $2 and lead_id is not distinct from $3 order by id desc limit 1", [String(a.their_words || '').slice(0, 20000), card.kind === 'job' ? card.id : null, card.kind === 'lead' ? card.id : null]);
  if (last && last.mark !== 'wrong') return { verdict: 'already', next: last.mark ? 'This email has already been practised. Take a different one.' : 'This email has already been practised and is waiting to be marked. Take a different one.' };
  const file = await customerFile(card), given = givenLines(file, facts, a.their_words);
  const out = checkReply(facts, { to, subject: a.subject, words: a.words, theirWords: a.their_words, questions, notChecked: (Array.isArray(a.not_from_records) ? a.not_from_records : []).slice(0, 10) }, { live: now, given });
  /* What they sent, opened and read (lib/reply-evidence.js). */
  const sent = evidence(a, await keptFor(card));
  out.checks.push(...sent.checks);
  const rest = fromTheFile(file, facts, a.words, { asked: questions }), sure = facts.toBook && file.started ? priceOffer(file) : null;
  settlePages(out.checks, sent.files, file);
  out.checks.push(...rest);
  if (sure && !out.checks.some((c) => c.kind === 'price')) out.checks.push({ kind: 'price', ok: true, level: null, say: `${sure.score}% sure of the price` });
  if (sent.checks.length) out.kinds = [...new Set([...out.kinds, 'files'])];
  out.verdict = ['fix', 'person', 'ask'].find((l) => out.checks.some((c) => c.level === l)) || 'send';
  if (done.rang) { out.checks.push({ kind: 'other', ok: false, level: 'ask', say: done.rang }); if (out.verdict === 'send') out.verdict = 'ask'; }
  /* Its own to put right: nothing is kept, so it simply checks again. In practice that is part of the score. */
  if (out.verdict === 'fix') return { verdict: 'fix', put_right: out.checks.filter((c) => c.level === 'fix').map((c) => c.say), next: 'Put these right and check it again. Send nothing.' };
  const held = out.kinds.filter((k) => state.asking[k]);
  const goes = live && out.verdict === 'send' && state.alone && !held.length;
  const checks = held.length ? [...out.checks, ...held.map((k) => ({ kind: k, ok: false, level: 'ask', say: `${KINDS[k]}: asking first since a mistake` }))] : out.checks;
  const row = await queryOne(`insert into checked_replies (site, job_id, lead_id, live, message_id, to_email, subject, words, their_words, questions, we_sent, verdict, checks, kinds, status, by_name, stamp, evidence, first_try, going_at)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12, $13::jsonb, $14, $15, $16, $17::json, $18::jsonb, $19, case when $15 = 'going' then now() end)
     on conflict (message_id) where live and message_id is not null and status in ('waiting', 'approved', 'going', 'sent') do nothing returning *`,
  [facts.site, card.kind === 'job' ? card.id : null, card.kind === 'lead' ? card.id : null, live, a.message_id || null, to.join(', '), String(a.subject || '').slice(0, 300), String(a.words || '').slice(0, 20000),
    String(a.their_words || '').slice(0, 20000), JSON.stringify(questions), a.we_sent ? String(a.we_sent).slice(0, 20000) : null, out.verdict, JSON.stringify(checks), out.kinds, live ? (goes ? 'going' : 'waiting') : 'practice', by, JSON.stringify(facts.stamp), JSON.stringify(sent.files), last ? last.first_try || last.id : null]);
  if (!row) return { verdict: 'already', next: 'That email already has a reply waiting or sent. Leave it.' };
  if (!live) return { verdict: out.verdict, id: Number(row.id), why: problems(checks), next: 'Kept for Scott and Tom to mark. Never send it.' };
  if (goes) return { verdict: 'send', send_now: emailOf(row), next: 'Every fact checked. Send exactly this, now, as the reply, then call reply_sent.' };
  await notify({ business: facts.site, kind: 'reply_waiting', ref: row.id, tags: 'email', priority: 4, path: `/todo.html?area=${areaOf(facts.site)}#replies`, title: brandName(facts.site),
    message: `A reply to ${customer(facts.name, facts.postcode)} is waiting for your OK.` });
  return { verdict: out.verdict, id: Number(row.id), why: problems(checks), next: 'Waiting for Scott or Tom on What\u2019s next. Send nothing: replies_to_send gives it back once they say yes.' };
}

/** Replies an owner has said yes to, each checked once more as it goes; and those sent back, with why. */
export async function toSend(sites) {
  const send = [], back = [];
  const state = await replyState();
  for (const r of state.live ? await query(`select * from checked_replies where status = 'approved' and site = any($1::text[]) order by decided_at limit 20`, [sites]) : []) {
    const facts = await factsFor(cardOf(r)), out = checkReply(facts, reply(r), { given: givenLines(await customerFile(cardOf(r)), facts, r.their_words) });
    /* Only what the owner cannot have seen: the card changed since, or a fact that no longer holds, such as a time now taken. */
    const seen = new Set(problems(r.checks)), now = [...changedSince(r.stamp, JSON.parse(JSON.stringify(facts.stamp))), ...out.checks.filter((c) => !c.ok && !seen.has(c.say) && (c.level !== 'ask' || !r.first_words)).map((c) => c.say)];
    const mine = await queryOne(`update checked_replies set status = $2, going_at = case when $2 = 'going' then now() end, mark_note = case when $2 = 'back' then $3 else mark_note end where id = $1 and status = 'approved' returning *`,
      [r.id, now.length ? 'back' : 'going', now.length ? `Since you wrote it: ${now.join('. ')}` : '']);
    if (mine && !now.length) send.push(emailOf(mine));
  }
  for (const r of await query(`update checked_replies set status = 'dropped' where status = 'back' and site = any($1::text[]) returning *`, [sites])) {
    back.push({ ref: `${cardOf(r).kind}:${cardOf(r).id}`, message_id: r.message_id, to: r.to_email, subject: r.subject, words: r.words, put_right: r.mark_note });
  }
  return { send, back };
}

/** The assistant has sent it: kept on the card word for word, once. */
export async function markSent(scope, id, sites, by) {
  const r = await queryOne(`update checked_replies set status = 'sent', sent_at = now() where id = $1 and status = 'going' and site = any($2::text[]) returning *`, [Number(id) || 0, sites]);
  if (!r) return { error: 'No reply with that id was cleared to send.' };
  const card = cardOf(r), who = await full(r.id);
  await addEmail(card.kind, card.id, { dir: 'out', subject: r.subject, body: r.words, at: r.sent_at, by });
  await record({ scope, business: r.site, entity: card.kind, entityId: card.id, action: 'reply_sent', after: { said: `replied to ${customer(who.name, who.postcode)}, every fact ${r.decided_by ? `read by ${r.decided_by}` : 'checked'}`, group: 'other', customer: customer(who.name, who.postcode) } });
  return { ok: true, card };
}

const view = (r) => ({ id: Number(r.id), site: r.site, jobId: r.job_id ? Number(r.job_id) : null, leadId: r.lead_id ? Number(r.lead_id) : null, name: r.name, postcode: r.postcode, to: r.to_email, subject: r.subject, words: r.words,
  theirs: r.their_words, weSent: r.we_sent, why: problems(r.checks), sure: sureOf(r.checks), live: r.live, status: r.status, by: r.by_name, mark: r.mark, okBy: r.decided_by, files: r.evidence, at: r.sent_at || r.created_at });

/* The files beside each reply; on one checked before they were asked for, what its card holds; and the tries before it. */
async function beside(r) {
  const v = view(r);
  if (!r.evidence) v.onCard = (await keptFor(cardOf(r))).map((k) => ({ name: k.name, path: k.path }));
  if (r.first_try) v.before = (await query('select words, mark_kinds, mark_note from checked_replies where (id = $1 or first_try = $1) and id < $2 order by id', [r.first_try, r.id])).map((b) => ({ words: b.words, wrong: b.mark_kinds.map((k) => KINDS[k]), note: b.mark_note }));
  return v;
}

/** What the owners see on What's next. */
export async function replyBoard(sites) {
  const pick = (where, order, n) => query(`select r.*, ${NAME} ${FROM} where r.site = any($1::text[]) and ${where} order by ${order} limit ${n}`, [sites]);
  const [state, waiting, practice, sent, stuck] = await Promise.all([replyState(), pick("r.status = 'waiting'", 'r.created_at', 30), pick("r.status = 'practice' and r.mark is null", 'r.created_at', 30),
    pick("r.status = 'sent' and r.sent_at > now() - interval '7 days'", 'r.sent_at desc', 20), pick("r.status = 'going' and r.going_at < now() - interval '30 minutes'", 'r.going_at', 10)]);
  return { state, kinds: KINDS, waiting: await Promise.all(waiting.map(beside)), practice: await Promise.all(practice.map(beside)), sent: sent.map(view), stuck: stuck.map(view) };
}

const cleanKinds = (k) => [].concat(k || []).filter((x) => Object.hasOwn(KINDS, x));

/** An owner's tap. b: { op, id, words, kinds, note, right, on }. */
export async function decide(scope, sites, b, { owner }) {
  const by = String(scope.name || 'Owners').split(/\s+/)[0], id = Number(b.id) || 0, note = String(b.note || '').trim().slice(0, 1000) || null, kinds = cleanKinds(b.kinds);
  const one = (set, where, extra = []) => queryOne(`update checked_replies set decided_by = $3, decided_at = now(), ${set} where id = $1 and site = any($2::text[]) and ${where} returning *`, [id, sites, by, ...extra]);
  const gone = { error: 'That one has already been dealt with.' };
  if (b.op === 'approve') {
    const words = String(b.words || '').trim().slice(0, 20000);
    const row = await one("status = 'approved', first_words = case when $4 <> '' and $4 <> words then words end, words = case when $4 <> '' then $4 else words end", "status = 'waiting'", [words]);
    return row ? { ok: true } : gone;
  }
  if (b.op === 'back') return note ? (await one("status = 'back', mark_note = $4", "status = 'waiting'", [note])) ? { ok: true } : gone : { error: 'Say what to put right.' };
  if (b.op === 'drop') return (await one("status = 'dropped'", "status in ('waiting', 'going')")) ? { ok: true } : gone;
  if (b.op === 'mark') {
    if (b.right !== true && !kinds.length) return { error: 'Say what was wrong.' };
    return (await one('mark = $4, mark_kinds = $5, mark_note = $6', "status = 'practice'", [b.right === true ? 'right' : 'wrong', b.right === true ? [] : kinds, note])) ? { ok: true } : gone;
  }
  const state = await queryOne("select value from dot_controls where key = 'replies'"), v = { live: false, asking: {}, ...((state && state.value) || {}) };
  if (b.op === 'wrong') {
    if (!kinds.length) return { error: 'Say what was wrong.' };
    const row = await queryOne("update checked_replies set mark = 'wrong', mark_kinds = $3, mark_note = $4 where id = $1 and site = any($2::text[]) and status = 'sent' returning id", [id, sites, kinds, note]);
    if (!row) return gone;
    for (const k of kinds) v.asking[k] = { why: note, by, at: new Date().toISOString() };
    await saveState(v, by); return { ok: true };
  }
  if (!owner) return { error: 'Only an owner can do that.' };
  if (b.op === 'live' && b.on === true && v.live !== true && (await replyState()).streak < ROUND) return { error: `The last ${ROUND} practice replies need to be right first.` };
  if (b.op === 'live') { v.live = b.on === true; await saveState(v, by); await record({ scope, business: null, entity: 'company', entityId: null, action: 'dot_controls', after: { said: v.live ? 'switched replies to customers on' : 'switched replies to customers off' } }); return { ok: true }; }
  if (b.op === 'trust') { for (const k of kinds) delete v.asking[k]; await saveState(v, by); return { ok: true }; }
  return { error: 'bad_op' };
}

/** What the owners marked, for the assistant to learn from. */
export async function lessons(sites) {
  const state = await replyState();
  const rows = await query(`select r.words, r.first_words, r.their_words, r.mark, r.mark_kinds, r.mark_note, r.live from checked_replies r where r.site = any($1::text[]) and (r.mark = 'wrong' or r.first_words is not null) order by r.decided_at desc limit 20`, [sites]);
  return { state, lessons: rows.map((r) => ({ theyWrote: r.their_words.slice(0, 1500), youWrote: (r.first_words || r.words).slice(0, 2500), ownerChangedItTo: r.first_words ? r.words.slice(0, 2500) : null, wrong: r.mark_kinds.map((k) => KINDS[k]), note: r.mark_note })) };
}

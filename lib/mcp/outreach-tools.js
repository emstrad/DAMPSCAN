/**
 * The outreach engine for Dot (W4 and W5, the owner, 21 Dec 2026: "it should automatically find agents... learn what
 * gets replies"): each mailbox registered and warmed up, prospects Dot finds kept with where they came from, the
 * day's checked list per mailbox, every send through one gate (lib/outreach.js), and every reply's outcome from a
 * fixed list with the same consequences each time. Dot sends from its own mail connectors; nothing is sent here.
 * Owners only, as the team space is. Customer enquiries never come here: they are answered as they arrive.
 */
import { query, queryOne } from '../db.js';
import { read, write, fail } from './shared.js';
import { isOwner } from './brain-docs-tools.js';
import { SURVEY_SITES } from '../survey-brands.js';
import { outreachEmail } from '../outreach-emails.js';
import { addTodo } from '../todos.js';
import { addWorkingDays } from '../working-days.js';
import { KINDS, FREE, domainOf, londonNow, warmCap, controls, sentToday, maySend, recordSent, bounceCheck, blockedFor, audienceOf, needsAgreement, BUSINESS_TYPES, holdNewAgents, sameBranch } from '../outreach.js';

const ok = (data) => ({ status: 200, data: { ok: true, ...data } });
const deny = () => fail('Outreach is for Scott, Tom and their assistants.');
const clean = (v, n) => String(v || '').trim().slice(0, n);
const emailOf = (v) => String(v || '').trim().toLowerCase();
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const who = (scope, as) => clean(as, 40) || scope.agentName || scope.name || 'Owners';

async function mailbox(scope, { address, brand, daily_cap: cap, started_on: started, resume }) {
  if (!isOwner(scope)) return deny();
  const a = emailOf(address);
  if (!EMAIL.test(a)) return fail('Give the mailbox\'s address.');
  if (!SURVEY_SITES.includes(brand)) return fail(`The brand it writes as: ${SURVEY_SITES.join(', ')}.`);
  const n = Math.min(Math.max(Number(cap) || 40, 1), 200);
  await query(`insert into outreach_mailboxes (address, site, daily_cap, started_on, added_by) values ($1, $2, $3, coalesce($4::date, (now() at time zone 'Europe/London')::date), $5)
      on conflict (address) do update set site = excluded.site, daily_cap = excluded.daily_cap,
        paused = case when $6 then false else outreach_mailboxes.paused end, paused_reason = case when $6 then null else outreach_mailboxes.paused_reason end`,
  [a, brand, n, /^\d{4}-\d{2}-\d{2}$/.test(started || '') ? started : null, who(scope), resume === true]);
  const box = await queryOne('select started_on, daily_cap, paused, paused_reason from outreach_mailboxes where address = $1', [a]);
  return ok({ said: `${a} writes as ${brand}: ${warmCap(box.started_on, box.daily_cap, londonNow().date)} today while it warms up, up to ${box.daily_cap}.${box.paused ? ` Paused: ${box.paused_reason}.` : ''}` });
}

/* Prospects Dot finds (a firm's site, a directory, a listing): kept with where they came from and why we may write. */
async function prospects(scope, { prospects: list = [], as }) {
  if (!isOwner(scope)) return deny();
  const out = { added: [], skipped: [] };
  for (const p of (Array.isArray(list) ? list : []).slice(0, 200)) {
    const email = emailOf(p.email);
    if (!EMAIL.test(email)) { out.skipped.push({ email: p.email, why: 'not an email' }); continue; }
    if (!KINDS.includes(p.kind)) { out.skipped.push({ email, why: `kind is one of ${KINDS.join(', ')}` }); continue; }
    if (!clean(p.source, 200)) { out.skipped.push({ email, why: 'say where it came from' }); continue; }
    const type = BUSINESS_TYPES.includes(p.business_type) ? p.business_type : null, agreed = p.agreed === true;
    if (needsAgreement({ email, kind: p.kind, businessType: type, agreed })) { out.skipped.push({ email, why: 'a sole trader, partnership or personal address: only if they agreed to emails' }); continue; }
    const why = await blockedFor(email, p.brand);
    if (why) { out.skipped.push({ email, why }); continue; }
    const r = await queryOne(`insert into outreach_contacts (email, name, organisation, kind, town, site, status, source, basis, notes, business_type, agreed, phone, role, line, tps)
        values ($1, $2, $3, $4, $5, $6, 'prospect', $7, $8, $9, $10, $11, $12, $13, $14, $15) on conflict (email) do nothing returning email`,
    [email, clean(p.name, 120) || null, clean(p.organisation, 160) || null, p.kind, clean(p.town, 80) || null, SURVEY_SITES.includes(p.brand) ? p.brand : null,
      clean(p.source, 200), clean(p.basis, 200) || (FREE.has(domainOf(email)) ? 'Sole trader: relevant to their work, stop at the first no' : 'Business address, relevant to their work'), `Found by ${who(scope, as)}`, type, agreed, clean(p.phone, 30) || null, clean(p.role, 80) || null, clean(p.line, 300) || null, ['clear', 'listed'].includes(p.tps) ? p.tps : null]);
    if (r) out.added.push(email); else out.skipped.push({ email, why: 'already known' });
  }
  return ok({ said: `${out.added.length} added, ${out.skipped.length} skipped.`, ...out });
}

/* The day's checked list for one mailbox: follow-ups due first, then new prospects, never more than today allows. */
async function queueToday(scope, { mailbox: address, kind }) {
  if (!isOwner(scope)) return deny();
  const a = emailOf(address);
  const box = await queryOne('select address, site, started_on, daily_cap, paused, paused_reason from outreach_mailboxes where address = $1', [a]);
  if (!box) return fail(`Register ${address} first (outreach_mailbox).`);
  const t = londonNow();
  const c = await controls();
  const counts = await sentToday(t.date);
  const boxLeft = Math.max(0, warmCap(box.started_on, box.daily_cap, t.date) - (counts.mailbox[a] || 0));
  const left = (aud) => Math.max(0, (Number(c.caps[aud]) || 0) - (counts.audience[aud] || 0));
  const rows = await query(`select email, name, organisation, kind, town, status, touches, next_touch_on from outreach_contacts
      where (site = $1 or site is null) and not opted_out and status in ('prospect', 'contacted') and ($2::text is null or kind = $2)
        and (status = 'prospect' or next_touch_on <= $3::date)
      order by (status = 'contacted') desc, next_touch_on nulls last, added_at limit 400`, [box.site, KINDS.includes(kind) ? kind : null, t.date]);
  const room = {}, domains = new Set(), hold = await holdNewAgents(box.site, t.date);
  const list = [];
  for (const r of rows) {
    const aud = audienceOf(r.kind);
    room[aud] = room[aud] ?? left(aud);
    if (list.length >= boxLeft || room[aud] <= 0) continue;
    if (await blockedFor(r.email, box.site)) continue;
    if (r.status === 'prospect' && aud === 'agents' && (hold || domains.has(domainOf(r.email)) || await sameBranch(r.email))) continue;
    domains.add(domainOf(r.email));
    room[aud] -= 1;
    list.push({ email: r.email, name: r.name, organisation: r.organisation, kind: r.kind, town: r.town, touch: r.status === 'prospect' ? 1 : r.touches + 1 });
  }
  const live = await query(`select id, name, audience, variants from outreach_experiments where ended_at is null`);
  return ok({ brand: box.site, paused: c.paused || box.paused, why: c.paused ? c.pausedWhy : box.paused ? box.paused_reason : null, workingHours: t.working, newAgentsWait: hold || undefined,
    leftToday: { mailbox: boxLeft, ...Object.fromEntries(Object.keys(c.caps).map((k) => [k, left(k)])) }, send: c.paused || box.paused ? [] : list,
    experiments: live.map((e) => ({ id: Number(e.id), name: e.name, audience: e.audience, variants: e.variants })),
    tip: 'For each: write it, call outreach_sent (it checks again), send it from this mailbox, then log any reply with outreach_log_reply.' });
}

/* An experiment's variant for this address: the one with fewest sends so far, so each gets a fair share. */
async function variantFor(experimentId, audience) {
  const e = await queryOne('select id, audience, variants from outreach_experiments where id = $1 and ended_at is null', [experimentId]);
  if (!e) return { error: 'No running experiment with that id.' };
  if (e.audience !== audience) return { error: `That experiment is for ${e.audience}.` };
  const counts = await query(`select variant, count(*)::int as n from outreach_events where experiment_id = $1 and direction = 'sent' group by variant`, [e.id]);
  const n = (v) => (counts.find((c) => c.variant === v) || { n: 0 }).n;
  return { variant: [...e.variants].sort((x, y) => n(x) - n(y))[0], id: Number(e.id) };
}

export async function sendOne(scope, a) {
  if (!isOwner(scope)) return deny();
  const email = emailOf(a.email);
  if (!EMAIL.test(email)) return fail('Give the address you are writing to.');
  const known = await queryOne('select kind, town, site from outreach_contacts where email = $1', [email]);
  const kind = KINDS.includes(a.kind) ? a.kind : known && known.kind;
  if (!kind) return fail(`Say what kind of contact this is: ${KINDS.join(', ')}.`);
  const gate = await maySend({ email, kind, mailbox: emailOf(a.mailbox) || null, site: a.brand || (known && known.site) });
  if (gate.error) return fail(gate.error);
  let exp = null;
  if (a.experiment) { exp = await variantFor(Number(a.experiment), audienceOf(kind)); if (exp.error) return fail(exp.error); }
  const done = await recordSent({ email, kind, town: clean(a.town, 80) || (known && known.town), site: gate.site, mailbox: emailOf(a.mailbox) || null, subject: clean(a.subject, 200), words: clean(a.words, 6000),
    variant: exp ? exp.variant : null, experimentId: exp ? exp.id : null, by: who(scope, a.as) });
  return ok({ said: `Go ahead: send it to ${email}${exp ? ` using variant "${exp.variant}"` : ''}. ${gate.left} more ${audienceOf(kind)} today.`, variant: exp ? exp.variant : undefined,
    touch: done.touches, nextTouchOn: done.nextTouchOn });
}

/* A reply's outcome, and what follows from it, the same way every time. */
const OUTCOMES = ['interested', 'meeting', 'partner_yes', 'not_now', 'wrong_person', 'unsubscribe', 'complaint', 'bounce', 'out_of_office', 'other'];
async function logReply(scope, a) {
  if (!isOwner(scope)) return deny();
  const email = emailOf(a.email);
  const c = await queryOne('select email, organisation, kind, site, mailbox from outreach_contacts where email = $1', [email]);
  if (!c) return fail('That address was never written to.');
  if (!OUTCOMES.includes(a.outcome)) return fail(`The outcome is one of ${OUTCOMES.join(', ')}.`);
  const t = londonNow();
  const set = {
    interested: [`status = 'interested', next_touch_on = null, call_on = '${addWorkingDays(t.date, 3)}'`, 'Interested: reply today, offer a call or their own booking link. If they go quiet, Tom rings in three working days.'],
    meeting: [`status = 'interested', next_touch_on = null, call_on = '${addWorkingDays(t.date, 3)}'`, 'Meeting agreed: keep it on the board.'],
    partner_yes: ["status = 'partner', next_touch_on = null, call_on = null", 'A yes: partner_onboard now.'],
    not_now: [`status = 'contacted', touches = 0, next_touch_on = '${t.date}'::date + 90`, 'Not now: tried again in 90 days.'],
    wrong_person: ["status = 'wrong person', next_touch_on = null, call_on = null", 'Wrong person: write to whoever they named.'],
    unsubscribe: ["opted_out = true, opted_out_at = now(), status = 'opted out', next_touch_on = null, call_on = null", 'Opted out, for good.'],
    complaint: ["opted_out = true, opted_out_at = now(), status = 'opted out', next_touch_on = null, call_on = null", 'A complaint: opted out for good, the firm too, and the owners told.'],
    bounce: ["status = 'bounced', next_touch_on = null, call_on = null", 'Bounced: never written to again.'],
    out_of_office: [`next_touch_on = '${t.date}'::date + 7`, 'Away: tried again in a week.'],
    /* Any reply stops the next email: a person looks at it first. */
    other: [`next_touch_on = null, call_on = '${addWorkingDays(t.date, 1)}'`, 'Noted. The next email is stopped until somebody has answered.']
  }[a.outcome];
  await query(`update outreach_contacts set ${set[0]} where email = $1`, [email]);
  await query(`insert into outreach_events (email, direction, site, subject, outcome, by_name, mailbox, kind, body) values ($1, 'received', $2, $3, $4, $5, $6, $7, $8)`,
    [email, c.site, clean(a.subject, 200) || null, a.outcome, who(scope, a.as), c.mailbox, c.kind, clean(a.note, 4000) || null]);
  let extra = '';
  if (a.outcome === 'complaint') {
    if (!FREE.has(domainOf(email))) await query('insert into outreach_domains (domain, by_name) values ($1, $2) on conflict (domain) do nothing', [domainOf(email), who(scope, a.as)]);
    await addTodo(scope, { text: `Outreach complaint from ${c.organisation || domainOf(email)}: ${clean(a.note, 300) || 'read it in the mailbox'}.`, forOwners: true, source: 'assistant' }).catch(() => null);
  }
  if (a.outcome === 'bounce') { const paused = await bounceCheck(c.mailbox); if (paused) extra = ` ${c.mailbox} is now paused: ${paused}.`; }
  if (a.outcome === 'wrong_person' && EMAIL.test(emailOf(a.referral_email))) {
    await prospects(scope, { prospects: [{ email: a.referral_email, kind: c.kind, organisation: c.organisation, brand: c.site, source: `Named by ${email}` }] });
    extra = ` ${emailOf(a.referral_email)} added to write to.`;
  }
  return ok({ said: set[1] + extra });
}

async function nextEmail(scope, { email, sender }) {
  if (!isOwner(scope)) return deny();
  const c = await queryOne('select * from outreach_contacts where email = $1', [emailOf(email)]);
  if (!c) return fail('Add them first (outreach_prospect).');
  const why = await blockedFor(c.email, c.site);
  if (why) return fail(`Not ${c.email}: ${why}.`);
  const e = outreachEmail({ site: c.site, kind: c.kind, role: c.role, touch: c.touches + 1, firstName: (c.name || '').split(/\s+/)[0], agency: c.organisation, line: c.line, sender: clean(sender, 40) || 'Tom' });
  return e.error ? fail(e.error) : ok({ to: c.email, ...e });
}

const AS = { type: 'string', description: 'Which Dot is acting.' };
export const OUTREACH_TOOLS = [
  write('outreach_mailbox', 'Register an outreach mailbox', 'A mailbox you send outreach from, the brand it writes as, its cap a day once warmed up (40 by default) and when it started. resume true lifts a bounce pause once the cause is fixed. Do it yourself.',
    { address: { type: 'string' }, brand: { type: 'string', enum: SURVEY_SITES }, daily_cap: { type: 'integer' }, started_on: { type: 'string' }, resume: { type: 'boolean' } }, ['address', 'brand'], mailbox, { records: true }),
  write('outreach_prospect', 'Add people to write to', 'Business contacts you found (an agency\'s team page, a directory, a listing): email, name, organisation, kind, town, brand, and where you found them (source). Opted-out, our customers and firms another brand is talking to are skipped. Do it yourself.',
    { prospects: { type: 'array', items: { type: 'object', properties: { email: { type: 'string' }, name: { type: 'string' }, organisation: { type: 'string' }, kind: { type: 'string', enum: KINDS }, town: { type: 'string' }, brand: { type: 'string' }, source: { type: 'string' }, basis: { type: 'string' }, business_type: { type: 'string', enum: BUSINESS_TYPES, description: 'From Companies House. A sole trader or partnership is only added with agreed true.' }, agreed: { type: 'boolean', description: 'They asked for or agreed to our emails.' }, phone: { type: 'string', description: 'The branch\'s number.' }, role: { type: 'string', description: 'Sales progressor, property manager, branch manager: it chooses which emails they get.' }, line: { type: 'string', description: 'One true sentence about them or a survey we did for their buyer. Never about the area\'s housing.' }, tps: { type: 'string', enum: ['clear', 'listed'], description: 'Checked against the TPS and CTPS lists: listed is never rung.' } }, required: ['email', 'kind', 'source'] } }, as: AS },
    ['prospects'], prospects, { records: true }),
  read('outreach_queue_today', 'Today\'s outreach for a mailbox', 'Who to write to today from this mailbox, follow-ups due first: never more than today allows (agents 2 a day across every mailbox, surveyors 10, others 5; each mailbox\'s warm-up), nobody opted out, no customer, one brand per firm; with the experiments running.',
    { mailbox: { type: 'string' }, kind: { type: 'string', enum: KINDS } }, queueToday),
  write('outreach_sent', 'Before each outreach email', 'Call just before sending each outreach email: it checks the pause, today\'s limits, the mailbox, quiet hours and the address, then counts it and gives the experiment variant to use. Only send if it says go ahead. Do it yourself.',
    { email: { type: 'string' }, mailbox: { type: 'string' }, kind: { type: 'string', enum: KINDS }, brand: { type: 'string' }, town: { type: 'string' }, subject: { type: 'string' }, words: { type: 'string', description: 'The email as sent, in plain text, for its card.' }, experiment: { type: 'integer' }, as: AS },
    ['email', 'mailbox'], sendOne, { records: true }),
  read('outreach_email', 'The outreach email to send', 'The next email for a contact in the brand\'s own look: subject, html and a plain copy, the words for their role (sales, lettings, housing, or a surveyor, broker or conveyancer) and which of the three it is. Improve the words where you can, keep the facts, and never add a price, promise or figure. Then outreach_sent with the words, and send.',
    { email: { type: 'string' }, sender: { type: 'string', description: 'Whose name it goes in (Tom by default: he makes the calls).' } }, nextEmail),
  write('outreach_log_reply', 'Log an outreach reply', `A reply's outcome, applied the same way every time: ${OUTCOMES.join(', ')}. A stop or a complaint is for good (a complaint opts the whole firm out and tells the owners); a bounce counts against the mailbox and pauses it if too many. Do it yourself.`,
    { email: { type: 'string' }, outcome: { type: 'string', enum: OUTCOMES }, subject: { type: 'string' }, note: { type: 'string' }, referral_email: { type: 'string' }, as: AS }, ['email', 'outcome'], logReply, { records: true })
];

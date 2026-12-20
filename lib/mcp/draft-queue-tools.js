/**
 * The draft stage after the inbox sweep (the owner, 14 Dec 2026): a reply is
 * queued on the customer's card, a person reads it on What's next or here,
 * and approves it. Sending stays with the person in their own Outlook; the
 * staff area never sends email.
 */
import { queryOne } from '../db.js';
import { queueDraft, draftsQueued, approveDraft, draftView } from '../reply-drafts.js';
import { read, write, fail, canManage } from './shared.js';
import { SURVEY_SITES } from '../survey-brands.js';

const ok = (data) => ({ status: 200, data: { ok: true, ...data } });
const DAMP = SURVEY_SITES;
const managed = (scope) => (scope.businesses || []).filter((s) => DAMP.includes(s) && canManage(scope, s));

async function cardOf(scope, ref) {
  const m = /^(job|lead):(\d{1,9})$/.exec(String(ref || '').trim());
  if (!m) return null;
  const row = await queryOne(m[1] === 'job'
    ? 'select id, site, customer_name as name, customer_postcode as postcode from jobs where id = $1'
    : "select id, site, first_name as name, postcode from leads where id = $1 and stage = 'complete'", [Number(m[2])]);
  return row && managed(scope).includes(row.site) ? { kind: m[1], id: Number(row.id), site: row.site, name: row.name, postcode: row.postcode } : null;
}

async function queue(scope, { ref, subject, body_html: body, proposed_site_checks: checks, reply_to_message_id: replyTo }) {
  const card = await cardOf(scope, ref);
  if (!card) return fail('Give the card exactly as a lookup gave it (ref job:150 or lead:405), on a damp business you manage.');
  if (!String(body || '').trim()) return fail('The draft has no words.');
  const id = await queueDraft(card, { subject, body, checks, replyTo }, scope.name);
  return ok({ id, ref: `${card.kind}:${card.id}`, said: `Reply to ${card.name || 'the customer'}, ${card.postcode || 'no postcode'} queued on What's next for a person to read. Nothing is sent.` });
}

async function review(scope) {
  const rows = await draftsQueued(managed(scope));
  return ok({ drafts: rows.map((d) => ({ ...draftView(d), ref: d.job_id ? `job:${d.job_id}` : `lead:${d.lead_id}`, customer: d.name, postcode: d.postcode, replyTo: d.reply_to, bodyHtml: d.body_html })),
    tip: 'Read each to the person; on their yes call approve_draft, then create it in their own Outlook as a reply to replyTo for them to send. Offer set_site_checks with the proposed checks.' });
}

async function approve(scope, { id }) {
  const row = await approveDraft(id, managed(scope), scope.name);
  if (!row) return fail('No draft waiting with that id.');
  return ok({ id: Number(row.id), ref: row.job_id ? `job:${row.job_id}` : `lead:${row.lead_id}`, replyTo: row.reply_to,
    said: `Approved: "${row.subject}". Now create it in the person's own Outlook as the reply, for them to send. Nothing was sent from here.` });
}

export const DRAFT_QUEUE_TOOLS = [
  write('queue_draft', 'Queue a reply to review', 'After the inbox sweep: stores a ready-to-read reply on the customer\'s card (ref from match_email or any lookup), with the site checks it proposes and the email it answers. It shows on What\'s next under Needs you now. Nothing is sent.',
    { ref: { type: 'string' }, subject: { type: 'string' }, body_html: { type: 'string' }, proposed_site_checks: { type: 'array', items: { type: 'string' } }, reply_to_message_id: { type: 'string' } },
    ['ref', 'body_html'], queue, { records: true }),
  read('drafts_to_review', 'Drafts to review', 'Every queued reply on ATi and DampScan cards, oldest first, with its words, the checks it proposes and the email it answers.', {}, review),
  write('approve_draft', 'Approve a drafted reply', 'Marks a queued reply as read and approved by the person. The send stays with them in their own Outlook; the staff area never sends email.',
    { id: { type: 'integer' } }, ['id'], approve)
];

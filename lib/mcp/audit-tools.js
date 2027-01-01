/**
 * Everyone keeping everyone in check (lib/audits.js, the owner, 1 Jan 2027): audit_add puts what was found on Scott and
 * Tom's list, audits reads it, audit_side gives the side of whoever was checked. There is no tool to answer one. And
 * replies_to_check: each reply written for a customer beside their email, so a second pair of eyes can read it before an
 * owner marks it. Reading one never marks, sends or gives it out.
 */
import { read, write, fail } from './shared.js';
import { isOwner } from './brain-docs-tools.js';
import { query } from '../db.js';
import { audits, addAudit, giveSide, KINDS, ABOUT } from '../audits.js';
import { READ_ONLY_NAME } from '../read-only-client.js';
import { SURVEY_SITES } from '../survey-brands.js';

const ok = (data) => ({ status: 200, data: { ok: true, ...data } });
const deny = () => fail('That list is for Scott, Tom and their assistants.');
const me = (scope) => (scope.readOnly ? READ_ONLY_NAME : scope.agentName || String(scope.name || 'Owners').split(/\s+/)[0]);
const said = (r) => (r.error ? fail(r.error) : ok(r));
const district = (p) => String(p || '').trim().toUpperCase().replace(/\s*\d[A-Z]{2}$/, '') || null;

async function toCheck(scope, { id, limit }) {
  if (!isOwner(scope)) return deny();
  const n = Math.min(Math.max(Number(limit) || 10, 1), 20);
  const rows = await query(`select r.*, coalesce(j.customer_name, l.first_name) as name, coalesce(j.customer_postcode, l.postcode) as postcode from checked_replies r left join jobs j on j.id = r.job_id left join leads l on l.id = r.lead_id
      where r.site = any($1::text[]) and r.status <> 'dropped' and ($2::bigint is null or r.id = $2) order by (r.mark is null and r.status in ('practice', 'waiting')) desc, r.id desc limit $3`, [SURVEY_SITES, Number(id) || null, n]);
  return ok({ replies: rows.map((r) => ({ id: Number(r.id), ref: r.job_id ? `job:${r.job_id}` : `lead:${r.lead_id}`, customer: String(r.name || '').split(/\s+/)[0] || null, district: district(r.postcode), at: r.created_at, by: r.by_name,
    practice: !r.live, status: r.status, ownerSaid: r.mark, ownerNote: r.mark_note, subject: r.subject, theyWrote: r.their_words, reply: r.words, questions: r.questions || [], whatTheySent: r.evidence || null, weReallySent: r.we_sent || null,
    ourChecks: (r.checks || []).filter((c) => !c.ok).map((c) => c.say) })),
  tip: 'Read each beside what the customer sent (customer_file with its ref): is every question answered, are the price, survey, dates and pages right, and could it only have been written to them? Put what is wrong on audit_add.' });
}

export const AUDIT_TOOLS = [
  read('replies_to_check', 'Replies to read over', 'Each reply written for a customer, beside their email, with what our own checks said and how an owner marked it: those nobody has marked first. To read over, never to send: it marks nothing and gives nothing out. Owners only.',
    { id: { type: 'integer', description: 'One reply by its number.' }, limit: { type: 'integer', description: 'Up to 20; 10 unless you say.' } }, toCheck),
  read('audits', 'Checks', 'What anyone found wrong or thought could be better, each with how they know, the side of whoever was checked, and what Scott or Tom said. open first (yes means an owner wants it put right), then done. Look for any about you and give your side. Owners only.', {},
    async (scope) => (isOwner(scope) ? ok(await audits()) : deny())),
  write('audit_add', 'Put a check on the list', 'Something you found wrong in anybody\'s work, or one thing that would make the business better, or that all you checked was correct. One plain line, how you know (what you opened and what it showed), and what right looks like. Check it is not already on audits. First name and postcode district only. It tells Scott and Tom and changes nothing else.',
    { kind: { type: 'string', enum: Object.keys(KINDS), description: 'wrong, better or fine.' }, about: { type: 'string', enum: Object.keys(ABOUT), description: 'Whose work it is.' }, what: { type: 'string', description: 'One plain line.' },
      evidence: { type: 'string', description: 'What you opened and what it showed.' }, suggest: { type: 'string', description: 'What would put it right for good, in a line.' } }, ['kind', 'about', 'what', 'evidence'],
    async (scope, a) => (isOwner(scope) ? said(await addAudit(a, me(scope))) : deny()), { records: true }),
  write('audit_side', 'Give your side of a check', 'When a check on audits is about your work: whether it is right, and what you will do or why it is not so. Be honest. It closes nothing: Scott or Tom decide on the page.',
    { id: { type: 'integer', description: 'The check\'s id, from audits.' }, side: { type: 'string' } }, ['id', 'side'], async (scope, { id, side }) => (isOwner(scope) ? said(await giveSide(id, side, me(scope))) : deny()), { records: true })
];

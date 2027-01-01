/**
 * Checks (the owner, 1 Jan 2027: "somewhere where it suggests what could be better... so everyone is always keeping
 * everyone in check"). Atlas, Charvis, Jarvis and Claude each put what they found wrong, or what could be better, with
 * how they know; whoever was checked gives their side; and Scott or Tom say yes or no on Assistants, Checks, signed in
 * and never through an assistant. Nothing is deleted. It is the one thing the read-only checker may write to.
 */
import { query, queryOne } from './db.js';
import { notify } from './notify.js';

export const KINDS = { wrong: 'Wrong', better: 'Could be better', fine: 'All correct' };
export const ABOUT = { charvis: 'Charvis', jarvis: 'Jarvis', claude: 'Claude', atlas: 'Atlas', system: 'The system', owners: 'Scott and Tom' };
export const A_DAY = 10;
const tidy = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
/* First name and district are enough to find anyone: an address, a number or a link is never kept here. */
const PRIVATE = /[\w.+-]+@[\w-]+\.\w+|(?:\+44|\b0)[\d ]{9,13}\b|\b[A-Z]{1,2}\d[A-Z\d]? ?\d[A-Z]{2}\b|https?:\/\//i;
const out = (r) => ({ id: Number(r.id), by: r.by_name, at: r.created_at, kind: r.kind, about: r.about, what: r.what, evidence: r.evidence, suggest: r.suggest || null,
  side: r.side || null, sideBy: r.side_by || null, status: r.status, answer: r.answer || null, answeredBy: r.answered_by || null, answeredAt: r.answered_at || null });

export async function audits() {
  const [open, done] = await Promise.all([query("select * from audit_checks where status in ('open', 'yes') order by (kind = 'wrong') desc, created_at desc, id desc limit 60"),
    query("select * from audit_checks where status not in ('open', 'yes') order by coalesce(answered_at, created_at) desc, id desc limit 30")]);
  return { open: open.map(out), done: done.map(out) };
}

/** How many still open are about this assistant and waiting for its side, for my_setup. */
export const waitingFor = async (name) => Number((await queryOne("select count(*)::int as n from audit_checks where about = lower($1) and status = 'open' and side is null", [String(name || '')])).n);

export async function addAudit(a, by) {
  const what = tidy(a.what, 300), evidence = tidy(a.evidence, 1000), suggest = tidy(a.suggest, 600);
  if (!KINDS[a.kind]) return { error: `kind is one of ${Object.keys(KINDS).join(', ')}.` };
  if (!ABOUT[a.about]) return { error: `about is one of ${Object.keys(ABOUT).join(', ')}.` };
  if (what.length < 5) return { error: 'Say what you found, in one plain line.' };
  if (evidence.length < 10) return { error: 'Say how you know: what you opened and what it showed.' };
  if (PRIVATE.test(`${what} ${evidence} ${suggest}`)) return { error: 'Leave out emails, phone numbers, full postcodes and links: first name and postcode district only.' };
  if ((await queryOne("select count(*)::int as n from audit_checks where by_name = $1 and created_at > now() - interval '1 day'", [by])).n >= A_DAY) return { error: `That is ${A_DAY} in a day: keep to what matters most.` };
  /* All correct asks nothing of anybody, so it goes straight to the finished ones. */
  const row = await queryOne(`insert into audit_checks (by_name, kind, about, what, evidence, suggest, status) values ($1, $2, $3, $4, $5, $6, $7)
     on conflict (lower(what)) where status in ('open', 'yes') do nothing returning id`, [by, a.kind, a.about, what, evidence, suggest || null, a.kind === 'fine' ? 'fine' : 'open']);
  if (!row) return { added: false, said: 'That one is already on the list.' };
  if (a.kind === 'wrong') await notify({ business: 'ati-london', kind: 'check', ref: Number(row.id), priority: 4, title: `${by} found something wrong`, message: what, path: '/staff/company.html?area=damp#checks' }).catch(() => {});
  return { added: true, id: Number(row.id), said: 'On Scott and Tom\'s list of checks.' };
}

/** The side of whoever was checked. It changes nothing else: an owner decides. */
export async function giveSide(id, side, by) {
  const words = tidy(side, 1000);
  if (words.length < 5) return { error: 'Say your side in a line or two.' };
  if (PRIVATE.test(words)) return { error: 'Leave out emails, phone numbers, full postcodes and links.' };
  const r = await queryOne("update audit_checks set side = $2, side_by = $3 where id = $1 and status in ('open', 'yes') returning id", [Number(id) || 0, words, by]);
  return r ? { said: 'Your side is beside it. Scott or Tom decide.' } : { error: 'There is no open check with that id.' };
}

/** An owner's answer, on the page only: yes (put it right), no, done, or open to put it back. */
export async function answerAudit(id, status, answer, by) {
  if (!['yes', 'no', 'done', 'open'].includes(status)) return { error: 'Yes, no or done.' };
  const r = await queryOne(`update audit_checks set status = $2, answer = coalesce($3, answer), answered_by = $4, answered_at = now() where id = $1 and status <> $2
     and ($2 <> 'open' or not exists (select 1 from audit_checks o where o.id <> $1 and lower(o.what) = lower(audit_checks.what) and o.status in ('open', 'yes'))) returning id`, [Number(id) || 0, status, tidy(answer, 600) || null, by]);
  return r ? { said: 'Saved.' } : { error: 'That one has already been answered.' };
}

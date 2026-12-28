/**
 * The buyer's link for a free check (/c/<token>, lib/agent-checks.js), sent by the agent from their own phone, never
 * by us. Before the survey is in, it does one thing: the buyer sends their own report, which is them agreeing. Once
 * answered it shows the five lines and a way to book, put down to the agent (their ?ag= code). It never shows the
 * file, the agent's other properties or anybody's details, and stops six months after the answer.
 */
import { query, queryOne } from './db.js';
import { brandOf, codeOf } from './portal-view.js';
import { codeFor, linkFor } from './agent-referrals.js';
import { receive, publicAnswer } from './agent-checks.js';
import { isSurveySite } from './survey-brands.js';

const byToken = async (t) => {
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(String(t || ''))) return null;
  const c = await queryOne(`select c.*, a.name as agent, a.branch, a.phone, a.logo_path from agent_checks c join estate_agents a on a.id = c.agent_id
      where c.share_token = $1 and (c.answered_at is null or c.answered_at > now() - interval '180 days')`, [t]);
  return c && isSurveySite(c.site) ? c : null;
};

export async function shareView(token) {
  const c = await byToken(token);
  if (!c) return null;
  const answered = c.status === 'answered';
  return { brand: brandOf(c.site), code: codeOf(c.site), agent: c.agent, logo: Boolean(c.logo_path), line1: c.address || 'the property', status: c.status, need: c.need, dueAt: c.due_at,
    answer: answered ? publicAnswer(c) : null, book: answered && c.answer.survey ? linkFor(c.site, await codeFor(c.agent_id)) : null };
}

/** The buyer sends their own survey: only while we are waiting for one, or for a clearer copy. */
export async function shareSend(token, b) {
  const c = await byToken(token);
  if (!c || !['asked', 'need'].includes(c.status)) return { error: 'not_found' };
  if (b.agreed !== true) return { error: 'agree' };
  const out = await receive({ id: c.agent_id, site: c.site, name: c.agent, branch: c.branch, phone: c.phone }, c.id, { paths: b.paths, words: b.words, consent: 'buyer' });
  if (out.own) return { error: 'own' };
  return out.error ? out : { ok: true };
}
/** The agent's own logo for the buyer's page, once approved (lib/agent-logo.js). */
export const shareAgent = async (token) => {
  const c = await byToken(token);
  return c ? queryOne('select id, name, logo_path, logo_type from estate_agents where id = $1', [c.agent_id]) : null;
};
/** A link shared by mistake: the agent stops it, and the next share makes a new one. */
export const stopShare = async (a, id) => ((await query('update agent_checks set share_token = null where id = $1 and agent_id = $2 returning id', [Number(id) || 0, a.id])).length ? { ok: true } : { error: 'not_found' });

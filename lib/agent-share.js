/**
 * Who sees the report, besides the customer (the owner, 28 Dec 2026: "based on who is instructing us: if an agent is
 * instructing us and paying they can see it. If an agent simply puts us in contact... they must give agent permission
 * easily"). Two ways an estate agent on the survey may open it, once it is paid in full as ever:
 *   the agent instructs us and pays: said on Quick book, on the card or by the assistant (jobs.agent_instructs), or
 *     plain from the customer's email being at the agency's own domain (lib/agency-customer.js);
 *   else the customer said yes on their own page (jobs.agent_share), for that agent alone, and can take it back.
 * Another agent put on the card later starts again: permission is kept per agent, never per survey.
 */
import { query, queryOne } from './db.js';
import { agencyIsCustomer } from './agency-customer.js';

const n = (v) => Number(v) || 0;
/* The agents on a survey: who lets us in, then who sent them. A row carries lead_agent and referred_by from its enquiry. */
export const agentIds = (j) => [...new Set([j.estate_agent_id, j.lead_agent, j.referred_by].map(n).filter(Boolean))];

/** Does this agent instruct us and pay? a: { id, email, website }. */
export function instructs(j, a) {
  if (j.agent_instructs === false) return false;
  if (j.agent_instructs === true) return agentIds(j)[0] === n(a.id);
  return agencyIsCustomer({ customerEmail: j.customer_email, agentEmail: a.email, agentSite: a.website });
}
const said = (j, a) => (j.agent_share && typeof j.agent_share === 'object' ? j.agent_share[String(n(a.id))] : undefined);
/** May this agent open the report (once it is unlocked)? */
export const maySee = (j, a) => agentIds(j).includes(n(a.id)) && (instructs(j, a) || said(j, a) === true);

async function agentsOf(j) {
  const l = j.lead_id ? await queryOne('select estate_agent_id as lead_agent, referred_by from leads where id = $1', [j.lead_id]) : null;
  const row = { ...j, ...(l || {}) }, ids = agentIds(row);
  const list = ids.length ? await query('select id, name, branch, email, website from estate_agents where id = any($1::bigint[])', [ids]) : [];
  return { row, list: ids.map((id) => list.find((a) => n(a.id) === id)).filter((a) => a && !/^Estate agent \(name not given\)/i.test(a.name)) };
}

/** The customer's page: each agent and whether they can see it. An agency that is the customer is not asked about itself. */
export async function sharesFor(j) {
  const { row, list } = await agentsOf(j);
  return list.filter((a) => !agencyIsCustomer({ customerEmail: j.customer_email, agentEmail: a.email, agentSite: a.website }))
    .map((a) => ({ id: n(a.id), name: [a.name, a.branch].filter(Boolean).join(', '), pays: instructs(row, a), shared: maySee(row, a), asked: said(row, a) !== undefined }));
}

/** One tap on the customer's page: yes, no, or a change of mind. */
export async function shareReport(j, { agent, yes }) {
  if (typeof yes !== 'boolean') return { error: 'say' };
  const { row, list } = await agentsOf(j), a = list.find((x) => n(x.id) === n(agent));
  if (!a || instructs(row, a)) return { error: 'not_found' };
  if (said(row, a) === yes) return { ok: true, shares: await sharesFor(j) };
  const note = yes ? `Said ${a.name} can see their report, on their page.` : `Said ${a.name} can't see their report, on their page.`;
  /* Said yes after the report was ready: the agent who ticked texts hears it is on their page now (lib/agent-alerts.js). */
  const up = await queryOne(`update jobs set agent_share = coalesce(agent_share, '{}'::jsonb) || jsonb_build_object($2::text, $3::boolean), agent_told_report = case when $3 then false else agent_told_report end,
      sched_log = coalesce(sched_log, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('at', now(), 'by', 'Their page', 'how', 'note', 'note', $4::text)) where id = $1 returning agent_share`, [j.id, String(n(a.id)), yes, note]);
  return { ok: true, shares: await sharesFor({ ...j, agent_share: up.agent_share }) };
}

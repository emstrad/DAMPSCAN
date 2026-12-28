/**
 * The estate agency as the customer (the owner, 18 Dec 2026: Eva at Evalon Estates
 * booked a survey for a flat her agency manages, and her booked text was stopped
 * as "the agent's number"). Texts never go to an agent's own number, except when
 * the card's customer is the agency itself, which is only said when both are true:
 * the customer's number is the agent's, and the customer's email is at the agency's
 * own domain (the agent's email domain or their website), never free mail. A buyer
 * whose card holds the agent's number by mistake still gets nothing.
 */
import { domainOf } from './agent-logo.js';

const digits = (v) => String(v || '').replace(/\D/g, '').replace(/^44/, '0');
const host = (u) => {
  try { return new URL(/^https?:\/\//i.test(u) ? u : `https://${u}`).hostname.toLowerCase().replace(/^www\./, ''); } catch { return null; }
};

/** Same phone number, however it was typed (+44, spaces). */
export const sameNumber = (a, b) => Boolean(digits(a)) && digits(a) === digits(b);

/** The customer is the agency: their email at the agency's own domain. */
export function agencyIsCustomer({ customerEmail, agentEmail, agentSite }) {
  const mine = domainOf(customerEmail);
  if (!mine) return false;
  const theirs = [domainOf(agentEmail), agentSite ? host(agentSite) : null].filter(Boolean);
  return theirs.includes(mine);
}

/** A survey row (lib/texts.js JOB): its number is the agent's, and the agent is not the customer (nor instructing and paying us). */
export function agentsOnly(j) {
  return Boolean(j && j.agent_phone) && j.agent_instructs !== true && sameNumber(j.agent_phone, j.phone)
    && !agencyIsCustomer({ customerEmail: j.customer_email, agentEmail: j.agent_email, agentSite: j.agent_site });
}

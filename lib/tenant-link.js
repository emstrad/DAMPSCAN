/**
 * Picking a time for one of an agent's enquiries still to book (the owner, 17 Dec
 * 2026), two ways: the agent picks it on their own page, or sends the tenant a
 * link (/t/<token>, copied or shared from the agent's phone, never sent by us)
 * that does one thing only: the first line of the address and our free times.
 * Never the report, the money, the customer's details or anything else on the
 * card, since the agent may not want the tenant to see them. The same engine and
 * rules as the website's own picker (lib/web-booking.js): booked there and then
 * when Book it straight away is on and the survey is known, else held for us to
 * confirm. The link stops once a time is held or booked, and with the enquiry.
 */
import { randomBytes } from 'node:crypto';
import { query, queryOne } from './db.js';
import { timesFor, pickTime } from './web-booking.js';
import { londonToday } from './pipeline.js';
import { brandOf, codeOf } from './portal-view.js';
import { AGENT_SITES } from './agent-referrals.js';
import { SURVEY_SITES } from './survey-brands.js';

const DAMP = SURVEY_SITES;
const COLS = 'l.id, l.site, l.session_id, l.first_name, l.address_line1, l.postcode, l.pencil_date::text as pencil_date, to_char(l.pencil_time, \'HH24:MI\') as pencil_time, l.closed_at, l.tenant_token, l.referred_by, l.estate_agent_id';
const live = (l) => l && DAMP.includes(l.site) && !l.closed_at && l.session_id;
const booked = (id) => queryOne('select id, job_date::text as day, to_char(job_time, \'HH24:MI\') as hhmm, date_set from jobs where lead_id = $1 and status not in (\'cancelled\', \'declined\') order by id desc limit 1', [id]);

/** One of this agent's enquiries, not booked yet. */
async function agentLead(a, leadId) {
  const l = await queryOne(`select ${COLS} from leads l where l.id = $1 and l.site = $2 and (l.referred_by = $3 or l.estate_agent_id = $3) and l.stage = 'complete'`,
    [Number(leadId) || 0, a.site, a.id]);
  return live(l) && !(await booked(l.id)) ? l : null;
}

/** The agent's own picker: the enquiry's session, for the same time steps as Quick book. */
export async function agentTimes(a, leadId, days) {
  const l = await agentLead(a, leadId);
  if (!l) return { error: 'not_found' };
  return timesFor({ leadId: l.id, sessionId: l.session_id, today: londonToday(), days, anyAge: true, noSurveyAsk: true });
}
export async function agentPick(a, leadId, { date, time, ticket }) {
  const l = await agentLead(a, leadId);
  if (!l) return { error: 'not_found' };
  return pickTime({ leadId: l.id, sessionId: l.session_id, date, time, ticket, today: londonToday(), anyAge: true, by: a.name });
}

/** The tenant's link for this enquiry, made once and kept until it is used. */
export async function tenantLinkFor(a, leadId) {
  const l = await agentLead(a, leadId);
  if (!l) return { error: 'not_found' };
  const token = l.tenant_token || randomBytes(18).toString('base64url');
  if (!l.tenant_token) await query('update leads set tenant_token = $2 where id = $1', [l.id, token]);
  return { ok: true, url: `${AGENT_SITES[l.site]}/t/${token}`, line1: l.address_line1 || l.postcode };
}

async function byToken(token) {
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(String(token || ''))) return null;
  const l = await queryOne(`select ${COLS} from leads l where l.tenant_token = $1`, [token]);
  return live(l) ? l : null;
}

/** What the tenant's page shows: the property's first line and where it stands. Nothing else. */
export async function tenantView(token) {
  const l = await byToken(token);
  if (!l) return null;
  const j = await booked(l.id);
  const when = j && j.date_set ? { date: j.day, time: j.hhmm, booked: true } : l.pencil_date ? { date: l.pencil_date, time: l.pencil_time, booked: false } : null;
  return { brand: brandOf(l.site), code: codeOf(l.site), line1: l.address_line1 || l.postcode, when };
}

export async function tenantTimes(token, days) {
  const l = await byToken(token);
  if (!l || l.pencil_date || (await booked(l.id))) return { error: 'not_found' };
  const out = await timesFor({ leadId: l.id, sessionId: l.session_id, today: londonToday(), days, anyAge: true, noSurveyAsk: true });
  return { days: out.days || [], off: out.off || false };
}

export async function tenantPick(token, { date, time, ticket }) {
  const l = await byToken(token);
  if (!l || l.pencil_date || (await booked(l.id))) return { error: 'not_found' };
  const out = await pickTime({ leadId: l.id, sessionId: l.session_id, date, time, ticket, today: londonToday(), anyAge: true, by: 'The tenant' });
  /* The team's alert and the history line come from pickTime itself, as for the website. */
  return out.ok ? { ok: true, booked: Boolean(out.booked), said: out.said } : { error: out.error || 'taken' };
}

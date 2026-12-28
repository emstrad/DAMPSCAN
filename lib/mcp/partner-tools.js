/**
 * A yes from outreach becomes a partner in minutes (W6, the owner, 21 Dec 2026): an estate or letting agent added to
 * the brand with their own booking link and their own page (lib/agent-referrals.js, lib/agent-portal.js), tied back
 * to the outreach contact, so the scorecard follows every partner from the first email to money in. Dot sends the
 * links itself; nothing is sent from here. Owners only.
 */
import { query } from '../db.js';
import { read, write, fail } from './shared.js';
import { isOwner } from './brain-docs-tools.js';
import { makePartner } from '../partners.js';
import { SURVEY_SITES } from '../survey-brands.js';

const ok = (data) => ({ status: 200, data: { ok: true, ...data } });
const emailOf = (v) => String(v || '').trim().toLowerCase();

async function onboard(scope, a) {
  if (!isOwner(scope)) return fail('Partners are for Scott, Tom and their assistants.');
  const p = await makePartner({ ...a, email: emailOf(a.email) });
  if (p.error) return fail(p.error);
  return ok({ said: `${p.name} is a partner. Send them their booking link and their page from the brand's mailbox.`, bookingLink: p.bookingLink, theirPage: p.theirPage,
    tip: 'Their booking link puts every enquiry down to them; their page shows every property they send, with its stage, report and money.' });
}

/* Every partner from outreach, from the first email to money in, and who has gone quiet. */
async function scorecard(scope, { brand }) {
  if (!isOwner(scope)) return fail('Partners are for Scott, Tom and their assistants.');
  const rows = await query(`
    select c.email, coalesce(c.organisation, a.name) as name, c.town, c.site, c.first_contacted, a.id as agent,
      (select count(*)::int from leads l where l.referred_by = a.id and l.stage = 'complete') as sent,
      (select count(*)::int from jobs j join leads l on l.id = j.lead_id where l.referred_by = a.id and j.date_set and j.status not in ('cancelled', 'declined')) as booked,
      (select coalesce(sum(j.survey_price_pence), 0)::int from jobs j join leads l on l.id = j.lead_id where l.referred_by = a.id and j.paid_at is not null) as paid_pence,
      (select max(l.created_at) from leads l where l.referred_by = a.id) as last_sent, a.portal_seen_at
      from outreach_contacts c join estate_agents a on a.id = c.partner_agent_id
     where c.status = 'partner' and ($1::text is null or c.site = $1) order by 8 desc, 6 desc`, [SURVEY_SITES.includes(brand) ? brand : null]);
  const now = Date.now();
  return ok({ partners: rows.map((r) => ({ name: r.name, town: r.town, brand: r.site, sent: r.sent, booked: r.booked, paidPence: r.paid_pence, lastSent: r.last_sent, openedTheirPage: r.portal_seen_at,
    quiet: !r.last_sent ? 'never sent anyone yet' : now - Date.parse(r.last_sent) > 30 * 86400000 ? 'nothing in 30 days' : null })),
  tip: 'Money is in pence. A partner gone quiet is worth a friendly check-in; one who never opened their page needs it sent again.' });
}

export const PARTNER_TOOLS = [
  write('partner_onboard', 'Make a partner', 'An estate or letting agent who said yes becomes a partner of the brand: their own booking link (every enquiry through it is theirs) and their own page. Send both yourself. Do it yourself.',
    { email: { type: 'string' }, name: { type: 'string', description: 'The agency\'s name, if not already known.' }, branch: { type: 'string' }, phone: { type: 'string' }, brand: { type: 'string', enum: SURVEY_SITES } }, ['email'], onboard, { records: true }),
  read('partner_scorecard', 'How each partner is doing', 'Every partner from outreach: enquiries sent, surveys booked, money paid (pence), when they last sent anyone and who has gone quiet.', { brand: { type: 'string', enum: SURVEY_SITES } }, scorecard)
];

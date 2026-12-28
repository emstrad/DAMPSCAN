/**
 * A yes becomes a partner in minutes (W6, the owner, 21 Dec 2026), whether Dot heard it by email or Tom on the phone:
 * the agency on the brand's Agents page with their own booking link and their own page, tied back to the outreach
 * contact, so the scorecard follows them to money in. An agency already on file is that agent, never a second one.
 * Nothing is sent from here: the links go back to whoever asked, to send.
 */
import { query, queryOne } from './db.js';
import { addAgent, codeFor, linkFor } from './agent-referrals.js';
import { agentPageFor } from './agent-portal.js';
import { SURVEY_SITES } from './survey-brands.js';
import { domainOf, FREE } from './outreach.js';

const clean = (v, n) => String(v || '').trim().slice(0, n);

export async function makePartner({ email, name, branch, phone, brand }) {
  const e = String(email || '').trim().toLowerCase();
  const c = await queryOne('select email, name, organisation, kind, site, phone, partner_agent_id from outreach_contacts where email = $1', [e]);
  if (!c) return { error: 'Partners come from outreach: that address was never written to.' };
  if (!['estate agent', 'letting agent'].includes(c.kind)) return { error: 'Only estate and letting agents get a booking link and a page. Note other partners on the board.' };
  const site = SURVEY_SITES.includes(brand) ? brand : c.site;
  if (!site) return { error: `Say the brand they work with: ${SURVEY_SITES.join(', ')}.` };
  let id = c.partner_agent_id ? Number(c.partner_agent_id) : null;
  if (!id) {
    /* The same agency already on file for this brand, by their email or their own domain. */
    const had = await queryOne(`select id from estate_agents where (site = $1 or site is null) and (lower(email) = $2 or ($3::text is not null and split_part(lower(email), '@', 2) = $3 and ($4::text is null or lower(coalesce(branch, '')) = lower($4)))) order by (lower(email) = $2) desc nulls last limit 1`,
      [site, e, FREE.has(domainOf(e)) ? null : domainOf(e), clean(branch, 120) || null]);
    if (had) id = Number(had.id);
    else {
      const added = await addAgent({ name: clean(name, 120) || c.organisation || c.name, branch: clean(branch, 120) || null, phone: clean(phone, 30) || c.phone || null, email: e }, site);
      if (added.error) return added;
      id = added.id;
    }
  }
  await query(`update outreach_contacts set status = 'partner', partner_agent_id = $2, next_touch_on = null, call_on = null where email = $1`, [e, id]);
  await query(`update estate_agents set ring_state = 'partner', ring_on = null, site = coalesce(site, $2) where id = $1`, [id, site]);
  return { ok: true, id, name: c.organisation || c.name || e, bookingLink: linkFor(site, await codeFor(id)), theirPage: await agentPageFor(id).catch(() => null) };
}

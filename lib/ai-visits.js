/**
 * Visits from AI assistants (the owner, 19 Dec 2026): ChatGPT, Gemini, Perplexity, Copilot, Claude and
 * Google's own AI answers, by each visit's first page (events.channel 'ai', lib/attribution.js). What they
 * became: enquiries, booked. Counts and the tool's name only, never a customer.
 */
import { query } from './db.js';
import { aiToolFor } from './attribution.js';
import { DAMP_GROUP } from './survey-brands.js';

const DAMP = DAMP_GROUP;

/** Visits, enquiries and booked from AI assistants between two London dates (to inclusive), each tool counted. */
export async function aiVisits(from, to, sites = DAMP) {
  const rows = await query(
    `with s as (
       select distinct on (session_id) session_id, channel, utm, referrer, landing_page from events
        where site = any($1::text[]) and created_at >= ($2::date::timestamp at time zone 'Europe/London')
          and created_at < (($3::date + 1)::timestamp at time zone 'Europe/London')
        order by session_id, created_at)
     select s.session_id, s.utm, s.referrer, s.landing_page, l.id as lead,
            exists (select 1 from jobs j where j.lead_id = l.id and j.status not in ('cancelled', 'declined')) as booked
       from s left join leads l on l.session_id = s.session_id and l.stage = 'complete' and coalesce(l.closed_reason, '') not like 'Duplicate%'
      where s.channel = 'ai'`, [sites, from, to]);
  const tools = new Map(), leads = new Map(), seen = new Set();
  for (const r of rows) {
    if (r.lead) leads.set(r.lead, r.booked);
    if (seen.has(r.session_id)) continue;
    seen.add(r.session_id);
    const name = aiToolFor({ utm: r.utm || {}, referrer: r.referrer, landingPage: r.landing_page }) || 'Other';
    tools.set(name, (tools.get(name) || 0) + 1);
  }
  return {
    visits: seen.size,
    enquiries: leads.size,
    booked: [...leads.values()].filter(Boolean).length,
    tools: [...tools.entries()].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n)
  };
}

/** "ChatGPT 3, Google AI Mode 2" */
export const toolsLine = (tools) => tools.map((t) => `${t.name} ${t.n}`).join(', ');

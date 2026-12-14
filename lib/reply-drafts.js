/**
 * Replies drafted by the assistant after the inbox sweep, kept on the card for
 * a person to read before anything goes (the owner, 14 Dec 2026). The staff
 * area never sends email: approved means a person has read it, and the send
 * stays with them in their own Outlook.
 */
import { query, queryOne } from './db.js';

/** The words of a draft without its markup, for a staff screen (never rendered as HTML). */
export function plainText(html) {
  return String(html || '').replace(/<\s*(br|\/p|\/div|\/li|\/h\d)\s*\/?>/gi, '\n').replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, '\n\n').trim();
}

const cleanChecks = (list) => (Array.isArray(list) ? list : []).map((t) => String(t || '').trim()).filter(Boolean).slice(0, 20).map((t) => t.slice(0, 200));

export async function queueDraft(card, { subject, body, checks, replyTo }, by) {
  const row = await queryOne(
    `insert into reply_drafts (site, job_id, lead_id, subject, body_html, site_checks, reply_to, created_by)
     values ($1, $2, $3, $4, $5, $6::jsonb, $7, $8) returning id`,
    [card.site, card.kind === 'job' ? card.id : null, card.kind === 'lead' ? card.id : null, String(subject || '').slice(0, 300), String(body || '').slice(0, 40000),
      JSON.stringify(cleanChecks(checks)), replyTo ? String(replyTo).slice(0, 500) : null, by || 'ChatGPT']);
  return Number(row.id);
}

export async function draftsQueued(sites) {
  if (!sites.length) return [];
  return query(`select d.*, coalesce(j.customer_name, l.first_name) as name, coalesce(j.customer_postcode, l.postcode) as postcode
      from reply_drafts d left join jobs j on j.id = d.job_id left join leads l on l.id = d.lead_id
     where d.status = 'queued' and d.site = any($1::text[]) order by d.created_at`, [sites]);
}

export async function approveDraft(id, sites, by) {
  return queryOne(`update reply_drafts set status = 'approved', approved_at = now(), approved_by = $3
      where id = $1 and status = 'queued' and site = any($2::text[]) returning id, job_id, lead_id, subject, reply_to`, [Number(id), sites, by || 'Staff']);
}

/** What What's next shows on the card's row. */
export const draftView = (d) => ({ id: Number(d.id), subject: d.subject, text: plainText(d.body_html).slice(0, 4000), siteChecks: d.site_checks || [], at: d.created_at });

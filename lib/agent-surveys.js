/**
 * A pre-purchase survey from the estate agent's page (the owner, 28 Dec 2026: "just give them the option to upload a
 * prepurchase survey"): the buyer's own survey, uploaded while booking or on the property's card, kept with the
 * customer's other files so whoever goes has read it before the visit. The agent ticks that the buyer agreed, since
 * it is the buyer's private report. Nothing is written back about it: it helps us do the visit, no more.
 */
import { query, queryOne } from './db.js';
import { notify } from './notify.js';
import { customer, jobPage, leadPage, brandName } from './alert-words.js';
import { agentJob } from './agent-portal.js';

export const MAX_FILES = 6;
/* Exactly what the upload route makes: a day, a random uuid and the name. */
const PATH = /^leads\/\d{4}-\d{2}-\d{2}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-[\w.-]{1,120}$/i;
const KIND = /\.(pdf|jpe?g|png|webp|heic|heif)$/i;

/** Keeps the files on the customer's card. Returns { ok, added } or { error }. */
export async function addSurvey(a, { job, lead, paths, agreed }) {
  const files = [...new Set((Array.isArray(paths) ? paths : []).map(String).filter((p) => PATH.test(p) && KIND.test(p)))].slice(0, MAX_FILES);
  if (!files.length) return { error: 'nothing' };
  if (agreed !== true) return { error: 'agree' };
  const j = job ? await agentJob(Number(a.id), a.site, job) : null;
  if (job && (!j || ['cancelled', 'declined'].includes(j.status))) return { error: 'not_found' };
  if (j && (j.survey_sent_at || j.report_ready_at)) return { error: 'reported' };
  const l = j ? null : await queryOne('select id, first_name, postcode from leads where id = $1 and site = $2 and (referred_by = $3 or estate_agent_id = $3) and closed_at is null', [Number(lead) || 0, a.site, a.id]);
  if (!j && !l) return { error: 'not_found' };
  const line = JSON.stringify([{ at: new Date().toISOString(), by: a.name, how: 'note', note: `${a.name} uploaded the buyer's pre-purchase survey (${files.length} file${files.length === 1 ? '' : 's'}). Read it before the visit.` }]);
  /* With the enquiry's files when there is one, as everything the customer sends is. */
  const on = j && !j.lead_id ? ['jobs', 'customer_files', j.id] : ['leads', 'files', j ? j.lead_id : l.id];
  const row = await queryOne(`update ${on[0]} set ${on[1]} = coalesce(${on[1]}, '{}') || $2::text[], agent_surveys = agent_surveys + $3 where id = $1 and cardinality(coalesce(${on[1]}, '{}')) + $3 <= 30 returning id`, [on[2], files, files.length]);
  if (!row) return { error: 'too_many' };
  await query(`update ${j ? 'jobs' : 'leads'} set sched_log = coalesce(sched_log, '[]'::jsonb) || $2::jsonb where id = $1`, [j ? j.id : l.id, line]);
  await notify({ business: a.site, kind: 'portal_photos', ref: Number(j ? j.id : l.id), tags: 'page_facing_up', priority: 3, path: j ? jobPage(a.site, j.id) : leadPage(a.site, l.id),
    title: `Survey uploaded: ${brandName(a.site)}`, message: `${a.name} sent the pre-purchase survey for ${j ? customer(j.customer_name, j.customer_postcode) : customer(l.first_name, l.postcode)}.` });
  return { ok: true, added: files.length };
}

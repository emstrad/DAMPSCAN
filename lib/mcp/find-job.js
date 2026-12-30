/**
 * Jobs by who and where, not by number. Nobody sees job numbers on the
 * screens, so the person says "Sarah Jones BR6" and the assistant passes
 * those words in place of the number; this turns them into the one job
 * they mean, or lists the candidates so the assistant can ask which.
 */
import { query } from '../db.js';
import { exactJobs, exactLeads, noExact, many, describe } from './exact.js';

const JOB_KEYS = ['id', 'job', 'job_id', 'client_job_id'];
/** Whether a tool's id is its own (a board message, a to-do, a reply), never a job by that number. */
export const ownId = (tool) => Boolean(tool && tool.inputSchema && (tool.inputSchema.properties.id || {}).type === 'integer');

/** Every word must appear in the name or the postcode (spaces ignored). */
export async function findJobs(scope, words) {
  const terms = String(words || '').toLowerCase().split(/[\s,]+/).filter(Boolean).slice(0, 6);
  if (!terms.length) return [];
  const conds = terms.map((_, i) =>
    `(lower(coalesce(j.customer_name, l.first_name, '')) like $${i + 2}
      or replace(lower(coalesce(j.customer_postcode, l.postcode, '')), ' ', '') like $${i + 2})`).join(' and ');
  return query(
    `select j.id, j.site, j.status, j.job_date, coalesce(j.customer_name, l.first_name) as name,
            coalesce(j.customer_postcode, l.postcode) as postcode
       from jobs j left join leads l on l.id = j.lead_id
      where j.site = any($1::text[]) and ${conds}
      order by (j.status in ('cancelled','declined')), j.created_at desc limit 8`,
    [scope.businesses, ...terms.map((t) => `%${t.replace(/[%_\\]/g, '')}%`)]);
}

/**
 * Swaps words for a job number in a tool's arguments. Returns the arguments
 * ready to run, or a message for the assistant when there is no clear match.
 */
export async function resolveJobArgs(scope, args, tool = null) {
  if (tool && tool.annotations && tool.annotations.readOnlyHint === false) return exactArgs(scope, args, tool);
  const out = { ...args };
  for (const key of JOB_KEYS) {
    const v = out[key];
    if (typeof v !== 'string') continue;
    if (/^\d+$/.test(v.trim())) { out[key] = Number(v); continue; }
    let found = await findJobs(scope, v);
    /* A postcode being corrected is not on the job yet ("Kim ME14 2RP" when
       the card says ME14 4EW), so with no match the name alone is tried. */
    if (!found.length) {
      const name = v.replace(/\b[A-Z]{1,2}\d[A-Z\d]?\s*(\d[A-Z]{2})?\b/gi, ' ').trim();
      if (name && name !== v.trim()) found = await findJobs(scope, name);
    }
    const live = found.filter((j) => !['cancelled', 'declined'].includes(j.status));
    const pick = live.length === 1 ? live[0] : found.length === 1 ? found[0] : null;
    if (pick) { out[key] = Number(pick.id); continue; }
    const matches = found.map((j) => ({ number: Number(j.id), name: j.name, postcode: j.postcode, business: j.site, status: j.status, date: j.job_date }));
    return {
      error: found.length
        ? { ok: false, error: 'More than one job matches. Ask the person which one, describing each by name, postcode, business, status and date (not by number), then call again with that job\'s number.', matches }
        : { ok: false, error: `No job for "${v}" in the businesses you hold. Try the name or postcode another way, or use find_client.` }
    };
  }
  return { args: out };
}

/**
 * A change: the words become the one card that is exactly them, or nothing
 * runs (lib/mcp/exact.js). A tool that also takes an enquiry is handed the
 * enquiry when the words are one; any other tool says it changes jobs only.
 */
async function exactArgs(scope, args, tool) {
  const out = { ...args };
  if (ownId(tool)) {
    delete out.ref;
    if (out.id != null && !/^\s*\d{1,9}\s*$/.test(String(out.id))) return { error: { ok: false, code: 'bad_id', error: `${tool.name} takes the number its own list gives, not words. Nothing was changed.` } };
    if (out.id != null) out.id = Number(out.id);
    return { args: out };
  }
  const props = (tool.inputSchema && tool.inputSchema.properties) || {};
  /* A tool that reads its own ref (queue_draft, free_slots) keeps it. */
  if (out.ref != null && (JOB_KEYS.some((k) => props[k]) || props.enquiry)) {
    const m = /^(job|lead):(\d{1,9})$/.exec(String(out.ref).trim());
    if (!m) return { error: { ok: false, code: 'bad_ref', error: 'A ref is "job:150" or "lead:405", as a lookup gave it. Nothing was changed.' } };
    delete out.ref;
    for (const k of [...JOB_KEYS, 'enquiry']) delete out[k];
    const jobKey = JOB_KEYS.find((k) => props[k]);
    if (m[1] === 'job' && jobKey) out[jobKey] = Number(m[2]);
    else if (m[1] === 'lead' && props.enquiry) out.enquiry = m[2];
    else return { error: { ok: false, code: 'wrong_kind', error: `${tool.name} does not change ${m[1] === 'lead' ? 'an enquiry' : 'a job'}. Nothing was changed.` } };
    return { args: out };
  }
  for (const key of JOB_KEYS) {
    const v = out[key];
    if (typeof v !== 'string') continue;
    if (/^\d{1,9}$/.test(v.trim())) { out[key] = Number(v); continue; }
    const jobs = await exactJobs(scope, v);
    if (jobs.length === 1) { out[key] = Number(jobs[0].id); continue; }
    if (jobs.length > 1) return { error: many(jobs, 'job') };
    const leads = key === 'id' ? await exactLeads(scope, v) : [];
    if (leads.length > 1) return { error: many(leads, 'lead') };
    if (leads.length === 1 && props.enquiry) { delete out[key]; out.enquiry = String(leads[0].id); continue; }
    if (leads.length === 1) return { error: { ok: false, code: 'wrong_kind', ref: `lead:${leads[0].id}`, error: `${describe(leads[0], 'lead')} is an enquiry with no survey booked; ${tool.name} only changes booked or dated jobs. Nothing was changed.` } };
    return { error: await noExact(scope, v) };
  }
  if (typeof out.enquiry === 'string' && props.enquiry && !/^\d{1,9}$/.test(out.enquiry.trim())) {
    const leads = await exactLeads(scope, out.enquiry);
    if (leads.length > 1) return { error: many(leads, 'lead') };
    if (!leads.length) {
      /* Words for an enquiry that are really a job's (it was booked since). */
      const jobs = await exactJobs(scope, out.enquiry);
      if (jobs.length === 1 && props.id && out.id == null) { out.id = Number(jobs[0].id); delete out.enquiry; return { args: out }; }
      return { error: jobs.length > 1 ? many(jobs, 'job') : await noExact(scope, out.enquiry, 'enquiry') };
    }
    out.enquiry = String(leads[0].id);
  }
  return { args: out };
}

/** The job argument as the assistant sees it: words or a number. */
export const JOB_REF = {
  type: 'string',
  description: 'The customer, as the person says it. To read, any of name and postcode will do ("Jones BR6"); to change a card, exactly: full name and full postcode ("Sarah Jones BR6 0AA"), or their email or phone. A job number also works but people never see those, so do not ask for one.'
};

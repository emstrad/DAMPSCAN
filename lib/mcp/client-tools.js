/**
 * Assistant tools for clients: finding one, starting one, and correcting
 * their details.
 *
 * There is no clients table, on purpose (see lib/routes/admin/clients.js): a
 * client is the customer on a job, filled in behind by the web enquiry it
 * came from. So a client here is found across jobs and enquiries, "creating"
 * one is starting their first job (the client card appears from it, exactly
 * as on the screen), and updating one changes the details on their job
 * through the same staff route save, with its validation and audit row.
 */
import { query } from '../db.js';
import { present } from '../quoted.js';
import quoted from '../routes/admin/quoted.js';
import clients from '../routes/admin/clients.js';
import { callRoute, read, write, fail, notFound, jobInScope, canManage, ID } from './shared.js';
import { searchTerms, haystack, scoreSql, likeParams, bestOnly } from '../find-words.js';
import { updateEnquiry } from './add-enquiry.js';
import { record } from '../audit.js';
import { isSurveySite } from '../survey-brands.js';
import { byName } from '../actor.js';

const isDamp = isSurveySite;

/** Clients in scope matching a name, phone, email or postcode, grouped by who they are. */
export async function findClient(scope, { text }) {
  const raw = String(text || '').trim().slice(0, 80);
  if (raw.length < 2) return fail('Search for at least two characters.');
  /* Forgiving, as on the phone: each word anywhere in the name, email, phone, postcode or address. */
  const terms = searchTerms(raw);
  if (!terms.length) return { status: 200, data: { ok: true, clients: [] } };
  const jobHay = haystack({ name: "concat_ws(' ', j.customer_name, l.first_name)", email: "concat_ws(' ', j.customer_email, l.email)",
    phone: "concat_ws(' ', j.customer_phone, l.phone)", postcode: 'coalesce(j.customer_postcode, l.postcode)', address: "concat_ws(' ', j.customer_address, l.address_line1, l.town)" });
  const leadHay = haystack({ name: 'l.first_name', email: 'l.email', phone: 'l.phone', postcode: 'l.postcode', address: "concat_ws(' ', l.address_line1, l.town)" });
  const found = await query(
    `select * from (
     select j.id as job_id, null::bigint as lead_id, j.site, j.status, j.job_date::text as job_date,
            coalesce(j.customer_name, l.first_name) as name, coalesce(j.customer_phone, l.phone) as phone,
            coalesce(j.customer_email, l.email) as email, coalesce(j.customer_postcode, l.postcode) as postcode, ${scoreSql(jobHay, terms, 2)} as score
       from jobs j left join leads l on l.id = j.lead_id
      where j.site = any($1::text[])
     union all
     select null, l.id, l.site, case when l.closed_at is null then 'enquiry' else 'closed' end, null, l.first_name, l.phone, l.email, l.postcode, ${scoreSql(leadHay, terms, 2)}
       from leads l
      where l.site = any($1::text[]) and l.stage = 'complete' and not exists (select 1 from jobs j where j.lead_id = l.id)) x
     where x.score > 0 order by x.score desc limit 120`, [scope.businesses, ...likeParams(terms)]);
  const rows = bestOnly(found).slice(0, 60);
  /* One person with three jobs is one client: grouped by email, else phone, else name and postcode. */
  const byKey = new Map();
  for (const r of rows) {
    const key = (r.email || '').toLowerCase() || (r.phone || '').replace(/\D/g, '') || `${(r.name || '').toLowerCase()}|${(r.postcode || '').replace(/\s/g, '').toUpperCase()}`;
    const c = byKey.get(key) || { name: r.name, phone: r.phone, email: r.email, postcode: r.postcode, jobs: [], enquiries: [] };
    if (r.job_id) c.jobs.push({ ref: `job:${r.job_id}`, id: Number(r.job_id), site: r.site, status: r.status, date: r.job_date });
    else c.enquiries.push({ ref: `lead:${r.lead_id}`, id: Number(r.lead_id), site: r.site, ...(r.status === 'closed' ? { closed: true } : {}) });
    byKey.set(key, c);
  }
  return { status: 200, data: { ok: true, clients: [...byKey.values()].slice(0, 25) } };
}

/** An existing client's details, from one of their jobs, for create_job. */
export async function clientFrom(scope, jobId) {
  const found = await jobInScope(scope, jobId);
  if (!found) return null;
  const j = found.job;
  const lead = j.lead_id ? (await query('select first_name, phone, email, postcode from leads where id = $1', [j.lead_id]))[0] : null;
  return {
    customer_name: j.customer_name || (lead && lead.first_name), postcode: j.customer_postcode || (lead && lead.postcode),
    phone: j.customer_phone || (lead && lead.phone), email: j.customer_email || (lead && lead.email)
  };
}

const PHONE_OK = /^\+?[\d\s()-]{10,16}$/;
const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PC_OK = /^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/;
const given = (v) => v !== undefined && v !== null && String(v).trim() !== '';

/* Every check before anything is written (the owner, 14 Dec 2026: the address saved, then a check failed and it said "did not go through"). */
function checkDetails({ postcode, phone, email }) {
  if (given(postcode) && !PC_OK.test(String(postcode).toUpperCase().trim())) return 'That postcode does not look right.';
  if (given(phone) && !PHONE_OK.test(String(phone).trim())) return 'That phone number does not look right.';
  if (given(email) && !EMAIL_OK.test(String(email).trim())) return 'That email address does not look right.';
  return null;
}

async function updateClient(scope, { id, enquiry, address, ...rest }) {
  const bad = checkDetails(rest);
  if (bad) return fail(bad);
  if (enquiry != null) return updateEnquiry(scope, enquiry, { address, ...rest });
  const found = await jobInScope(scope, id);
  /* No job yet: the same words may be an enquiry on Scheduling, corrected there. */
  if (!found) return typeof id === 'number' ? notFound() : updateEnquiry(scope, id, { address, ...rest });
  const j = found.job;
  if (isDamp(j.site)) return dampDetails(scope, j, { address, ...rest });
  /* The full address goes through the client card's route, which every business shares. */
  if (address !== undefined) {
    const out = await callRoute(clients, scope, { method: 'POST', url: '/api/admin/clients', body: { id, address } });
    if (out.status >= 400 || (out.data && out.data.ok === false)) return out;
    if (Object.values(rest).every((v) => v === undefined)) return out;
  }
  const { name, postcode: said, phone, email } = rest;
  const postcode = typeof said === 'string' ? said.toUpperCase().trim() : said;
  const p = await present(j, found.business);
  return callRoute(quoted, scope, { method: 'POST', url: '/api/admin/quoted', body: {
    op: 'save', id, site: p.site, customerName: name ?? p.customerName, customerPostcode: postcode ?? p.customerPostcode, note: p.note,
    invoiceNetPence: p.invoiceNetPence, status: p.status, jobDate: p.jobDate, jobTime: p.jobTime,
    ...(phone !== undefined ? { customerPhone: phone } : {}), ...(email !== undefined ? { customerEmail: email } : {}) } });
}

/**
 * A damp card's details whatever its stage (the owner, 14 Dec 2026: only booked ones could be fixed),
 * in one statement so it all saves or none of it does; never the survey's save, so no diary check.
 */
async function dampDetails(scope, j, { name, address, postcode, phone, email }) {
  if (!canManage(scope, j.site)) return fail('Only a manager can change a customer\'s details.');
  const vals = [j.id]; const sets = []; const said = [];
  const put = (col, v, label, was) => {
    if (!given(v)) return;
    const t = String(v).trim();
    vals.push(t); sets.push(`${col} = $${vals.length}`); said.push(`${label} ${was ? `"${was}"` : '(none)'} to "${t}"`);
  };
  put('customer_name', name, 'name', j.customer_name);
  put('customer_address', address, 'address', j.customer_address);
  put('customer_postcode', given(postcode) ? String(postcode).toUpperCase() : postcode, 'postcode', j.customer_postcode);
  put('customer_phone', phone, 'phone', j.customer_phone);
  put('customer_email', given(email) ? String(email).toLowerCase() : email, 'email', j.customer_email);
  if (!sets.length) return fail('Say what to change: name, address, postcode, phone or email.');
  vals.push(byName(scope), `Details corrected: ${said.join(', ')}.`);
  const [row] = await query(`update jobs set ${sets.join(', ')}, updated_at = now(),
      sched_log = coalesce(sched_log, '[]'::jsonb) || jsonb_build_array(jsonb_build_object('at', now(), 'by', $${vals.length - 1}::text, 'how', 'note', 'note', $${vals.length}::text))
    where id = $1 returning id, site, customer_name, customer_address, customer_postcode, customer_phone, customer_email`, vals);
  const was = { name: j.customer_name, address: j.customer_address, postcode: j.customer_postcode, phone: j.customer_phone, email: j.customer_email };
  const now = { name: row.customer_name, address: row.customer_address, postcode: row.customer_postcode, phone: row.customer_phone, email: row.customer_email };
  await record({ scope, business: row.site, entity: 'job', entityId: row.id, action: 'client_update', before: was, after: now });
  return { status: 200, data: { ok: true, said: `Changed on ${j.customer_name || 'the customer'}, ${j.customer_postcode || 'no postcode'}'s card: ${said.join(', ')}.`, job: { id: Number(row.id), ...now } } };
}

export const CLIENT_TOOLS = [
  read('find_client', 'Find a client', 'Finds clients by name, phone, email or postcode across jobs and enquiries, one entry per person with their job numbers and any enquiry not yet a job.',
    { text: { type: 'string' } }, findClient),
  write('update_client', 'Update a client', 'Corrects a client\'s name, full address (house number, street, town), postcode, phone or email on one of their jobs (id is the client\'s name and/or postcode). On ATi and DampScan cards it works at any stage (a card not booked in yet, booked, done, paid or cancelled), and for an enquiry with no job yet pass enquiry instead of id. The customer must be named exactly (full name and postcode, or email or phone); a phone or email given here is used instead of the enquiry\'s. It says back whose card changed, each field before and after.',
    { id: ID, enquiry: { type: 'string', description: 'An enquiry with no job yet: full name and postcode, email or phone, or its number from find_enquiry.' }, name: { type: 'string' }, address: { type: 'string', description: 'Full address without the postcode, e.g. "12 High Street, West Malling".' }, postcode: { type: 'string' }, phone: { type: 'string' }, email: { type: 'string' } }, [], updateClient, { idempotent: true })
];

/**
 * A customer added on Scheduling by hand, usually while they are on the
 * phone. They become an enquiry card like a website one (so booking, holds,
 * history and Leads all work the same), marked as a phone call so the
 * website's figures can tell them apart. Starts in Contacted: they rang us.
 * The same phone or email already open on the board is offered back instead
 * of making a second card, unless the person says it is someone else.
 */
import { query, queryOne } from './db.js';
import { DAMP } from './scheduling.js';
import { sameParams, sameSql, LEAD, JOB } from './same-person.js';
import { patchOf } from './patches.js';
import { normalisePostcode } from './validate.js';
import { foundKey } from './found-us.js';
import { SURVEY_BRANDS, SURVEY_SITES } from './survey-brands.js';

const PATCH_SITE = Object.fromEntries(SURVEY_SITES.map((s) => [SURVEY_BRANDS[s].patch, s]));

export async function createCard(scope, body, by) {
  /* "From the postcode": the brand whose patch it is (London ATi, Kent DampScan, Bournemouth BH), as ChatGPT's add_enquiry does. */
  const mine = DAMP.filter((x) => scope.businesses.includes(x));
  const fromPatch = PATCH_SITE[patchOf(body.postcode)] || '';
  /* Someone running one damp brand only adds to theirs. */
  const site = body.site === 'auto' ? (mine.length === 1 ? mine[0] : fromPatch) : String(body.site || '');
  if (!DAMP.includes(site) || !scope.businesses.includes(site)) {
    if (body.site === 'auto' && !String(body.postcode || '').trim()) return { error: 'Give their postcode, so the best times can be worked out.' };
    return { error: body.site === 'auto' ? 'That postcode is outside both patches: pick the business.' : 'Pick the business.' };
  }
  const name = String(body.name || '').trim().slice(0, 80);
  /* Stored tidy ("se64ab" as "SE6 4AB"), as a job's postcode is. */
  const postcode = normalisePostcode(body.postcode) || String(body.postcode || '').trim().toUpperCase().slice(0, 10);
  const phone = String(body.phone || '').trim().slice(0, 30);
  const email = String(body.email || '').trim().toLowerCase().slice(0, 160);
  /* From an email (ChatGPT's inbox sweep) the card is made with what the email
     gives: a postcode can follow, so nobody is lost for want of one. */
  const byEmail = body.how === 'email';
  /* A voicemail (Air Landline emails them): nobody has spoken to them, and there may be no postcode yet. */
  const voicemail = body.how === 'voicemail';
  if (!name) return { error: 'Give their name.' };
  if (!postcode && !byEmail && !voicemail) return { error: 'Give their postcode, so the best times can be worked out.' };
  if (!phone && !email) return { error: 'Give a phone number or an email.' };
  if (body.force !== true) {
    /* The same person already on the board (lib/same-person.js: email, phone, or first name and postcode). */
    const same = await queryOne(`select 'lead' as kind, l.id, l.first_name as name, l.postcode from leads l
        where l.site = $1 and l.closed_at is null and l.stage = 'complete' and not exists (select 1 from jobs j where j.lead_id = l.id)
          and ${sameSql(LEAD('l'), 2)}
       union all
       select 'job', j.id, coalesce(j.customer_name, l.first_name), coalesce(j.customer_postcode, l.postcode) from jobs j left join leads l on l.id = j.lead_id
        where j.site = $1 and j.status = 'booked' and ${sameSql(JOB('j', 'l'), 2)}
       limit 1`, [site, ...sameParams({ email, phone, name, postcode })]);
    if (same) return { same: { kind: same.kind, id: Number(same.id), name: same.name, postcode: same.postcode } };
  }
  const said = String(body.note || '').trim().slice(0, 1000);
  /* A card made from an email starts when the email came, so "waiting since" is true. */
  const at = body.at && !Number.isNaN(Date.parse(body.at)) ? new Date(body.at).toISOString() : new Date().toISOString();
  const entry = byEmail
    ? { at, by, how: 'email', dir: 'in', note: said ? `They emailed: ${said}` : 'They emailed.' }
    : voicemail ? { at, by, how: 'call', dir: 'in', note: said ? `They rang, nobody answered, and left a voicemail: ${said}` : 'They rang and nobody answered.' }
    : { at, by, how: 'call', note: said ? `They rang: ${said}` : 'They rang.' };
  /* An emailed enquiry starts in New (nobody has answered yet); a caller has been spoken to. */
  const row = await queryOne(`insert into leads (site, stage, first_name, postcode, phone, email, address_line1, notes, session_id, source_path, sched_stage, sched_log, created_at, found_us)
      values ($1, 'complete', $2, $3, $4, $5, $6, $7, gen_random_uuid(), $9, $10, $8::jsonb, $11, $12) returning id`,
    [site, name, postcode || '', phone || null, email, String(body.address || '').trim().slice(0, 200) || null, said || null, JSON.stringify([entry]),
      byEmail ? 'email' : 'phone', byEmail || voicemail ? 'new' : 'contacted', at, foundKey(body.foundUs)]);
  return { ok: true, kind: 'lead', id: Number(row.id) };
}

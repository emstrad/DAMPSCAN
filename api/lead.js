/**
 * POST /api/lead
 *
 * Order matters: throttle, honeypot, validate, write, then notify. The database
 * write is the commitment, so nothing after it is allowed to fail the request.
 */
import { query, queryOne } from '../lib/db.js';
import { json, requireMethod, requireSameOrigin, readJson, ipHash, str } from '../lib/http.js';
import { validateLead } from '../lib/validate.js';
import { rateLimit, pruneRateHits, LIMITS } from '../lib/ratelimit.js';
import { siteFor } from '../lib/site.js';
import { sendLeadEmail } from '../lib/lead-email.js';
import { notify } from '../lib/notify.js';
import { enquiryAlert } from '../lib/alert-enquiry.js';
import { textOwners, enquiryText } from '../lib/staff-sms.js';
import { queueText, flushDue } from '../lib/texts.js';
import { alertPartials } from '../lib/daily-alerts.js';
import { cardPartials } from '../lib/partial-cards.js';
import { timesFor, pickTime, saveSurvey } from '../lib/web-booking.js';
import { recordOutcome } from '../lib/form-outcome.js';
import { saveFound } from '../lib/found-us.js';
import { mergeDuplicates } from '../lib/merge-dupes.js';
import { agentFromLead } from '../lib/estate-agents.js';
import { referralFromLead } from '../lib/agent-referrals.js';
import { logSiteError } from '../lib/site-errors.js';
import { deviceFor } from '../lib/attribution.js';
import { londonToday } from '../lib/pipeline.js';
import { labFlag } from '../lib/availability.js';
import { queuePartial } from '../lib/text-nudges.js';
import { priceList } from '../content/prices.js';
import { apply as applyRecruit } from '../lib/recruits.js';

export const config = { runtime: 'nodejs' };

const UPSERT = `
  insert into leads (
    stage, first_name, email, postcode, address_line1, address_line2, town, files,
    phone, issues, role, previous_survey,
    notes, session_id, source_path, referrer, utm, user_agent, ip_hash, site,
    notify_beacon_at
  ) values (
    $1, $2, $3, $4, $5, $6, $7, $8::text[],
    $9, $10::text[], $11, $12,
    $13, $14::uuid, $15, $16, $17::jsonb, $18, $19, $20,
    case when $21::boolean then now() end
  )
  on conflict (session_id, stage) do update set
    updated_at      = now(),
    first_name      = excluded.first_name,
    email           = excluded.email,
    postcode        = excluded.postcode,
    -- coalesce, so the complete submission fills these in without a later
    -- partial from the same session blanking them again.
    address_line1   = coalesce(excluded.address_line1, leads.address_line1),
    address_line2   = coalesce(excluded.address_line2, leads.address_line2),
    town            = coalesce(excluded.town, leads.town),
    -- Same reason, and an array is never null, so cardinality does the work.
    files           = case when cardinality(excluded.files) > 0
                             then excluded.files else leads.files end,
    phone           = coalesce(excluded.phone, leads.phone),
    issues          = case when cardinality(excluded.issues) > 0
                             then excluded.issues else leads.issues end,
    role            = coalesce(excluded.role, leads.role),
    previous_survey = coalesce(excluded.previous_survey, leads.previous_survey),
    notes           = coalesce(excluded.notes, leads.notes),
    source_path     = coalesce(excluded.source_path, leads.source_path),
    referrer        = coalesce(excluded.referrer, leads.referrer),
    utm             = case when excluded.utm = '{}'::jsonb then leads.utm else excluded.utm end,
    user_agent      = coalesce(excluded.user_agent, leads.user_agent),
    ip_hash         = coalesce(excluded.ip_hash, leads.ip_hash),
    site            = excluded.site,
    notify_beacon_at = coalesce(excluded.notify_beacon_at, leads.notify_beacon_at)
  returning id, notified_at, (xmax = 0) as inserted, first_name, postcode, phone, issues`;

export default async function handler(req, res) {
  if (!requireMethod(req, res, 'POST')) return;
  if (!requireSameOrigin(req, res)) return;

  const hash = ipHash(req);
  const body = await readJson(req);
  /* The booking steps after the form have their own allowance, so they never use up the form's. */
  const bucket = ['times', 'pick', 'survey', 'prices'].includes(body && body.op) ? LIMITS.booking : LIMITS.lead;
  const limit = await rateLimit({ ...bucket, ipHash: hash });
  if (!limit.ok) {
    res.setHeader('Retry-After', String(bucket.windowSeconds));
    json(res, 429, { ok: false, error: 'too_many_requests' });
    return;
  }
  pruneRateHits();

  /* After the enquiry: the survey times to pick from, and the pick itself
     (lib/web-booking.js). Here rather than a new file: the plan allows twelve. */
  /* The booking form's survey step (public/assets/bf-need.js): the one price list, before any enquiry exists. */
  if (body.op === 'prices') { json(res, 200, { ok: true, prices: priceList() }); return; }
  /* A surveyor's application from dampsurveyorjobs.co.uk (lib/recruits.js): its own table, never an enquiry. */
  if (body.op === 'apply') {
    try {
      const out = await applyRecruit(body, hash);
      json(res, out.errors ? 400 : 200, out.errors ? { ok: false, errors: out.errors } : { ok: true });
    } catch (err) { console.error('application failed:', err.message); json(res, 500, { ok: false }); }
    return;
  }
  /* "How did you find us?", tapped after the form (lib/found-us.js). */
  if (body.op === 'found') {
    try { const out = await saveFound(body); json(res, out.error ? 400 : 200, { ok: !out.error }); } catch (err) { console.error('found us failed:', err.message); json(res, 500, { ok: false }); }
    return;
  }
  /* Where the booking form ended (lib/form-outcome.js): "Call me to arrange" tapped, told to the team at once. */
  if (body.op === 'outcome') {
    const what = body.what === 'call' ? 'call' : null;
    if (!what) { json(res, 400, { ok: false }); return; }
    try { json(res, 200, await recordOutcome(Number(body.leadId) || 0, what, { sessionId: String(body.sessionId || '') })); }
    catch (err) { console.error('form outcome failed:', err.message); json(res, 500, { ok: false }); }
    return;
  }
  if (body.op === 'times' || body.op === 'pick' || body.op === 'survey') {
    const today = londonToday();
    try {
      const out = body.op === 'survey' ? await saveSurvey({ leadId: body.leadId, sessionId: body.sessionId, choice: body.choice })
        : body.op === 'times'
        ? await timesFor({ leadId: body.leadId, sessionId: body.sessionId, today, days: body.days })
        : await pickTime({ leadId: body.leadId, sessionId: body.sessionId, date: str(body.date, 10), time: str(body.time, 5), ticket: str(body.ticket, 80), today });
      /* Sent before answering: a function can be frozen once it has replied. */
      await flushDue({ limit: 3 }).catch(() => {});
      json(res, out.error ? (out.error === 'not_found' ? 404 : 409) : 200, { ok: !out.error, ...out });
    } catch (err) {
      console.error('web booking failed:', err.message);
      await logSiteError({ site: siteFor(req), kind: 'server_error', path: 'booking ' + str(body.op, 20), message: err.message, sessionId: body.sessionId });
      json(res, 500, { ok: false, error: 'booking_failed' });
    }
    return;
  }

  // Honeypot. Silent success so a bot learns nothing from the response, and
  // nothing at all is written.
  if (str(body.honeypot, 200)) {
    json(res, 200, { ok: true });
    return;
  }

  const site = siteFor(req);
  const { ok, errors, value } = validateLead(body, site);
  if (!ok) {
    /* Kept for us (lib/site-errors.js): which step and field, never what they typed. */
    const keys = Object.keys(errors);
    await logSiteError({ site, kind: 'form_refused', path: str(body.sourcePath, 200), step: body.stage === 'complete' ? 2 : 1,
      field: keys.join(', '), message: errors[keys[0]], device: deviceFor(req.headers['user-agent']), sessionId: body.sessionId });
    json(res, 400, { ok: false, errors });
    return;
  }

  /* Carded as they left (lib/partial-cards.js), then back to finish in the same visit: that
     card goes back to being their half-finished form (Leads still reads it so) and the
     finished form is the new enquiry, carrying anything already logged on the card. */
  const carded = value.stage === 'complete' ? await queryOne(`update leads set stage = 'partial', from_partial = false, sched_stage = null
      where session_id = $1::uuid and stage = 'complete' and from_partial and not exists (select 1 from jobs j where j.lead_id = leads.id)
      returning id, sched_log`, [value.sessionId]).catch(() => null) : null;
  let row;
  try {
    /* A later save of a half-finished form already carded as they left lands on that card. */
    const onCard = value.stage === 'partial' && await queryOne(`select 1 from leads where session_id = $1::uuid and stage = 'complete' and from_partial`, [value.sessionId]).catch(() => null);
    row = await queryOne(UPSERT, [
      onCard ? 'complete' : value.stage,
      value.firstName,
      value.email,
      value.postcode,
      value.addressLine1,
      value.addressLine2,
      value.town,
      value.files,
      value.phone,
      value.issues,
      value.role,
      value.previousSurvey,
      value.notes,
      value.sessionId,
      value.sourcePath,
      value.referrer,
      JSON.stringify(value.utm || {}),
      str(req.headers['user-agent'], 500),
      hash,
      site,
      // Set by the beacon a dropout leaves with, when its email went too. Only
      // ever a note about the email, so a forged true costs nothing.
      body.emailedOnLeave === true
    ]);
  } catch (err) {
    console.error('lead write failed:', err.message);
    await logSiteError({ site, kind: 'server_error', path: 'enquiry save', step: body.stage === 'complete' ? 2 : 1, message: err.message, sessionId: body.sessionId });
    json(res, 500, { ok: false, error: 'write_failed' });
    return;
  }

  const id = row.id;

  // A booked survey is now attributable: stamp the lead onto every event this
  // visitor generated, so the dashboard can credit the channel that produced it.
  if (value.stage === 'complete') {
    try {
      await query('update events set lead_id = $1 where session_id = $2::uuid and lead_id is null', [
        id,
        value.sessionId
      ]);
    } catch (err) {
      console.warn('event attribution back-fill failed:', err.message);
    }
  }

  // The notification email goes from here first, the moment the lead lands,
  // so it no longer depends on the visitor's tab staying open. `emailed` tells
  // the page not to send its own. If this send fails, the reason is stamped
  // and the page sends it as before, reporting to /api/notified, which
  // overwrites the reason with the outcome. Skipped when the lead was already
  // emailed, and for a dropout whose page fired its own email as it closed,
  // because either would be a second copy of the same email.
  /* The quiet save of step 1 (public/assets/partial.js): kept, nobody told yet. */
  const quiet = body.quiet === true && value.stage === 'partial';
  let emailed = false;
  /* The backup email runs beside everything else rather than first: FormSubmit can take its whole
     six seconds, and the customer was waiting on it before the next step showed (the owner, 26 Nov 2026). */
  const mailing = (!quiet && !row.notified_at && body.emailedOnLeave !== true) ? (async () => {
    const sent = await sendLeadEmail({ site, stage: value.stage, value, id });
    try {
      if (sent.ok) {
        await query('update leads set notified_at = now(), notify_error = null where id = $1', [id]);
      } else {
        await query('update leads set notify_error = $2 where id = $1 and notified_at is null',
          [id, 'Server send: ' + sent.error]);
      }
    } catch (err) {
      console.warn('lead email bookkeeping failed:', err.message);
    }
    return sent.ok;
  })().catch(() => false) : null;

  /* A finished enquiry buzzes the phones of whoever holds this business.
     Once only: a complete row is new once per visit. First name and
     district only, because it lands on a lock screen; the number rides in
     the Call button's tel: link and is never shown as text. */
  /* The same person's earlier open enquiry folds into this one (lib/merge-dupes.js). */
  if (carded && row.inserted) await query(`update leads set sched_log = $2::jsonb || coalesce(sched_log, '[]'::jsonb) where id = $1`,
    [id, JSON.stringify([...(carded.sched_log || []), { at: new Date().toISOString(), by: 'Website', how: 'note', note: 'Came back and finished the form.' }])]).catch(() => {});
  /* A file they tried to add after the form and that never arrived (the owner, 7 Dec 2026: Ana's
     previous survey vanished and nobody knew): a line in their history and one to-do to ask for it. */
  const failed = Array.isArray(body.uploadFailed) ? body.uploadFailed.slice(0, 10).map((x) => str(x, 80)).filter(Boolean) : [];
  if (failed.length && value.stage === 'complete') {
    const said = `Tried to add ${failed.length === 1 ? 'a file' : failed.length + ' files'} on the website and ${failed.length === 1 ? 'it' : 'they'} did not come through (${[...new Set(failed)].join('; ')}). Ask them to email ${failed.length === 1 ? 'it' : 'them'}.`;
    await query(`update leads set sched_log = coalesce(sched_log, '[]'::jsonb) || $2::jsonb where id = $1`, [id, JSON.stringify([{ at: new Date().toISOString(), by: 'Website', how: 'note', note: said }])]).catch(() => {});
    await query(`insert into todos (site, lead_id, text, set_by_name, source, for_owners) select $1, $2, $3, 'Website', 'manual', true
        where not exists (select 1 from todos where lead_id = $2 and done_at is null and text like 'Ask % for the file%')`,
      [site, id, `Ask ${str(value.firstName, 40) || 'them'} for the file${failed.length > 1 ? 's' : ''} they tried to send on the website: it did not come through.`]).catch(() => {});
  }
  if (value.stage === 'complete' && row.inserted) {
    /* The agent typed on the form becomes the enquiry's agent at once (Scheduling's Agent section). */
    try { await agentFromLead(id); } catch (err) { console.warn('agent from form failed:', err.message); }
    /* Through an agent's own booking link: put down to them on Growth (lib/agent-referrals.js). */
    try { await referralFromLead(id); } catch (err) { console.warn('agent link failed:', err.message); }
    try { await mergeDuplicates(id); } catch (err) { console.warn('duplicate merge failed:', err.message); }
  }

  if (value.stage === 'complete' && row.inserted) {
    /* Through notify, so ntfy buzzes as well as the staff app: the one alert
       that does not depend on the enquiry email arriving. */
    await notify(enquiryAlert(site, id, row));
    /* And a text to the owners, which arrives whatever ntfy's limit (lib/staff-sms.js). */
    await textOwners(enquiryText(site, id, row));
    /* And the customer's own "thanks, we'll call" text (lib/texts.js), once texts are on. */
    /* With the time picker on, the thanks waits ten minutes: a time booked meanwhile
       makes it unneeded (the booked text says it all), one asked for changes its words. */
    try {
      const waits = await labFlag('booking_slots') && !(await queryOne('select 1 from leads where id = $1 and estate_agent_id is not null', [id]));
      await queueText({ kind: 'enquiry', site, leadId: id, key: 'enquiry', delayMs: waits ? 10 * 60000 : 0 });
      await flushDue({ limit: 3 });
    } catch (err) { console.warn('enquiry text failed:', err.message); }
  }

  /* There is no frequent schedule to catch a form left half done, so a new
     partial is the moment to tell the owner about this business's earlier
     ones that have sat over an hour unfinished. Never blocks the reply on
     failure; the daily run catches whatever this misses. */
  /* The finished form replaces its own quiet draft, which was never a dropout. */
  if (value.stage === 'complete') {
    try { await query(`delete from leads where session_id = $1::uuid and stage = 'partial' and notified_at is null`, [value.sessionId]); }
    catch (err) { console.warn('draft tidy failed:', err.message); }
  }
  /* A half-finished form with a phone: a "can we help?" text ten minutes after they stop (lib/text-nudges.js; dropped if they finish). */
  if (value.stage === 'partial' && row.phone) {
    try { await queuePartial(site, id); } catch (err) { console.warn('partial text failed:', err.message); }
  }
  /* They have left the form: a Scheduling card in New at once, with its one alert (lib/partial-cards.js). */
  if (value.stage === 'partial' && !quiet) {
    try { await cardPartials(site, { id }); } catch (err) { console.warn('partial card failed:', err.message); }
  }
  if (value.stage === 'partial' && row.inserted && !quiet) {
    try { await alertPartials(site); } catch (err) { console.warn('partial alerts failed:', err.message); }
  }

  if (mailing) emailed = await mailing;
  json(res, 200, { ok: true, id, emailed });
}

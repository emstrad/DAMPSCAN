/**
 * /api/admin/scheduling  (lib/scheduling.js)
 *
 *   GET ?card=lead:12                         one customer's history (lib/correspondence.js)
 *   GET [?postcode=&day=&week=]              the board, the free times (with real
 *                                            travel when the caller's postcode is given),
 *                                            and the dispatch day and week (lib/dispatch.js)
 *   POST {op:'move', kind, id, to}            new | contacted | waiting
 *   POST {op:'log', kind, id, how, note}      a call, email, text or note
 *   POST {op:'wanted', kind, id, text}        the times the customer asked for
 *   POST {op:'pencil', kind, id, date, time, surveyor[, force]}  hold a time 48h
 *   POST {op:'unpencil', kind, id}
 *   POST {op:'link', kind:'job', id, leadId}   the same person's enquiry, linked
 *   POST {op:'close_dup', kind:'lead', id}       a second enquiry from the same person
 *   POST {op:'close', kind:'lead', id, reason}    an enquiry that will not become a survey
 *   POST {op:'book', kind, id, date, time, surveyor, surveyType[, extras, pricePounds, force]}
 *   POST {op:'surveyor', kind:'job', id, surveyor[, force]}   who is going on a survey already booked
 *   POST {op:'create', site, name, postcode, phone, email[, address, note, force]}  a caller, as a card
 *
 * Booking an enquiry makes the job through the Jobs route; booking an
 * undated job sets its day and time through the client card's route, so
 * both are checked, audited and alerted exactly as everywhere else. A time
 * outside the surveyor's hours or next to another survey is refused with
 * the reason unless force is sent (the person has checked).
 */
import { json, requireMethod, readJson, str } from '../../http.js';
import { depositState, postponeFacts, postponeNote, saysNoChase } from '../../postponed.js';
import { surveyMinutes } from '../../travel-guard.js';
import { requireScope, surveySites } from '../../access.js';
import { londonToday } from '../../pipeline.js';
import { record } from '../../audit.js';
import { query, queryOne } from '../../db.js';
import { moveToSame } from '../../merge-dupes.js';
import { agentDetails, upsertAgent } from '../../estate-agents.js';
import { afterLeadBooked } from '../../lead-booked.js';
import { loadStaff, isActiveSurveyor } from '../../staff.js';
import { workOnly } from '../../work-only.js';
import { callRoute } from '../../mcp/shared.js';
import { board, cardRow, moveCard, logContact, setWanted, clashFor, STAGES, DAMP } from '../../scheduling.js';
import { freeSlots } from '../../availability.js';
import { CAN_COME_OFF, missedWords } from '../../no-visit.js';
import { day as dispatchDay, week as dispatchWeek } from '../../dispatch.js';
import { bestFits } from '../../best-fit.js';
import { tellPencil } from '../../surveyor-alerts.js';
import { dayFor, setNext } from '../../next-contact.js';
import { liveClaims, claimView } from '../../claims.js';
import { setPencil, clearPencil, bumpOthers } from '../../pencils.js';
import { linkLead } from '../../duplicates.js';
import { createCard } from '../../sched-create.js';
import { changeSurvey } from '../../survey-change.js';
import { changeSurveyor } from '../../surveyor-change.js';
import { ADDABLE, applyExtras } from '../../book-extras.js';
import jobs from './jobs.js';
import clients from './clients.js';
import { byName } from '../../actor.js';
import { factWrong, setBedrooms } from '../../known.js';
import { cardView, bookLinkFor } from '../../card-view.js';

export const config = { runtime: 'nodejs' };

const HOW = { call: 'Called', email: 'Emailed', text: 'Texted', whatsapp: 'WhatsApped', note: 'Note' };

export default async function handler(req, res) {
  if (!requireMethod(req, res, ['GET', 'POST'])) return;
  const scope = await requireScope(req, res);
  if (!scope) return;
  /* Enquiry phone numbers and emails are for managers, not the work login. */
  if (workOnly(scope)) return json(res, 403, { ok: false, error: 'forbidden' });
  try {
    if (req.method === 'GET' && new URL(req.url, 'http://localhost').searchParams.get('card')) {
      /* One customer's whole history, for the Scheduling pop-up. */
      const [k, n] = String(new URL(req.url, 'http://localhost').searchParams.get('card')).split(':');
      const row = await cardRow(k, Number(n), scope.businesses);
      if (!row) return json(res, 404, { ok: false, error: 'not_found' });
      /* Its site, so a link opened in the wrong business can move to the right one (public/staff/schedule.js). */
      return json(res, 200, { ok: true, site: row.site, ...(await cardView(scope, k, Number(n))) });
    }
    if (req.method === 'GET') {
      /* Free damp times and the damp board are no business of someone holding no damp business. */
      const params = new URL(req.url, 'http://localhost').searchParams;
      const sites = surveySites(scope, params);
      if (!sites.length) return json(res, 403, { ok: false, error: 'forbidden' });
      const rates = await query('select key, label, price_pence as "pricePence" from job_rates where active order by position, key');
      const postcode = (params.get('postcode') || '').slice(0, 10) || null;
      const ISO = /^\d{4}-\d{2}-\d{2}$/;
      const onDay = ISO.test(params.get('day') || '') ? params.get('day') : londonToday();
      const weekFrom = ISO.test(params.get('week') || '') ? params.get('week') : onDay;
      const dispatch = { day: await dispatchDay(sites, onDay), week: await dispatchWeek(sites, weekFrom) };
      const free = await freeSlots({ today: londonToday(), days: 14, sites, perSurveyor: true, postcode });
      const b = await board(sites, londonToday());
      /* Where each customer is and the free times nearest work already planned. */
      const live = await liveClaims();
      const { fits } = await bestFits(b.cards, sites, londonToday());
      for (const c of b.cards) Object.assign(c, fits.get(c.kind + ':' + c.id) || { at: null, best: [] }, { claim: claimView(live.of(c.kind === 'job' ? { jobId: c.id, leadId: c.leadId } : { leadId: c.id }), scope) });
      return json(res, 200, { ok: true, today: londonToday(), rates, extras: ADDABLE, free, dispatch, ...b });
    }
    const body = await readJson(req);
    if (body.op === 'create') {
      const made = await createCard(scope, body, byName(scope));
      if (made.error) return json(res, 400, { ok: false, error: made.error });
      if (made.same) return json(res, 200, { ok: true, same: made.same });
      await record({ scope, business: body.site, entity: 'lead', entityId: made.id, action: 'sched_create', after: { said: 'Added by hand from a phone call', group: 'other' } });
      return json(res, 200, { ok: true, kind: made.kind, id: made.id });
    }
    const kind = body.kind;
    const id = Number(body.id);
    const row = await cardRow(kind, id, scope.businesses);
    if (!row) return json(res, 404, { ok: false, error: 'not_found' });
    const audit = (action, after) => record({ scope, business: row.site, entity: kind === 'lead' ? 'lead' : 'job', entityId: id, action, before: null, after });

    /* A booked survey's type and price, changed after booking (lib/survey-change.js). */
    if (body.op === 'survey' && kind === 'job') {
      const out = await changeSurvey(scope, id, { surveyType: body.surveyType, pricePounds: body.pricePounds });
      return json(res, out.ok ? 200 : out.status, out.ok ? out : { ok: false, error: out.error });
    }
    /* And who is going, both surveyors told from the diary alerts after this answer (lib/surveyor-change.js). */
    if (body.op === 'surveyor' && kind === 'job') {
      const { status, ...out } = await changeSurveyor(scope, id, { surveyor: body.surveyor, force: body.force === true });
      return json(res, out.ok ? 200 : status, { ok: false, ...out });
    }
    if (body.op === 'move') {
      if (!STAGES.includes(body.to) || (kind === 'job' && body.to === 'new')) return json(res, 400, { ok: false, error: 'bad_stage' });
      /* Not going ahead can be undone: a cancelled survey comes back to the board with no date. */
      if (kind === 'job') {
        const back = await queryOne("update jobs set status = 'booked', date_set = false, job_time = null where id = $1 and status = 'cancelled' returning id", [id]);
        if (back) await logContact(kind, id, { at: new Date().toISOString(), by: byName(scope), how: 'note', note: 'Brought back after Not going ahead.' }, { moveOn: false });
      }
      await moveCard(kind, id, body.to);
      await audit('sched_move', { stage: body.to });
      return json(res, 200, { ok: true });
    }
    if (body.op === 'log') {
      if (!HOW[body.how]) return json(res, 400, { ok: false, error: 'bad_how' });
      const note = (str(body.note, 500) || '').trim();
      const next = body.next === undefined || body.next === null ? undefined : String(body.next);
      if (next !== undefined && dayFor(next) === undefined) return json(res, 400, { ok: false, error: 'bad_next' });
      await logContact(kind, id, { at: new Date().toISOString(), by: byName(scope), how: body.how, note }, { next });
      await audit('sched_log', { said: `${HOW[body.how]}${note ? ': ' + note : ''}` });
      return json(res, 200, { ok: true });
    }
    if (body.op === 'book_page' && kind === 'lead') { const out = await bookLinkFor(id); return json(res, out.error ? 409 : 200, out.error ? { ok: false, error: out.error } : out); }
    /* What we know, put right by a manager (lib/known.js). */
    if (body.op === 'fact_wrong' || body.op === 'bedrooms') {
      const out = body.op === 'bedrooms' ? await setBedrooms({ kind, id }, body.bedrooms, byName(scope)) : await factWrong({ kind, id }, body.fact, byName(scope));
      if (out.error) return json(res, 400, { ok: false, error: out.error });
      await audit('fact_changed', { said: body.op === 'bedrooms' ? `Set to ${out.said}` : `Marked wrong: ${out.said}` });
      return json(res, 200, { ok: true });
    }
    if (body.op === 'next') {
      /* When to get back to them, set or cleared by hand (lib/next-contact.js). */
      const on = dayFor(String(body.next || ''));
      if (on === undefined || !body.next) return json(res, 400, { ok: false, error: 'bad_next' });
      await setNext(kind, id, on ? { on, why: 'Follow up' } : null);
      await audit('sched_next', { said: on ? `Next contact set for ${on}` : 'No follow-up needed' });
      return json(res, 200, { ok: true });
    }
    if (body.op === 'wanted') {
      await setWanted(kind, id, (str(body.text, 300) || '').trim(), scope.name);
      await audit('sched_wanted', { said: `Times asked for: ${(str(body.text, 300) || '').trim() || 'cleared'}` });
      return json(res, 200, { ok: true });
    }
    if (body.op === 'link' && kind === 'job') {
      const out = await linkLead(scope, id, Number(body.leadId));
      if (out.error) return json(res, 400, { ok: false, error: out.error });
      return json(res, 200, { ok: true });
    }
    if (body.op === 'close' && kind === 'lead') {
      const reason = (str(body.reason, 80) || 'Other').trim();
      await query('update leads set closed_at = now(), closed_reason = $2 where id = $1 and closed_at is null', [id, reason]);
      await audit('close', { said: `Closed from Scheduling: ${reason}` });
      return json(res, 200, { ok: true });
    }
    /* A customer with a job card who is not going ahead: the job is cancelled, never deleted, with the reason in its history. */
    if (body.op === 'close' && kind === 'job') {
      const reason = (str(body.reason, 80) || 'Other').trim();
      /* The time stays: the 48-hour refund rule is measured from it (lib/portal-view.js cancelRule). */
      const missed = await missedWords(id);
      const done = await queryOne("update jobs set status = 'cancelled', date_set = false where id = $1 and " + CAN_COME_OFF + ' returning id', [id]);
      if (!done) return json(res, 400, { ok: false, error: 'Only a survey not done yet can be closed.' });
      await logContact(kind, id, { at: new Date().toISOString(), by: byName(scope), how: 'note', note: `${missed}Not going ahead: ${reason}` }, { moveOn: false });
      await audit('close', { said: `Not going ahead: ${reason}` });
      return json(res, 200, { ok: true });
    }
    if (body.op === 'close_dup' && kind === 'lead') {
      await query("update leads set closed_at = now(), closed_reason = 'duplicate' where id = $1 and closed_at is null", [id]);
      await moveToSame(id);
      await audit('close', { said: 'Closed as a duplicate from Scheduling' });
      return json(res, 200, { ok: true });
    }
    /* Off the diary, not deleted: the card goes back to Waiting for time with
       its history, and the surveyor and the gap are told (lib/activity.js). */
    if (body.op === 'unbook' && kind === 'job') {
      const missed = await missedWords(id);
      const was = await queryOne(`update jobs set status = 'booked', date_set = false, job_time = null, sched_stage = 'waiting' where id = $1 and ${CAN_COME_OFF} and date_set
          returning to_char(job_date, 'Dy DD Mon') as d`, [id]);
      if (!was) return json(res, 400, { ok: false, error: 'Only a booked survey can be unbooked.' });
      await clearPencil(kind, id);
      await logContact(kind, id, { at: new Date().toISOString(), by: byName(scope), how: 'note', note: `${missed || `Unbooked from ${was.d}. `}Waiting for a new time.` }, { moveOn: false });
      await audit('sched_unbook', { said: `Unbooked from ${was.d}` });
      return json(res, 200, { ok: true });
    }
    /* Postponed, date unknown (the owner, 14 Dec 2026; the Postponed column, 18 Dec 2026): off the diary like
       Unbook, into the Postponed column, quiet until its check-in (check: a date, 'none' to wait for them; a
       card that says not to chase waits too), the history saying what really happened to the deposit. No text. */
    if (body.op === 'postpone' && kind === 'job') {
      const facts = await postponeFacts(id);
      if (!facts) return json(res, 404, { ok: false, error: 'not_found' });
      const wait = body.check === 'none' || (!body.check && saysNoChase(facts.note));
      const check = wait ? null : /^\d{4}-\d{2}-\d{2}$/.test(String(body.check || '')) ? body.check : 'default';
      const reason = (str(body.reason, 200) || '').trim() || null;
      const missed = await missedWords(id);
      const was = await queryOne(`update jobs set status = 'booked', date_set = false, job_time = null, sched_stage = 'postponed', postponed_at = now(), postpone_reason = $4,
            postpone_check_on = case when $2 = 'none' then null when $2 = 'default' then (now() at time zone 'Europe/London')::date + 28 else $2::date end,
            next_contact_on = case when $2 = 'none' then null when $2 = 'default' then (now() at time zone 'Europe/London')::date + 28 else $2::date end,
            next_contact_why = case when $2 = 'none' then null else 'Postponed: check in with them' end
          where id = $1 and ${CAN_COME_OFF} and site = any($3::text[])
          returning to_char(postpone_check_on, 'Dy DD Mon') as check_on`, [id, check || 'none', DAMP, reason]);
      if (!was) return json(res, 400, { ok: false, error: 'Only a booked ATi or DampScan survey can be postponed.' });
      await clearPencil(kind, id);
      const dep = depositState(facts);
      const note = missed + postponeNote(dep, was.check_on) + (reason ? ` Why: ${reason}` : '');
      await logContact(kind, id, { at: new Date().toISOString(), by: byName(scope), how: 'note', note }, { moveOn: false });
      await audit('sched_postpone', { said: `Postponed, ${dep.words}` });
      return json(res, 200, { ok: true, checkOn: was.check_on, wait: !was.check_on, deposit: dep, column: 'Postponed', said: note });
    }
    /* The estate agent on an enquiry or a job card, kept once in estate_agents; an empty name clears it. */
    if (body.op === 'agent') {
      const got = agentDetails(body.agent);
      if (got.errors) return json(res, 400, { ok: false, error: Object.values(got.errors)[0] });
      const agentId = got.agent ? await upsertAgent(got.agent) : null;
      await query(`update ${kind === 'lead' ? 'leads' : 'jobs'} set estate_agent_id = $2 where id = $1`, [id, agentId]);
      await audit('sched_agent', { said: got.agent ? `Estate agent: ${got.agent.name}` : 'Estate agent taken off' });
      return json(res, 200, { ok: true });
    }
    if (body.op === 'unpencil') {
      await clearPencil(kind, id);
      await audit('sched_unpencil', { said: 'Pencilled time taken off' });
      return json(res, 200, { ok: true });
    }
    if (body.op === 'book' || body.op === 'pencil') {
      const date = str(body.date, 10);
      const time = str(body.time, 5);
      const surveyor = String(body.surveyor || '').toLowerCase();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time || '')) return json(res, 400, { ok: false, error: 'Pick a day and a time.' });
      await loadStaff();
      if (!isActiveSurveyor(surveyor)) return json(res, 400, { ok: false, error: 'Pick who is going.' });
      const card = kind === 'lead'
        ? await queryOne('select postcode, false as agent from leads where id = $1', [id])
        : await queryOne('select customer_postcode as postcode, awaiting_agent as agent from jobs where id = $1', [id]);
      /* The survey type sets the price, and a booking with no price cannot be saved: say so plainly. */
      if (body.op === 'book' && kind === 'lead' && !str(body.surveyType, 60)) return json(res, 400, { ok: false, error: 'Pick the survey in the Survey box (it sets the price).' });
      if (body.force !== true) {
        const own = await surveyMinutes({ surveyType: str(body.surveyType, 60) || null, extras: Array.isArray(body.extras) ? body.extras : null, jobId: kind === 'job' ? id : null, leadId: kind === 'lead' ? id : null });
        const clash = await clashFor(surveyor, date, time, kind === 'job' ? id : null, card.postcode, own);
        if (clash) return json(res, 400, { ok: false, clash, error: clash });
      }
      if (body.op === 'pencil') {
        /* A buyer waiting on the agent is held until someone lets it go. */
        const held = await setPencil(kind, id, { date, time, surveyor, by: byName(scope), byHand: Boolean(card.agent), forced: body.force === true });
        await audit('sched_pencil', { said: `Pencilled in for ${date} ${time} with ${surveyor}` });
        const who = await queryOne(`select ${kind === 'lead' ? 'first_name' : 'customer_name'} as n, ${kind === 'lead' ? 'postcode' : 'customer_postcode'} as p, site from ${kind === 'lead' ? 'leads' : 'jobs'} where id = $1`, [id]);
        await tellPencil({ surveyor, name: who && who.n, postcode: who && who.p, date, time, by: scope.name, site: who && who.site }).catch(() => {});
        return json(res, 200, { ok: true, byHand: Boolean(card.agent), ...held });
      }
      let out;
      if (kind === 'lead') {
        const l = await queryOne('select site, first_name, postcode, phone, email from leads where id = $1', [id]);
        out = await callRoute(jobs, scope, { method: 'POST', url: '/api/admin/jobs', body: {
          site: l.site, leadId: id, surveyor, surveyType: str(body.surveyType, 60), jobDate: date, jobTime: time, status: 'booked', force: body.force === true,
          customerName: l.first_name, customerPostcode: l.postcode, ...(l.phone ? { customerPhone: l.phone } : {}), ...(l.email ? { customerEmail: l.email } : {}) } });
      } else {
        out = await callRoute(clients, scope, { method: 'POST', url: '/api/admin/clients', body: { id, jobDate: date, jobTime: time, awaitingAgent: false, force: body.force === true } });
        if (out.status < 400) await query('update jobs set surveyor = $2, sched_stage = null where id = $1', [id, surveyor]);
      }
      if (out.status >= 400 || (out.data && out.data.ok === false)) {
        /* A field refused deeper down comes back as errors; the page shows one sentence. */
        const d = out.data || { ok: false };
        return json(res, out.status >= 400 ? out.status : 400, { ...d, error: d.error || Object.values(d.errors || {})[0] || 'That did not save.' });
      }
      await audit('sched_book', { said: `Booked from Scheduling for ${date} ${time} with ${surveyor}` });
      /* An enquiry's agent, chosen extras, hold and anyone sharing the time: one helper for every way of booking. */
      if (kind === 'lead') {
        const bumped = await afterLeadBooked({ leadId: id, surveyor, date, time });
        /* The extras ticked on the form (and any price typed) win over the carry-over. */
        const job = await queryOne('select id from jobs where lead_id = $1 order by id desc limit 1', [id]);
        if (job && (Array.isArray(body.extras) || body.pricePounds != null)) await applyExtras(job.id, { surveyType: str(body.surveyType, 60), extras: body.extras, pricePounds: body.pricePounds });
        /* The page opens the customer card next, for the deposit and their page link. */
        return json(res, 200, { ok: true, bumped, jobId: job ? Number(job.id) : null });
      }
      await clearPencil(kind, id);
      const named = (await queryOne(`select ${kind === 'lead' ? 'first_name' : 'customer_name'} as n from ${kind === 'lead' ? 'leads' : 'jobs'} where id = $1`, [id]) || {}).n;
      const bumped = await bumpOthers({ kind, id, surveyor, date, time, bookedName: named });
      return json(res, 200, { ok: true, bumped, jobId: id });
    }
    return json(res, 400, { ok: false, error: 'unknown_op' });
  } catch (err) {
    console.error('scheduling request failed:', err.message);
    json(res, 500, { ok: false, error: 'scheduling_failed' });
  }
}

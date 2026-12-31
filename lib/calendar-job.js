/**
 * Two reads for Today (calendar.html) beyond the dated events:
 *
 * unbookedFor: work that is agreed but has no day anybody chose. A job always
 * holds a date (it defaults to the day it was made), so date_set (schema.sql)
 * tells a real date from a default; these sit in "Not booked in yet" rather
 * than on the day they happened to be typed in.
 *
 * jobFor: one job as Today's pop-up shows it, so a tap on the timeline can
 * show and act on everything about the job without leaving the page. Money is
 * only included for a business the person manages, as everywhere else.
 */
import { instructs, maySee } from './agent-share.js';
import { textsLive } from './texts.js';
import { moneyOf } from './portal-view.js';
import { refundedPenceSql } from './money-sql.js';
import { depositState, postponeReason } from './postponed.js';
import { askOf } from './page-asks.js';
import { jobStage, settledTodos } from './journey.js';
import { sweepSystemTodos } from './todo-sweep.js';
import { query, queryOne } from './db.js';
import { unitsOf, planOfJob } from './coolright-kit.js';
import { contactOf } from './contact-note.js';
import { checksView } from './site-checks.js';
import { accessView } from './access-info.js';
import { pickedExtras } from './book-extras.js';
import { claimOn, claimView } from './claims.js';
import { knownOf } from './known.js';

/* How the price is made up, for the card's Money line ("£445 survey + £149 drone"); null when it is just the survey's own price. */
function priceParts(r, price) {
  const extras = pickedExtras(r.extras);
  if (!extras.length || r.rate_price_pence == null) return null;
  const parts = [{ label: 'survey', pence: Number(r.rate_price_pence) }, ...extras.map((x) => ({ label: x.name.toLowerCase().replace(/ check$/, ''), pence: x.price * 100 }))];
  return { parts, byHand: parts.reduce((t, x) => t + x.pence, 0) !== price };
}

const day = (v) => (v == null ? null : String(v).slice(0, 10));
const hhmm = (v) => (v ? String(v).slice(0, 5) : null);

export async function unbookedFor(sites) {
  const rows = await query(
    `select j.id, j.site, j.status, j.job_date::text as job_date, j.customer_name, j.customer_postcode, b.payout_model
       from jobs j join businesses b on b.slug = j.site
      where j.site = any($1::text[]) and j.job_time is null
        and ((j.status = 'booked' and not j.date_set)
          or (j.status = 'quoted' and (j.quote_accepted_at is not null or j.won_at is not null) and not j.date_set))
      order by j.created_at desc limit 60`, [sites]);
  return rows.map((r) => ({ kind: 'job', id: Number(r.id), site: r.site, status: r.status, date: null, time: null,
    customerName: r.customer_name, postcode: r.customer_postcode, quoted: r.payout_model !== 'damp', dateSet: false }));
}

/* A survey booked by phone or by the assistant has no web enquiry, so its
   address lives on the job itself (customer_address); an enquiry's address is
   in its own fields. Reading only the enquiry left those jobs with no address
   and no way to navigate there. */
function addressOf(r) {
  const pc = r.customer_postcode || '';
  if (r.customer_address) {
    const a = String(r.customer_address).trim();
    return a.toUpperCase().replace(/\s/g, '').includes(pc.toUpperCase().replace(/\s/g, '')) ? [a] : [a, pc].filter(Boolean);
  }
  return [r.address_line1, r.address_line2, r.town, pc].filter(Boolean);
}

/* Does the agent on the card see the report: they pay, or the customer said yes (lib/agent-share.js). */
function reportFor(r) {
  const a = { id: r.estate_agent_id, email: r.agent_email, website: r.agent_site };
  return { pays: instructs(r, a), sees: maySee(r, a) };
}

export async function jobFor(scope, sites, id) {
  const r = await queryOne(
    `select j.id, j.site, j.status, j.job_date::text as job_date, j.job_time, j.date_set, j.postponed_at, j.next_contact_on::text as next_contact_on, j.customer_name, j.customer_postcode,
            coalesce(j.customer_phone, l.phone) as phone, coalesce(j.customer_email, l.email) as email, j.note, j.awaiting_agent, j.sched_stage,
            j.deposit_paid_at, j.paid_at, j.survey_sent_at, j.report_path, j.report_name, j.report2_path, j.report2_name, j.report_ready_at, j.report_held, j.report_submitted_by, j.pencil_date, j.pencil_until, j.pencil_time, j.pencil_surveyor, j.survey_price_pence, j.remedial_pence, j.invoice_net_pence,
            j.quote_accepted_at, j.won_at, j.commissioned_on::text as commissioned_on, j.commission_engineer, j.fgas_ref,
            j.leak_check_on::text as leak_check_on, j.pressure_test, l.address_line1, l.address_line2, l.town, b.payout_model, b.name as business_name,
            j.customer_address, j.surveyor, j.lead_id, j.survey_type, r.label as survey_label, l.notes as lead_notes, l.issues as lead_issues, coalesce(l.files, '{}') || coalesce(j.customer_files, '{}') || coalesce(j.customer_quotes, '{}') as lead_files, j.on_way_at, j.move_request, j.sched_log, j.site_checks, j.extras, j.agent_access, j.access_name, j.access_phone, j.access_info, j.agent_instructs, j.agent_share, j.estate_agent_id, l.estate_agent_id as lead_agent, l.referred_by, a.website as agent_site, r.price_pence as rate_price_pence,
            a.name as agent_name, a.branch as agent_branch, a.phone as agent_phone, a.email as agent_email,
            coalesce((select sum(p.amount_pence) from job_payments p where p.job_id = j.id), 0) as received, j.tick_deposit_pence, j.tick_paid_pence,
            coalesce((select sum(p.amount_pence) from job_payments p where p.job_id = j.id and p.label <> 'refund'), 0)
              + coalesce((select sum(b.amount_pence) from bank_transactions b where b.job_id = j.id and b.amount_pence > 0), 0) as paid_pence,
            ${refundedPenceSql('j')} as refunded_pence, j.postpone_check_on::text as postpone_check_on, j.postpone_reason
       from jobs j join businesses b on b.slug = j.site left join leads l on l.id = j.lead_id
       left join job_rates r on r.key = j.survey_type left join estate_agents a on a.id = j.estate_agent_id
      where j.id = $1 and j.site = any($2::text[])`, [id, sites]);
  if (!r) return null;
  const money = scope.isAdmin || scope.levels[r.site] === 'manage';
  const damp = r.payout_model === 'damp';
  /* The system's own to-dos that are done close before the card shows them. */
  await sweepSystemTodos({ jobId: Number(r.id) }).catch(() => 0);
  const maybeDone = await settledTodos(Number(r.id));
  const todos = await query(
    `select t.id, t.text, t.due_on::text as due_on, p.name as for_name from todos t left join people p on p.id = t.for_person_id
      where t.job_id = $1 and t.done_at is null order by t.due_on nulls last, t.id limit 20`, [id]);
  const photos = await query('select id, path_thumb is not null as thumb, caption from job_photos where job_id = $1 order by id limit 60', [id]);
  const price = Number(r.survey_price_pence || 0) + Number(r.remedial_pence || 0);
  /* CoolRight's pop-up also shows the kit on the wall and the service plan. */
  const coolright = r.site === 'ac' ? {
    units: await unitsOf(Number(r.id)), plan: await planOfJob(Number(r.id)),
    commission: { commissionedOn: r.commissioned_on, engineer: r.commission_engineer, fgasRef: r.fgas_ref, leakCheckOn: r.leak_check_on, pressureTest: r.pressure_test }
  } : null;
  return {
    id: Number(r.id), site: r.site, business: r.business_name, status: r.status, quoted: !damp,
    date: day(r.job_date), time: hhmm(r.job_time), dateSet: Boolean(r.date_set), postponed: r.postponed_at && !r.date_set ? { at: r.postponed_at, checkOn: r.postpone_check_on || null, reason: postponeReason(r), ...(money ? { deposit: depositState(r) } : {}) } : null, accepted: Boolean(r.quote_accepted_at || r.won_at),
    customerName: r.customer_name, postcode: r.customer_postcode, ...contactOf(r.phone, r.email, r.note), note: r.note,
    address: addressOf(r), surveyType: r.survey_label || null, surveyKey: r.survey_type || null, surveyor: r.surveyor || null,
    agent: r.agent_name ? { name: r.agent_name, branch: r.agent_branch, phone: r.agent_phone, email: r.agent_email, ...(money ? reportFor({ ...r, customer_email: r.email }) : {}) } : null,
    lead: r.lead_id ? { notes: r.lead_notes || null, issues: r.lead_issues || [] } : null,
    files: (r.lead_files || []).map((path) => ({ path, name: path.split('/').pop(), image: /\.(jpe?g|png|gif|webp|heic)$/i.test(path) })),
    photos: photos.map((p) => ({ id: Number(p.id), thumb: p.thumb, caption: p.caption })),
    /* What they sent and what it shows, read before the visit (lib/known.js). */
    known: damp ? await knownOf({ kind: 'job', id: Number(r.id) }).catch(() => null) : null,
    /* What to check at the property, for whoever goes (lib/site-checks.js). */
    siteChecks: damp ? checksView(r.site_checks, r.extras) : null,
    /* Getting in: keys, the agent meeting us, the seller or tenant, and the day's details (lib/access-info.js). */
    access: damp ? accessView(r) : null,
    onWayAt: r.on_way_at || null, moveAsked: r.move_request && !r.move_request.rebook && r.move_request.from === `${day(r.job_date)} ${hhmm(r.job_time)}` ? { date: r.move_request.date, time: r.move_request.time } : null,
    awaitingAgent: Boolean(r.awaiting_agent), ...(money ? { depositPaid: damp ? moneyOf(r).depositPaid : Boolean(r.deposit_paid_at), paid: Boolean(r.paid_at) } : {}), reportSent: Boolean(r.survey_sent_at),
    /* The report: its file, made ready (texts and unlocks their page once paid), held back. */
    report: damp ? { file: r.report_path ? (r.report_name || r.report_path.split('/').pop()) : null, file2: r.report2_path ? (r.report2_name || r.report2_path.split('/').pop()) : null, ready: Boolean(r.report_ready_at), held: Boolean(r.report_held), submittedBy: r.report_submitted_by || null } : null,
    textsOn: textsLive(),
    /* Who has this customer (lib/claims.js): the managers' to see and take. */
    claim: money ? claimView(await claimOn({ kind: 'job', id: Number(r.id) }), scope) : null,
    /* Their latest page message with nothing logged by us since, for the Reply box. */
    pageMessage: damp && money ? ((a) => (a && a.what === 'message' ? { text: a.full || a.text, at: a.at, count: a.count } : null))(askOf({ ...r, move_request: null })) : null,
    /* What has come in, worked out as the customer's page does (lib/portal-view.js moneyOf), so the card and their page agree. */
    money: money ? (damp ? { pricePence: price, depositPence: Math.ceil(Number(r.survey_price_pence || 0) / 2), paidPence: moneyOf(r).paidPence, heldPence: moneyOf(r).heldPence, refundedPence: moneyOf(r).refundedPence, parts: priceParts(r, price) }
      : { pricePence: Number(r.invoice_net_pence || 0), receivedPence: Number(r.received) }) : null,
    coolright, stage: damp ? jobStage(r) : null,
    pencil: r.pencil_date ? { date: String(r.pencil_date instanceof Date ? r.pencil_date.toISOString() : r.pencil_date).slice(0, 10), time: r.pencil_time ? String(r.pencil_time).slice(0, 5) : '', surveyor: r.pencil_surveyor } : null,
    /* To-dos that look done now, offered to clear (never cleared without asking). */
    maybeDone,
    /* Each to-do once: one that looks done is asked about above, not listed again. */
    todos: todos.filter((t) => !maybeDone.some((d) => d.id === Number(t.id))).map((t) => ({ id: Number(t.id), text: t.text, dueOn: t.due_on, forName: t.for_name }))
  };
}

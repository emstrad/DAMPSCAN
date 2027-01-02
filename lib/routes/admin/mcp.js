/**
 * POST /api/admin/mcp
 *
 * The staff area as a Model Context Protocol server, for ChatGPT, Claude or
 * any assistant that speaks it. Streamable HTTP, answered as plain JSON: one
 * JSON-RPC request in, one answer out, nothing kept between calls, which is
 * what a serverless function can do and all the protocol needs here.
 *
 * Every call carries a bearer token from the sign-in in oauth.js. The token
 * is turned into the person's scope exactly as a browser session is, so the
 * assistant sees what that person sees and nothing else. Without a valid
 * token the answer is 401 with the address of the sign-in instructions, which
 * is how the assistant knows to start the sign-in.
 *
 * Changes are the tools marked as writes in lib/mcp/, each of which runs the
 * staff route that makes the same change on screen, so it is validated,
 * scoped and audited under the person's name exactly as a tap would be.
 */
import { whereNow, settledTodos } from '../../journey.js';
import { createHash } from 'node:crypto';
import { queryOne } from '../../db.js';
import { json } from '../../http.js';
import { scopeFor } from '../../access.js';
import { TOOLS } from '../../mcp/tools.js';
import { handOn } from '../../mcp/any-tools.js';
import { toolAllowed, REFUSED } from '../../work-only.js';
import { trimmed, reasonOf } from '../../mcp/shared.js';
import { resolveJobArgs, ownId } from '../../mcp/find-job.js';
import { cardOf, snapshot, difference, changedLine } from '../../mcp/changed.js';
import { NOTE_CARRIERS, notesFor } from '../../mcp/note-tools.js';
import { saveFailure } from '../../todos.js';
import { changeOf, closeFailed } from '../../failed-changes.js';
import { heldFrom, claimOn } from '../../claims.js';
import { agentOf, adoptOld } from '../../assistant-signins.js';
import { sha, originOf } from './oauth.js';
import { hideLinks, READ_ONLY_REFUSED, READ_ONLY_INSTRUCTIONS } from '../../read-only-client.js';
import { actorStore } from '../../actor.js';

export const config = { runtime: 'nodejs' };

const PROTOCOL = '2025-06-18';
const INSTRUCTIONS = 'The staff area for ATi Damp Survey and DampScan (damp surveys), Verge Roofing (roofing) and CoolRight (air conditioning). ' +
  'You are Dot, who runs the survey businesses day to day. At the start of each session call my_setup (who you are, what changed in the brain, where the business is now), read whatever it marks changed, and call dot_manual: it is your operating manual, says what you may do without asking (it overrides the read-back rule below for those actions), and gives the rollout plan. my_setup also names tools added or changed lately: any you cannot see in your own list, run with look (reads) or do (changes) by name. Whenever you need a tool, access, data or rule you do not have, call ask_for_more and carry on with the nearest thing you can do; my_requests shows the answers. ' +
  'Amounts ending in Pence are pennies: divide by 100 for pounds. Dates are London time. Customer details are private: do not repeat them outside this conversation. ' +
  'You can read everything this person can see: what needs doing, enquiries, jobs, quotes, the calendar, insights, ratings, over-budget jobs, pages to write and the bank. ' +
  'You can also do the day\'s work: find, add and update clients (a client is the customer on a job; create_job can reuse an existing client), start a job, move it along the board, book it, add notes, costs, time and miles; build a quote from a spoken description ' +
  '(you match it to the price book from list_price_book, then send structured lines to build_quote_from_words), add or remove quote lines, apply templates; ' +
  'create an invoice and get the quote or invoice link; get a customer message (on my way, rating ask, follow-up, reminder, invoice, yearly) as words with WhatsApp, text and email links for the person to tap, then mark it sent; ' +
  'write and publish a job\'s project page and get its Google post; match bank payments to jobs; and mark deposits, paid in full and reports sent, and change a booked damp survey\'s type or price (set_survey, read back the old and new first) or who surveys it (set_surveyor, e.g. "Change Ruth to Ronnie"; the date and time stay as they are), mark a damp survey as awaiting estate agent confirmation (set_awaiting_agent; setting a time with move_job clears it). ' +
  'Nothing is sent from this server. Dot, the owners\' assistant, replies to customers through its own mail connector, and only with words check_reply cleared, as dot_manual says (prepare_reply, check_reply, send exactly what it gives back, reply_sent); any other assistant drafts and the person sends or taps a link. ' +
  'If a reply includes notes_from_scott, tell the person first, word for word, before anything else, then offer what the note suggests. When they answer, call dismiss_note. Never repeat a note after it is dismissed. ' +
  'Except where dot_manual says you may act yourself: before any change, read back exactly what will happen (customer name, postcode, amounts) and wait for a yes. Never ask the person for a job number: they never see one. Pass the customer\'s name and/or postcode wherever a job is needed; a change needs them exactly (full name and full postcode, or their email or phone, never a close match): if nothing matches exactly it changes nothing and lists the near matches, and if several match, describe them and ask which. Every change says back whose card changed, each field before and after: read it back. ' +
  'Website enquiries: find_enquiry, close_enquiry (with a reason such as booked elsewhere, not interested, spam, duplicate, no response), reopen_enquiry, and delete_enquiry (managers only; confirm the delete first). ' +
  'After booking a customer who came from a web enquiry, link the enquiry (lead_id on create_job, from find_enquiry) so it shows as converted; close leftovers. ' +
  'At the start of a conversation, if the person asks what is new, what has happened, or says catch me up, call catch_up and say its summary first, then each group. ' +
  'The brain: whats_next is every open customer with one next step (the What\'s next page); customer_story tells one customer\'s whole record (every change, every email read whole, what is owed, the next step); a question the brain asks (such as looks paid) is answered with answer_brain_question only after the person says yes or no. morning_brief gives every figure for the ATi morning brief page; a scheduled inbox sweep ends by calling sweep_done with what it did and everyone still waiting (or the problem that stopped it). ' +
  'For a day\'s work: brief_me before the day (addresses, phones, what is owed), job_done after a visit, wrap_up_day at the end of it, week_review for how the week went, who_is_on for who is free, handover_job to pass a job to a colleague, log_call after a phone call (or an email or text, with how; it also goes on the Scheduling board and sets when to get back to them: two working days unless they say tomorrow, next week, a date or no follow-up), pencil_in to hold a time offered to a customer for 48 hours (held until let go for a buyer waiting on the agent). The Scheduling page is where every ATi and DampScan customer is worked: each answer about one carries scheduler (their stage: New, Contacted, Waiting for time, Waiting on agent, Pencilled, Booked, Surveyed, Report sent, Report to send, Paid, Gone cold, Closed, Cancelled, and where that sits on the page). Say it back after every change ("Kim is now Booked: on Today and the day lane"). An enquiry can go straight to booked (create_job with its lead_id) or to waiting on the agent (create_job then set_awaiting_agent); move_on_board puts someone not yet booked in New, Contacted, Waiting for time or Gone cold, takes a booked survey off the diary (unbook), or closes a customer as not going ahead with a reason (never deleted; moving a cancelled survey to waiting brings it back). set_estate_agent takes enquiry words for someone not booked yet. For the estate agent: agent_portal_link gives their own page link opening on one survey (every property of theirs, never another agent\'s), agent_quick_book_link their link to book the next property in a minute (and buyerLink for a buyer to book themselves), agent_portal_settings shows or hides the buyer\'s page (payment details) on it or replaces a link, agent_logo puts their own logo on it (from their website, an image address or an uploaded file, after a yes); nothing is sent, the person sends the link. When an answer has todosLookDone, ask the person whether to tick each off (complete_todo); never tick them without a yes. A damp survey time inside the drive to or from that surveyor\'s other surveys is refused with the reason: read it out and only send force true if they say book it anyway, customer_history for anything a customer has had before. ' +
  'The websites in Google, for the owners: seo_view (pages nearly on page one, seen and not clicked, not listed, and how past changes did), seo_propose (one change in full, for an owner to say yes to on Company, SEO), seo_live (Claude Code, once it is on the site). ' +
  'The company, for the owners: company_overview (what needs an owner now and the year heading for), company_money (money, where it went, who gets what, card fees, tax and VAT, for this month, last month or the company year), pay_book (who is owed what, or one person\'s statement), paying_yourselves (dividend to take now, mileage, the seven steps, dates), accountant_view (what to put right, filing dates, questions for the accountant), growth_view (Google Ads, sources, the booking form) and company_week (the Monday briefing); survey_split, move_pay and undo_pay_move for who gets what on one survey (a change: read it back first). The same figures as the Company pages; company money only. Tax points are prompts for the accountant, never advice. ' +
  'Writing for a customer: at the start of any drafting or message task call get_playbook and write in that style; draft_message gives the facts and any ready message, then links_for gives tap-to-send links for the final words. When the owner says "remember that we always..." or similar, read it back and save it with save_playbook_note. ' +
  'What to check: whenever you draft or file an email that settles what a survey should cover, offer set_site_checks with the short list the surveyor needs on the visit, drawn from the whole conversation, and save it on their yes. ' +
  'Survey reports: when the person uploads a report in the chat, attach_report saves it on the client\'s card; then, while the owners have the Lab trial on, read its findings back and save them with save_findings once they say yes. report_release marks it ready (the customer is texted), holds it (locked on their page, no texts) or lets it go. customer_page gives a customer\'s private page link to send them (the person sends it) and what they did there. company_details reads the company\'s own details from Settings (owners only); never ask for or store a password. For the final email, call get_report_file and use the person\'s own Outlook connector to create a draft to the customer with the file attached (Dot sends it itself where dot_manual says). ' +
  'Monday briefing: owner_briefing, then say per business what changed and what needs a decision. Inbox sweep ("sweep my inbox", or a morning task): read the person\'s recent Outlook emails through their own connector and skip newsletters and anything not about a customer. For every customer email, straight away and without asking (the owners\' choice: these only record): call match_email; file it whole with log_email (ref, direction, subject, the words, when) only on its fileOn card; with no fileOn but possible matches, file nothing and list that email for the owners with who it might be; if nobody matches, add_enquiry with their name, email, phone, postcode, address and what they want (no surveyor needed), then file it on the new card. A filing found wrong is taken off with unfile_email straight away and filed on the right card. Never stop for a missing surveyor or postcode: add the card and say what is missing. Then give one numbered list of what each email asks for that changes something (book, move, pencil in a time, mark paid, draft a reply in the playbook\'s style) and do only the ones they say yes to. ' +
  'You may look at the person\'s sent emails through their own Outlook connector, if they have one, to learn their tone; summarise the style, confirm it with them, then save it to the playbook so every colleague\'s assistant writes the same way. Reports: you write the wording, save_report_draft keeps it on the job. ' +
  'When the person asks what you can do, call what_can_you_do and list it plainly. When they ask for something no tool does, check what_can_you_do and say plainly that you cannot, then offer the closest thing you can do. ' +
  'Two Dots work side by side (Scott\'s and Tom\'s), equals. Answer customers the way they came: one who emailed gets the full answer by email first, and a WhatsApp is only a nudge two working days later (claim with by whatsapp first). Before you answer, book or write for a customer, claim them; if somebody else has them (whoHasIt), leave them alone; let_go when done. When your person says they are taking an enquiry, claim it with for_person true; if that says this connection has no owner yet, call connection_code and show your person the code. todays_enquiries is who has and has not been contacted, for the 5pm update. ' +
  'There is a shared to-do list between staff. At the start of a conversation, call list_todos and mention anything open, saying who set it and when. ' +
  'When someone asks you to remind or tell a colleague something, call add_todo with their words exactly as said (not summarised), for that colleague by first name. ' +
  'add_todo answers with a said line: tell the person exactly that, so they know it went on the list. When the person says they have done something that is on the list, call complete_todo. A change that fails is saved to their list automatically; say so.';

export const INSTRUCTIONS_FOR_TEST = INSTRUCTIONS;

function unauthorised(req, res) {
  res.setHeader('WWW-Authenticate', `Bearer resource_metadata="${originOf(req)}/.well-known/oauth-protected-resource"`);
  json(res, 401, { error: 'invalid_token', error_description: 'Sign in to the staff area to connect.' });
}

/** The person behind a bearer token, as a scope, or null. */
export async function scopeFromToken(req) {
  const m = /^Bearer\s+(\S+)$/i.exec(String(req.headers.authorization || ''));
  if (!m) return null;
  const used = () => queryOne(
    `update mcp_tokens set last_used_at = now() where token_hash = $1 and kind = 'access' and revoked_at is null and expires_at > now()
     returning person_id, shared, signin_id`, [sha(m[1])]);
  let row = await used();
  if (row && !row.signin_id) { await adoptOld(); row = await used(); }
  if (!row) return null;
  /* Scott's Dot and Tom's Dot on one login are still two assistants, each its own sign in (lib/assistant-signins.js):
     the brain marks what each has read, the board and outreach record say who acted, and whose it is was said by that
     owner on Settings, never by its name. A sign in that has been removed is no sign in. */
  const agent = await agentOf(row.signin_id);
  if (!agent) return null;
  const scope = await scopeFor(row.shared ? { person: false, name: 'Owners' } : { person: true, sub: Number(row.person_id) });
  /* Marked so alerts can say a change came through the assistant. */
  return scope && (scope.isAdmin || scope.businesses.length) ? { ...scope, ...agent, viaAssistant: true } : null;
}

const ok = (id, result) => ({ jsonrpc: '2.0', id, result });
const err = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

export async function callTool(scope, params) {
  const tool = TOOLS.find((t) => t.name === params.name);
  if (!tool) return { content: [{ type: 'text', text: `There is no tool called ${params.name}.` }], isError: true };
  if (!toolAllowed(scope, tool)) return { content: [{ type: 'text', text: scope.readOnly ? READ_ONLY_REFUSED : REFUSED }], isError: true };
  /* look and do run another tool by its name (lib/mcp/any-tools.js), as if it had been called itself. */
  const next = await handOn(scope, params);
  if (next && next.error) return { content: [{ type: 'text', text: JSON.stringify(next.error) }], structuredContent: next.error, isError: true };
  if (next) return callTool(scope, next);
  /* Whatever a tool answers, a job in it is trimmed to what this person may see of the money. */
  const args = params.arguments || {};
  const resolved = await resolveJobArgs(scope, args, tool);
  if (resolved.error) {
    const saved = await keepFailure(scope, tool, args, resolved.error);
    return { content: [{ type: 'text', text: JSON.stringify(resolved.error) }, ...saved], structuredContent: resolved.error, isError: true };
  }
  /* Somebody else has this customer (lib/claims.js): this Dot leaves them alone. */
  /* A board message, a to-do or a reply by its own number is never the job with that number (30 Dec 2026). */
  const { id: own, ...rest } = resolved.args;
  const cardArgs = ownId(tool) ? rest : resolved.args;
  const about = cardOf(cardArgs) || refCard(cardArgs);
  const held = about ? await heldFrom(scope, tool.name, about) : null;
  if (held) return { content: [{ type: 'text', text: held }], structuredContent: { ok: false, code: 'held', error: held }, isError: true };
  /* Tools that skip the routes (the to-do list) still name who acted. */
  const card = tool.annotations && tool.annotations.readOnlyHint === false ? cardOf(cardArgs) : null;
  const was = await snapshot(card).catch(() => null);
  const raw = await actorStore.run({ scope }, () => tool.run(scope, resolved.args));
  const seen = trimmed(raw, scope), { status } = seen, data = scope.readOnly ? hideLinks(seen.data) : seen.data;
  const failed = status >= 400 || (data && data.ok === false);
  /* Whose card changed, each field before and after, so a wrong card is plain at once. */
  const diff = was ? difference(card, was, await snapshot(card).catch(() => null)) : null;
  if (diff && data && typeof data === 'object' && !Array.isArray(data)) data.changed = diff;
  /* Scott's notes reach only the person they are for, and only through their own assistant. */
  if (!failed && NOTE_CARRIERS.has(tool.name) && data && typeof data === 'object' && !Array.isArray(data)) {
    const notes = await notesFor(scope).catch(() => []);
    if (notes.length) data.notes_from_scott = notes;
  }
  /* Every answer about an ATi or DampScan customer says where they now are on Scheduling. */
  if (!failed && data && typeof data === 'object' && !Array.isArray(data)) await placeOf(data, cardArgs, tool.name);
  const saved = failed ? await keepFailure(scope, tool, args, data, jobOf(cardArgs), about) : [];
  /* The same change having now gone through ticks off the failure it left (lib/failed-changes.js). */
  if (!failed && tool.annotations.readOnlyHint === false) await closeFailed(scope, changeOf(tool.name, args, about)).catch((e) => console.warn('failed changes not checked:', e.message));
  /* A plain sentence first when the tool has one ("Added to Scott's to-do
     list."), so the assistant reports the outcome rather than guessing at it
     from the JSON. */
  const line = changedLine(diff, failed);
  const said = [...(data && typeof data.said === 'string' ? [{ type: 'text', text: data.said }]
    : failed ? [{ type: 'text', text: `That did not go through: ${reasonOf(data)}` }] : []), ...(line ? [{ type: 'text', text: line }] : [])];
  return {
    /* A page of a customer's report or a photo, to be looked at (lib/mcp/case-tools.js). */
    content: [...said, { type: 'text', text: JSON.stringify(data) }, ...(raw.pictures || []).map((p) => ({ type: 'image', ...p })), ...saved],
    ...(data && typeof data === 'object' && !Array.isArray(data) ? { structuredContent: data } : {}),
    isError: failed
  };
}

/* The to-do tools' id is the to-do's: their customer is the one on the to-do, never a job by that number. */
const TODO_TOOLS = new Set(['add_todo', 'complete_todo', 'reopen_todo', 'list_todos']);

async function placeOf(data, args, toolName = '') {
  try {
    const card = data.card || {};
    const todo = TODO_TOOLS.has(toolName);
    const jobId = todo ? (data.todo && data.todo.jobId) || null
      : card.kind === 'job' ? card.id : (data.job && Number.isInteger(Number(data.job.id)) ? Number(data.job.id) : jobOf(args));
    const leadId = todo ? (data.todo && data.todo.leadId) || null : card.kind === 'lead' ? card.id : Number.isInteger(args.lead_id) ? args.lead_id : null;
    const where = (jobId || leadId) ? await whereNow({ jobId, leadId }) : null;
    if (!where) return;
    data.scheduler = where;
    /* And who has them, so the other Dot and the other owner leave them alone. */
    const has = await claimOn(jobId ? { kind: 'job', id: jobId } : { kind: 'lead', id: leadId });
    if (has) data.whoHasIt = { name: has.by_name, until: has.until };
    /* To-dos the change looks to have done: ChatGPT asks before ticking them (complete_todo). */
    const done = jobId ? await settledTodos(jobId) : [];
    if (done.length) data.todosLookDone = done;
    if (typeof data.said === 'string') data.said += ` Now: ${where.stage} (${where.scheduling}).`;
  } catch (e) { console.warn('could not say where it is:', e.message); }
}

/* An enquiry being booked (lead_id), or a tool that keeps its own ref. */
function refCard(args) {
  if (Number.isInteger(args.lead_id)) return { kind: 'lead', id: args.lead_id };
  const m = /^(job|lead):(\d{1,9})$/.exec(String(args.ref || ''));
  return m ? { kind: m[1], id: Number(m[2]) } : null;
}

const jobOf = (args) => ['id', 'job', 'job_id', 'client_job_id'].map((k) => args[k]).find(Number.isInteger) || null;

/**
 * A change that did not go through goes on the person's to-do list, so it is
 * not lost when the chat ends. Reads are not kept (nothing was asked to
 * change), nor the to-do tools themselves, nor "which of these jobs?", which
 * is a question the assistant is about to ask rather than a failure.
 */
async function keepFailure(scope, tool, args, data, jobId = null, card = null) {
  if (scope.readOnly || tool.annotations.readOnlyHint || /todo|^name_me$|^connection_code$/.test(tool.name)) return [];
  const error = reasonOf(data);
  /* "Which one?" is a question for the person, not a failure to chase. */
  if (/^More than one (job|card|enquiry) matches|^No (customer|enquiry) matches .* exactly|is an enquiry with no survey booked|has this( \(.*\))?\. Leave it with them|You do not have this one|has no owner yet/.test(error)) return [];
  try {
    await saveFailure(scope, { title: tool.title, args, error, jobId, tried: changeOf(tool.name, args, card) });
    return [{ type: 'text', text: 'Saved to your to-do list.' }];
  } catch (e) {
    console.warn('could not save failed action:', e.message);
    return [];
  }
}

/* The version follows the tool list, so an assistant that keeps a copy of
   the list by version sees a new one whenever a tool is added or changed. */
const VERSION = '1.' + createHash('sha256').update(JSON.stringify(TOOLS.map(({ run, ...t }) => t))).digest('hex').slice(0, 8);

async function answer(scope, msg) {
  const { id, method, params = {} } = msg || {};
  if (!method) return err(id ?? null, -32600, 'Invalid request');
  if (id === undefined || id === null) return null; // a notification: nothing to say back
  if (method === 'initialize') {
    return ok(id, { protocolVersion: params.protocolVersion || PROTOCOL, capabilities: { tools: { listChanged: true } },
      serverInfo: { name: 'staff-area', title: 'Staff area', version: VERSION }, instructions: scope.readOnly ? READ_ONLY_INSTRUCTIONS : INSTRUCTIONS });
  }
  if (method === 'ping') return ok(id, {});
  if (method === 'tools/list') return ok(id, { tools: TOOLS.filter((t) => toolAllowed(scope, t)).map(({ run, ...t }) => t) });
  if (method === 'tools/call') {
    try { return ok(id, await callTool(scope, params)); } catch (e) {
      console.error('mcp tool failed:', params.name, e.message);
      const tool = TOOLS.find((t) => t.name === params.name);
      const saved = tool ? await keepFailure(scope, tool, params.arguments || {}, 'the server hit an error') : [];
      return ok(id, { content: [{ type: 'text', text: 'That did not work. Try again in a moment.' }, ...saved], isError: true });
    }
  }
  return err(id, -32601, `Method not found: ${method}`);
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return json(res, 405, { error: 'Use POST' });
  }
  const scope = await scopeFromToken(req);
  if (!scope) return unauthorised(req, res);
  /* A signed report link must go back to the deployment that signed it (lib/report-file.js). */
  scope.origin = originOf(req);
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch { body = null; } }
  if (body === undefined) {
    let raw = '';
    for await (const c of req) { raw += c; if (raw.length > 65536) break; }
    try { body = JSON.parse(raw); } catch { body = null; }
  }
  if (!body || typeof body !== 'object') return json(res, 400, err(null, -32700, 'Parse error'));
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map((m) => answer(scope, m)))).filter(Boolean);
    if (!out.length) { res.statusCode = 202; return res.end(); }
    return json(res, 200, out);
  }
  const one = await answer(scope, body);
  if (!one) { res.statusCode = 202; return res.end(); }
  return json(res, 200, one);
}

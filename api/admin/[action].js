/**
 * Every /api/admin/* route, as one serverless function.
 *
 * Vercel counts one function per file under api/, and a Hobby plan deployment
 * takes twelve. Six separate admin files put the whole deployment over that
 * ceiling on its own. A dynamic route collapses them into one function without
 * changing a single URL: Vercel maps this file to /api/admin/:action, so
 * /api/admin/jobs and /api/admin/leads still answer exactly as they did, and
 * nothing in the staff dashboard had to change.
 *
 * The handlers themselves did not move logic, only location: they live under
 * lib/routes/admin/ now, purely so that Vercel stops treating each one as a
 * function of its own. Each is still a plain (req, res) handler and is still
 * imported directly by the tests, which is where their behaviour is covered.
 * This file is only a lookup.
 */
import { json, requireMethod, actionFrom, readJson } from '../../lib/http.js';
import { requireScope } from '../../lib/access.js';
import { workOnly, allowedWrite, allowedRead, REFUSED } from '../../lib/work-only.js';
import { withActivity } from '../../lib/activity.js';
import { flushDue } from '../../lib/texts.js';
import { markSurveyed } from '../../lib/auto-surveyed.js';
import { withFigures } from '../../lib/figures.js';
import scheduling from '../../lib/routes/admin/scheduling.js';
import hours from '../../lib/routes/admin/hours.js';
import conversions from '../../lib/routes/admin/conversions.js';
import quick from '../../lib/routes/admin/quick.js';
import attachment from '../../lib/routes/admin/attachment.js';
import bank from '../../lib/routes/admin/bank.js';
import business from '../../lib/routes/admin/business.js';
import calendar from '../../lib/routes/admin/calendar.js';
import clients from '../../lib/routes/admin/clients.js';
import contracts from '../../lib/routes/admin/contracts.js';
import coolright from '../../lib/routes/admin/coolright.js';
import due from '../../lib/routes/admin/due.js';
import insights from '../../lib/routes/admin/insights.js';
import jobs from '../../lib/routes/admin/jobs.js';
import leads from '../../lib/routes/admin/leads.js';
import mcp from '../../lib/routes/admin/mcp.js';
import me from '../../lib/routes/admin/me.js';
import oauth from '../../lib/routes/admin/oauth.js';
import people from '../../lib/routes/admin/people.js';
import photos from '../../lib/routes/admin/photos.js';
import push from '../../lib/routes/admin/push.js';
import pricebook from '../../lib/routes/admin/pricebook.js';
import quoted from '../../lib/routes/admin/quoted.js';
import rates from '../../lib/routes/admin/rates.js';
import roofing from '../../lib/routes/admin/roofing.js';
import search from '../../lib/routes/admin/search.js';
import snooze from '../../lib/routes/admin/snooze.js';
import surveys from '../../lib/routes/admin/surveys.js';
import summary from '../../lib/routes/admin/summary.js';
import todos from '../../lib/routes/admin/todos.js';
import pay from '../../lib/routes/admin/pay.js';
import texts from '../../lib/routes/admin/texts.js';
import usage from '../../lib/routes/admin/usage.js';
import recruits from '../../lib/routes/admin/recruits.js';
import payouts from '../../lib/routes/admin/payouts.js';
import team from '../../lib/routes/admin/team.js';
import account from '../../lib/routes/admin/account.js';
import agents from '../../lib/routes/admin/agents.js';
import board from '../../lib/routes/admin/board.js';
import replies from '../../lib/routes/admin/replies.js';
import seo from '../../lib/routes/admin/seo.js';
import runSheet from '../../lib/routes/admin/run-sheet.js';
import assistants from '../../lib/routes/admin/assistants.js';

export const config = { runtime: 'nodejs' };

const ROUTES = { agents, assistants, board, replies, pay, quick, conversions, hours, scheduling, attachment, bank, business, calendar, clients, contracts, coolright, due, insights, jobs, leads, mcp, me, oauth, people, photos, pricebook, push, quoted, rates, roofing, search, seo, snooze, summary, surveys, texts, todos, usage, recruits, payouts, team, account, 'run-sheet': runSheet };

export default async function handler(req, res) {
  if (!requireMethod(req, res, ['GET', 'POST', 'DELETE'])) return;

  /* The sign-in addresses an AI assistant looks for (/.well-known/...) are
     rewritten here by middleware.js, but on Vercel the function still sees
     the address that was asked for, not the rewrite. So they are recognised
     by path and sent to the sign-in route with the step it needs. */
  const path = new URL(req.url || '/', 'http://x').pathname;
  if (path.startsWith('/.well-known/oauth-protected-resource')) { req.url = '/api/admin/oauth?step=resource'; return oauth(req, res); }
  if (path.startsWith('/.well-known/oauth-authorization-server') || path === '/.well-known/openid-configuration') {
    req.url = '/api/admin/oauth?step=meta';
    return oauth(req, res);
  }
  const route = ROUTES[actionFrom(req.url)];
  if (!route) {
    json(res, 404, { ok: false, error: 'not_found' });
    return;
  }
  /* The money board on the wall asks every few seconds with its own link and no sign-in: it checks who is asking itself, and does nothing else on the way. */
  if (actionFrom(req.url) === 'board') return board(req, res);
  /* A surveyor who only works on a business changes nothing but the survey
     steps (lib/work-only.js), refused here whatever the screen offered. The
     body is read once and left on the request for the route to read again. */
  const action = actionFrom(req.url);
  /* A signed link to a report or to one file a customer sent (lib/report-file.js) has no sign-in; the route checks its signature itself. */
  const signedReport = action === 'attachment' && /[?&](?:report=\d+|path=[^&]+)/.test(req.url) && /[?&]sig=/.test(req.url);
  if (req.method === 'GET' && !signedReport && !['mcp', 'oauth', 'push', 'usage', 'quick'].includes(action)) {
    const scope = await requireScope(req, res);
    if (!scope) return;
    if (workOnly(scope) && !allowedRead(action, req.url)) return json(res, 403, { ok: false, error: 'forbidden', message: 'This is for whoever manages the business.' });
  }
  if (req.method !== 'GET' && !['mcp', 'oauth', 'push', 'usage', 'quick'].includes(action)) {
    const scope = await requireScope(req, res);
    if (!scope) return;
    if (workOnly(scope)) {
      req.body = await readJson(req);
      if (!allowedWrite(action, req.method, req.body)) return json(res, 403, { ok: false, error: 'forbidden', message: REFUSED });
    }
  }
  /* Any customer text whose two minutes are up goes now (lib/texts.js): staff
     requests, page loads included, are the steadiest clock between the hourly
     runs. Sent before answering, because the host can freeze a function once it
     has replied, which left texts stuck half sent. */
  if (action !== 'texts') await flushDue({ limit: 5 }).catch((err) => console.warn('text flush failed:', err.message));
  /* A survey whose visit is over (or whose report is in) shows as Surveyed on every page without a tick (lib/auto-surveyed.js). */
  await markSurveyed().catch((err) => console.warn('auto surveyed failed:', err.message));
  /* Each change made here is one phone alert, see lib/activity.js. Figures
     are taken out for anyone who only works on a business, lib/figures.js. */
  /* My account is the person's own fees, the one figure a surveyor sees: it reads nothing but theirs, so it skips the filter. */
  await withActivity(action === 'account' ? route : withFigures(route))(req, res);
}

/**
 * The SEO tool for the assistants (lib/seo.js, lib/seo-changes.js, the owner,
 * 30 Dec 2026): what to go after on each site, a change proposed in full, and
 * Claude Code saying one is live. The yes, Keep and Undo are only ever an
 * owner's own tap on Company, SEO.
 */
import { read, write, fail } from './shared.js';
import { seoSites } from '../seo.js';
import { changes, propose, markLive, A_WEEK } from '../seo-changes.js';
import { SURVEY_SITES, ownsBusiness, businessOf } from '../survey-brands.js';
import { byName } from '../actor.js';

const ok = (data) => ({ status: 200, data: { ok: true, ...data } });
const mine = (scope) => SURVEY_SITES.filter((s) => ownsBusiness(scope, businessOf(s)));
const guard = (run) => async (scope, a = {}) => (mine(scope).length ? run(scope, a) : fail('The websites are for the owners.'));
const SITE = { type: 'string', enum: SURVEY_SITES };

export const SEO_TOOLS = [
  read('seo_view', 'What to improve for Google', 'Each survey website in Google, read daily: near (pages just off page one, best chance first, with the searches they are nearly there for), unclicked (seen on page one and not clicked), pages.missing (not listed by Google, and why), its clicks, times seen and average position against the 28 days before, whether Google has its sitemap; and every change proposed, waiting, live or measured with what it did. site narrows it. Owners only.',
    { site: SITE }, guard(async (scope, { site }) => {
      const sites = mine(scope).filter((s) => !site || s === site);
      return ok({ sites: await seoSites(sites), changes: await changes(sites),
        tip: `Read the results first: do more of what came out better, and never repeat what came out worse. Then propose at most ${A_WEEK} changes a week with seo_propose, starting at the top of near. Our own name and work we do not do are already left out.` });
    })),
  write('seo_propose', 'Propose a change to a website', `One change to one page of a survey website, whole and ready, for Scott or Tom to say yes or no to on Company, SEO. path is the page (a new address for a new page), title a few words, what every word that changes or goes on the page (for a page title or description, the old and the new), why the figures from seo_view behind it. ${A_WEEK} a week at most, and one open change a page so its result means something. No price in a title, no invented facts, never another town's words, nothing naming another of our companies.`,
    { site: SITE, path: { type: 'string', description: 'The page on the site, like /damp-survey/havering.' }, title: { type: 'string' }, what: { type: 'string' }, why: { type: 'string' } }, ['site', 'path', 'title', 'what', 'why'], guard(async (scope, a) => {
      const out = await propose(mine(scope), a, byName(scope, 'Dot'));
      return out.error ? fail(out.error) : ok({ ...out, said: `Waiting for Scott or Tom on Company, SEO${out.newPage ? ', as a new page' : ''}. Nothing changes until one of them says yes.` });
    }), { records: true }),
  write('seo_live', 'A website change is live', 'Claude Code only, once the change an owner said yes to can be seen on the site (or one they chose Undo for has been taken back): starts its four weeks. on is the day it went live, today when left out.',
    { change: { type: 'integer', description: 'The change\'s id, from seo_view.' }, on: { type: 'string', description: 'YYYY-MM-DD' } }, ['change'], guard(async (scope, { change, on }) => {
      const out = await markLive(mine(scope), { id: change, on });
      return out.error ? fail(out.error) : ok({ ...out, said: out.status === 'live' ? `${out.title} is live. Its result is due on ${out.measuredOn}.` : `${out.title} is taken back.` });
    }), { records: true })
];

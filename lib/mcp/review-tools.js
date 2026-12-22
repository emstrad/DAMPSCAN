/**
 * Reviews for Dot (the owner, 21 Dec 2026: "I agree on reviews"). Every survey customer who has paid in full and had
 * their report is asked once, in the same words whatever we think they felt: Google forbids asking only the happy
 * ones, so nobody is picked or left out by their rating. Every Google review is answered, and each reply is kept
 * here so no review is answered twice. Ratings are counted per surveyor from the "how did we do" page and from
 * Google reviews that name them. Dot sends the asks and posts the replies itself; nothing is sent from here.
 */
import { query, queryOne } from '../db.js';
import { read, write, fail, jobInScope, ID } from './shared.js';
import { fetchGoogleReviews } from '../google-reviews.js';
import { SURVEY_SITES, SURVEY_BRANDS } from '../survey-brands.js';
import { logContact } from '../scheduling.js';
import { customer } from '../alert-words.js';
import { controls } from '../outreach.js';
import { surveyorKeys, loadStaff } from '../staff.js';

const ok = (data) => ({ status: 200, data: { ok: true, ...data } });
const clean = (v, n) => String(v || '').trim().slice(0, n);
const mine = (scope, site) => !site || scope.isAdmin || (scope.businesses || []).includes(site);
const reviewLink = (site) => process.env[(SURVEY_BRANDS[site] || {}).review] || null;

/* Off until the owners turn it on in Settings, so a customer is never asked by two assistants. */
const OFF = 'Asking for reviews is off: Tom\'s assistant does it for now. Ask nobody. The owners switch it on in Settings, Dot\'s limits.';

async function toAsk(scope, { brand }) {
  if (!(await controls()).reviewAsks) return ok({ on: false, toAsk: [], tip: OFF });
  const sites = (brand ? [brand] : SURVEY_SITES).filter((s) => mine(scope, s));
  const rows = await query(`select j.id, j.site, j.customer_name, j.customer_postcode, j.customer_email, j.surveyor, j.paid_at
      from jobs j where j.site = any($1) and j.status not in ('cancelled', 'declined') and j.paid_at is not null
        and (j.survey_sent_at is not null or j.report_ready_at is not null) and j.review_asked_at is null
        and j.paid_at > now() - interval '90 days' order by j.paid_at`, [sites]);
  return ok({ on: true, toAsk: rows.map((r) => ({ ref: `job:${r.id}`, brand: r.site, first: String(r.customer_name || '').split(/\s+/)[0], who: customer(r.customer_name, r.customer_postcode),
    email: r.customer_email || null, surveyor: r.surveyor, paid: r.paid_at, reviewLink: reviewLink(r.site) })),
  tip: 'Ask every one, in the same words, with the brand\'s review link: never pick or skip by what you think they felt. Then review_asked.' });
}

async function asked(scope, { id, how }) {
  const found = await jobInScope(scope, id);
  if (!found) return fail('No survey with that ref in the businesses you hold.');
  if (!(await controls()).reviewAsks) return fail(OFF);
  const j = found.job;
  if (j.review_asked_at) return ok({ said: `${customer(j.customer_name, j.customer_postcode)} was already asked on ${new Date(j.review_asked_at).toISOString().slice(0, 10)}.` });
  await query('update jobs set review_asked_at = now() where id = $1', [j.id]);
  await logContact('job', Number(j.id), { at: new Date().toISOString(), by: scope.agentName || scope.name || 'Dot', how: 'note', note: `Asked for a Google review${how ? ` by ${clean(how, 20)}` : ''}.` }, { moveOn: false });
  return ok({ said: `Noted: ${customer(j.customer_name, j.customer_postcode)} has been asked for a review.` });
}

/* Every review Google gives for the brand, newest first, with whether we have answered it and what we said. */
async function googleReviews(scope, { brand }) {
  if (!SURVEY_SITES.includes(brand) || !mine(scope, brand)) return fail(`Say the brand: ${SURVEY_SITES.join(', ')}.`);
  const got = await fetchGoogleReviews(brand, { all: true });
  if (!got.ok) return fail(`Google's reviews could not be read (${got.reason}). Ask for the key or place id with ask_for_more if it is not set.`);
  const replies = await query('select author, posted_at, reply, replied_at from review_replies where site = $1', [brand]);
  const replyOf = (r) => replies.find((x) => x.author === r.attr && x.posted_at === r.at);
  return ok({ place: got.place, reviews: got.reviews.map((r) => {
    const mineR = replyOf(r);
    return { author: r.attr, stars: r.rating, at: r.at, text: r.text, answered: Boolean(mineR), ourReply: mineR ? mineR.reply : null };
  }), tip: 'Answer every review, low ones first and kindly: thank them by first name, never argue, take a problem offline. Then review_replied.' });
}

async function replied(scope, { brand, author, posted_at: at, stars, review, reply }) {
  if (!SURVEY_SITES.includes(brand) || !mine(scope, brand)) return fail(`Say the brand: ${SURVEY_SITES.join(', ')}.`);
  if (!clean(author, 120) || !clean(at, 40) || !clean(reply, 4000)) return fail('Give the review\'s author and when it was posted (as google_reviews gives them), and the reply.');
  await query(`insert into review_replies (site, author, posted_at, stars, review, reply, by_name) values ($1, $2, $3, $4, $5, $6, $7)
      on conflict (site, author, posted_at) do update set reply = excluded.reply, by_name = excluded.by_name, replied_at = now()`,
  [brand, clean(author, 120), clean(at, 40), Number(stars) || null, clean(review, 4000) || null, clean(reply, 4000), scope.agentName || scope.name || 'Dot']);
  return ok({ said: `Reply to ${clean(author, 120)} kept.` });
}

/* Stars per surveyor from the "how did we do" page, and Google reviews that name them. */
async function bySurveyor(scope, { brand }) {
  const sites = (brand ? [brand] : SURVEY_SITES).filter((s) => mine(scope, s));
  const rows = await query(`select lower(j.surveyor) as surveyor, count(*)::int as ratings, round(avg(r.stars)::numeric, 2)::float as average,
      count(*) filter (where r.stars <= 3)::int as low, max(r.created_at) as latest
      from job_ratings r join jobs j on j.id = r.job_id where j.site = any($1) and j.surveyor is not null group by 1 order by 2 desc`, [sites]);
  await loadStaff();
  const names = surveyorKeys();
  const mentions = {};
  for (const s of sites) {
    const got = await fetchGoogleReviews(s, { all: true }).catch(() => ({ ok: false }));
    for (const r of (got.ok ? got.reviews : [])) {
      for (const k of names) if (new RegExp(`\\b${k}\\b`, 'i').test(r.text || '')) (mentions[k] = mentions[k] || []).push({ stars: r.rating, brand: s });
    }
  }
  return ok({ surveyors: names.map((k) => {
    const r = rows.find((x) => x.surveyor === k) || { ratings: 0, average: null, low: 0, latest: null };
    const m = mentions[k] || [];
    return { surveyor: k, ratings: r.ratings, average: r.average, low: r.low, latest: r.latest, googleMentions: m.length,
      googleAverage: m.length ? Math.round((m.reduce((t, x) => t + (x.stars || 0), 0) / m.length) * 100) / 100 : null };
  }), tip: 'A low rating is a coaching talk, never a public reply about the surveyor.' });
}

export const REVIEW_TOOLS = [
  read('reviews_to_ask', 'Who to ask for a review', 'Every survey customer paid in full with their report, in the last 90 days, not yet asked: with their email and the brand\'s review link. Ask every one the same way. Empty while the owners have review asking switched off.', { brand: { type: 'string', enum: SURVEY_SITES } }, toAsk),
  write('review_asked', 'Note a review was asked for', 'After you ask a customer for a review: noted on their card so nobody asks twice. Do it yourself.', { id: ID, how: { type: 'string', description: 'email or text' } }, ['id'], asked, { records: true }),
  read('google_reviews', 'The brand\'s Google reviews', 'Every review Google gives for the brand, newest first, with stars, words and whether we have answered it (and what we said).', { brand: { type: 'string', enum: SURVEY_SITES } }, googleReviews),
  write('review_replied', 'Keep a review reply', 'After you answer a Google review (in Google Business Profile): the reply kept, so no review is answered twice. Do it yourself.',
    { brand: { type: 'string', enum: SURVEY_SITES }, author: { type: 'string' }, posted_at: { type: 'string' }, stars: { type: 'integer' }, review: { type: 'string' }, reply: { type: 'string' } },
    ['brand', 'author', 'posted_at', 'reply'], replied, { records: true }),
  read('ratings_by_surveyor', 'Ratings per surveyor', 'Each surveyor\'s stars from the "how did we do" page (count, average, three stars or fewer) and Google reviews that name them.', { brand: { type: 'string', enum: SURVEY_SITES } }, bySurveyor)
];

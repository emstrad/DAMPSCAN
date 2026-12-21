/**
 * Each surveyor's own diary alerts, on the staff app (and an ntfy feed while one
 * is set), the owners' choice: the owners keep the
 * main topic with everything; Ben and Ronnie (and Tom, if he wants one) each
 * have a topic of their own that only says what touches their diary: a
 * survey booked for them, moved, taken off them or cancelled, and a time a
 * customer or a colleague has pencilled in for them. Set NTFY_TOPIC_BEN,
 * NTFY_TOPIC_RONNIE, NTFY_TOPIC_TOM; no topic, nothing sent.
 *
 * Lock-screen rule as everywhere: first name and postcode district, no money.
 * What the feed was last told is kept on the job (surveyor_told), so a save
 * that changes nothing about the visit says nothing, and every route (the
 * staff area, ChatGPT, Scheduling) is covered from one place.
 */
import { query, queryOne } from './db.js';
import { push } from './notify.js';
import { pushToSurveyor } from './push.js';
import { customer, staffBase, page } from './alert-words.js';
import { offerFreedSlot } from './cancel-fill.js';
import { textBookedOrMoved } from './texts.js';
import { SURVEY_SITES } from './survey-brands.js';

const DAMP = SURVEY_SITES;
export const topicFor = (surveyor) => (surveyor ? (process.env[`NTFY_TOPIC_${String(surveyor).toUpperCase()}`] || '').trim() : '') || null;
const nice = (d, t) => `${new Date(String(d).slice(0, 10) + 'T12:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}${t ? ' at ' + String(t).slice(0, 5) : ', time to be agreed'}`;

/* `site` is the survey's brand, so the link opens the surveyor's route in that survey's business. */
async function tell(surveyor, title, message, site, path) {
  const to = path || page('day.html', site);
  /* The staff app first (the owners are retiring ntfy); the ntfy feed too while its topic is set. */
  await pushToSurveyor(surveyor, { title, message, url: '/staff' + to, tag: `diary-${surveyor}` });
  const topic = topicFor(surveyor);
  if (!topic) return false;
  return push({ topic, title, message, tags: 'calendar', priority: 4, click: staffBase() + to });
}

/** After any change to a job: tells the surveyor(s) whose diary it changed. */
export async function tellSurveyors(jobId) {
  const j = await queryOne(`select j.id, j.site, j.status, j.date_set, j.job_date::text as date, to_char(j.job_time, 'HH24:MI') as time, j.surveyor, j.surveyor_told,
      j.customer_name, j.customer_postcode, r.label from jobs j left join job_rates r on r.key = j.survey_type where j.id = $1`, [jobId]);
  if (!j || !DAMP.includes(j.site)) return;
  const live = ['booked', 'completed'].includes(j.status) && j.date_set && j.surveyor;
  const now = live ? `${j.surveyor}|${j.date}|${j.time || ''}` : null;
  if ((j.surveyor_told || null) === now) return;
  /* Claimed before telling: two saves at once both read the old value, and only the one that swaps it speaks. */
  const won = await query('update jobs set surveyor_told = $2 where id = $1 and surveyor_told is not distinct from $3 returning id', [jobId, now, j.surveyor_told ?? null]);
  if (!won.length) return;
  const [wasWho, wasDate, wasTime] = String(j.surveyor_told || '').split('|');
  const who = customer(j.customer_name, j.customer_postcode);
  const what = [j.label].filter(Boolean).join('');
  if (wasWho && (!now || wasWho !== j.surveyor || wasDate !== j.date || wasTime !== (j.time || ''))) {
    if (!now || wasWho !== j.surveyor) await tell(wasWho, j.status === 'cancelled' ? 'Survey cancelled' : 'Taken off your diary', `${who}, ${nice(wasDate, wasTime)}.`, j.site);
    /* The gap left is offered to the customers still waiting (lib/cancel-fill.js). */
    await offerFreedSlot({ surveyor: wasWho, date: wasDate, time: wasTime, site: j.site }).catch((err) => console.warn('gap offer failed:', err.message));
  }
  if (now) {
    const moved = wasWho === j.surveyor;
    await tell(j.surveyor, moved ? 'Survey moved' : 'Survey booked for you', `${who}, ${nice(j.date, j.time)}${what ? '. ' + what : ''}.`, j.site);
    /* The customer's text (lib/texts.js): booked the first time, moved when the day or time changed. */
    if (!wasWho || wasDate !== j.date || wasTime !== (j.time || '')) await textBookedOrMoved(j.id, { first: !wasWho, date: j.date, time: j.time }).catch((err) => console.warn('text failed:', err.message));
  }
}

/** A time pencilled in for a surveyor, by a colleague or a customer on the website. */
export async function tellPencil({ surveyor, name, postcode, date, time, by, site }) {
  await tell(surveyor, by === 'Website' ? 'Time requested by a customer' : 'Time pencilled for you',
    `${customer(name, postcode)}, ${nice(date, time)}. Not confirmed yet.`, site, page('schedule.html', site));
}

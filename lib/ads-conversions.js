/**
 * Paid jobs that started from a Google Ads click, as the file Google Ads
 * imports on a schedule ("offline conversions"). Ads then learns from who
 * paid, and for how much, instead of from form fills, and bids towards
 * people like them.
 *
 * The click id (gclid) arrives on the landing address and is kept with the
 * enquiry (leads.utm); a job made from that enquiry carries it through. Jobs
 * booked by phone with no enquiry behind them have no click id and so are not
 * in the file. The file holds no customer details, only the click id, when,
 * and the value.
 *
 * Two things are told, each once per job: "Booked survey" the moment a time is set, online or by
 * the team, at its price, and "Paid job" at the money that came in. Only for somebody who accepted
 * advertising cookies (utm.ad_ok, public/assets/consent.js); nobody else's click is ever sent.
 *
 * The address Google fetches carries a key worked out from SESSION_SECRET for
 * that one brand, so it reads nothing else and needs no sign-in.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { query } from './db.js';
import { beat, lastBeat } from './heartbeat.js';
import { staffBase } from './alert-words.js';

export const CONVERSION_NAME = 'Paid job';
export const BOOKED_NAME = 'Booked survey';
const DAYS = 90;

/* No secret, or a guessable one, would let anyone read the feed: make no key and accept none. */
const secret = () => { const v = process.env.SESSION_SECRET; return v && v.length >= 16 ? v : null; };
export const feedKey = (site) => secret() ? createHmac('sha256', secret()).update(`ads-conversions:${site}`).digest('hex').slice(0, 32) : null;

export function keyOk(site, key) {
  if (!secret()) return false;
  const want = Buffer.from(feedKey(site));
  const got = Buffer.from(String(key || ''));
  return want.length === got.length && timingSafeEqual(want, got);
}

/* "2026-10-19 14:05:00" in London time, which the file's header names. */
const stamp = (d) => new Date(d).toLocaleString('sv-SE', { timeZone: 'Europe/London' }).slice(0, 19);
const cell = (v) => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);

/* The click behind a job that Google may be told about. */
const CLICK = "coalesce(l.utm->>'gclid', '') <> '' and l.utm->>'ad_ok' = '1'";

/* The value is the money that came in (payments less refunds, or what a tick stood for), so Ads
   learns what each click was really worth; a survey cancelled or fully refunded drops out. */
export async function conversionsFor(site) {
  return query(
    `select l.utm->>'gclid' as gclid,
            coalesce(j.paid_at, (select max(p.paid_on)::timestamptz from job_payments p where p.job_id = j.id)) as paid,
            coalesce(nullif(greatest(coalesce((select sum(p.amount_pence) from job_payments p where p.job_id = j.id and p.label <> 'refund'), 0), coalesce(j.tick_paid_pence, 0)), 0),
                     nullif(j.invoice_net_pence, 0), j.survey_price_pence + coalesce(j.remedial_pence, 0), 0)
              + coalesce((select sum(p.amount_pence) from job_payments p where p.job_id = j.id and p.label = 'refund'), 0) as pence
       from jobs j join leads l on l.id = j.lead_id
      where j.site = $1 and ${CLICK}
        and (j.paid_at is not null or j.status = 'paid') and j.status not in ('cancelled', 'refunded')
        and coalesce(j.paid_at, j.updated_at) >= now() - interval '${DAYS} days'
      order by 2`, [site]);
}

export async function bookedFor(site) {
  return query(
    `select l.utm->>'gclid' as gclid, j.booked_at as booked, coalesce(nullif(j.invoice_net_pence, 0), j.survey_price_pence, 0) as pence
       from jobs j join leads l on l.id = j.lead_id
      where j.site = $1 and ${CLICK} and j.booked_at >= now() - interval '${DAYS} days' and j.status not in ('cancelled', 'refunded', 'quoted', 'declined')
      order by 2`, [site]);
}

/* The address Google Ads fetches, and whether it has: each fetch is noted (cron_beats ads_feed_<site>). */
export const feedUrl = (site) => (feedKey(site) ? `${staffBase().replace(/\/staff$/, '')}/api/admin/conversions?site=${site}&key=${feedKey(site)}` : null);
export const fetched = (site) => beat(`ads_feed_${site}`);
export async function feedStatus(site) {
  const [rows, at] = await Promise.all([conversionsFor(site), lastBeat(`ads_feed_${site}`)]);
  return { site, url: feedUrl(site), paid: rows.filter((r) => r.paid && Number(r.pence) > 0).length, lastFetched: at };
}

export function conversionsCsv(rows, booked = []) {
  const lines = ['Parameters:TimeZone=Europe/London', 'Google Click ID,Conversion Name,Conversion Time,Conversion Value,Conversion Currency'];
  const add = (r, name, at) => { if (at && Number(r.pence) > 0) lines.push([r.gclid, name, stamp(at), (Number(r.pence) / 100).toFixed(2), 'GBP'].map(cell).join(',')); };
  for (const r of booked) add(r, BOOKED_NAME, r.booked);
  for (const r of rows) add(r, CONVERSION_NAME, r.paid);
  return lines.join('\n') + '\n';
}

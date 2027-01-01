/**
 * New customers and their details from ChatGPT (the owners' choice, 10 Nov
 * 2026): the inbox sweep makes a Scheduling card for anyone new it finds, at
 * all costs, rather than failing for want of a surveyor or a postcode. A card
 * is an enquiry like a website one (lib/sched-create.js), so booking, holds
 * and history work the same; a surveyor is only needed once a time is booked.
 * Not given, the brand is the one they emailed (wrote_to), else the
 * postcode's patch (London ATi, Kent DampScan).
 */
import { record } from '../audit.js';
import { customer } from '../alert-words.js';
import { createCard } from '../sched-create.js';
import { patchOf } from '../patches.js';
import { resolveLead } from '../lead-status.js';
import { query } from '../db.js';
import { FILL } from '../same-person.js';
import { fail } from './shared.js';
import { setNext } from '../next-contact.js';
import { londonToday } from '../pipeline.js';
import { SURVEY_BRANDS, SURVEY_SITES, siteOfEmailer } from '../survey-brands.js';
import { byName } from '../actor.js';
import { foundKey } from '../found-us.js';

const ok = (data) => ({ status: 200, data: { ok: true, ...data } });
const SITE = Object.fromEntries(SURVEY_SITES.map((s) => [SURVEY_BRANDS[s].patch, s]));

export async function addEnquiry(scope, a) {
  const site = a.site || (a.wrote_to ? siteOfEmailer(a.wrote_to, patchOf(a.postcode)) : SITE[patchOf(a.postcode)]) || null;
  if (!site) return fail(`Say which business: ${SURVEY_SITES.map((s) => `${SURVEY_BRANDS[s].name} (${SURVEY_BRANDS[s].label})`).join(', ')}. The postcode does not settle it.`);
  const by = byName(scope, 'ChatGPT');
  const made = await createCard(scope, { site, name: a.name, postcode: a.postcode, phone: a.phone, email: a.email, address: a.address,
    note: a.said, how: ['call', 'voicemail'].includes(a.how) ? a.how : 'email', force: a.someone_else === true, at: a.at, foundUs: a.found_us }, by);
  if (made.error) return fail(made.error);
  if (made.same) {
    /* The same person (email, phone, or name and postcode): merged into their card, never a second one.
       Any detail the card lacked is filled in and what they said goes in its history. */
    const { kind, id } = made.same;
    const entry = { at: a.at || new Date().toISOString(), by, how: a.how === 'call' || a.how === 'voicemail' ? 'call' : 'email', ...(a.how === 'call' ? {} : { dir: 'in' }),
      note: `${a.how === 'voicemail' ? 'They rang again, nobody answered' : a.how === 'call' ? 'They rang again' : 'They emailed again'}${a.said ? ': ' + String(a.said).slice(0, 800) : '.'}` };
    if (kind === 'lead') {
      await query(`update leads set ${FILL} where id = $1`, [id, a.phone || null, a.email || null, a.postcode || null, a.address || null]);
      if (foundKey(a.found_us)) await query('update leads set found_us = coalesce(found_us, $2) where id = $1', [id, foundKey(a.found_us)]);
    }
    await query(`update ${kind === 'lead' ? 'leads' : 'jobs'} set sched_log = coalesce(sched_log, '[]'::jsonb) || $2::jsonb where id = $1`, [id, JSON.stringify([entry])]);
    if (a.how === 'voicemail') await setNext(kind, id, { on: londonToday(), why: 'Ring them back' });
    return ok({ existing: true, merged: true, said: `${customer(made.same.name, made.same.postcode)} was already on Scheduling, so this is merged into their card (missing details filled in, what they said added to their history). Say someone_else true only if it is a different person.`,
      card: { kind, id } });
  }
  if (a.how === 'voicemail') await setNext('lead', made.id, { on: londonToday(), why: 'Ring them back' });
  const name = customer(a.name, a.postcode);
  await record({ scope, business: site, entity: 'lead', entityId: made.id, action: 'sched_create', after: { said: `Added from ${a.how === 'voicemail' ? 'a voicemail or missed call' : a.how === 'call' ? 'a phone call' : 'an email'} by ${a.via || 'ChatGPT'}`, group: 'other', customer: name } });
  return ok({ said: `${name} added to Scheduling${a.how === 'call' ? ', in Contacted' : ', in New enquiry'}.${a.postcode ? '' : ' No postcode yet: ask for it so times can be offered.'}`, card: { kind: 'lead', id: made.id } });
}

/** An enquiry's own details, when it has no job yet (update_client falls back here). */
export async function updateEnquiry(scope, ref, { name, address, postcode, phone, email }) {
  const lead = await resolveLead(scope, ref);
  if (lead.error) return { status: lead.matches ? 409 : 404, data: { ok: false, ...lead } };
  const [was] = await query('select first_name, address_line1, postcode, phone, email from leads where id = $1 and site = any($2::text[])', [lead.id, scope.businesses]);
  if (!was) return fail('No enquiry for that in the businesses you hold.');
  const sets = []; const vals = [lead.id]; const said = [];
  const put = (col, v, label) => {
    if (v === undefined || v === null || String(v).trim() === '') return;
    vals.push(String(v).trim()); sets.push(`${col} = $${vals.length}`);
    said.push(`${label} ${was[col] ? `"${was[col]}"` : '(none)'} to "${String(v).trim()}"`);
  };
  put('first_name', name, 'name'); put('address_line1', address, 'address'); put('postcode', postcode && String(postcode).toUpperCase(), 'postcode');
  put('phone', phone, 'phone'); put('email', email && String(email).toLowerCase(), 'email');
  if (!sets.length) return fail('Say what to change: name, address, postcode, phone or email.');
  const [row] = await query(`update leads set ${sets.join(', ')}, updated_at = now() where id = $1 returning id, site, first_name, postcode`, vals);
  await record({ scope, business: row.site, entity: 'lead', entityId: row.id, action: 'lead_update', after: { said: `Details corrected: ${said.join(', ')}`, group: 'other', customer: customer(row.first_name, row.postcode) } });
  return ok({ said: `Changed on ${was.first_name || 'No name'}, ${was.postcode || 'no postcode'}'s enquiry: ${said.join(', ')}.`, card: { kind: 'lead', id: Number(row.id) } });
}

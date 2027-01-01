/**
 * Server-side lead validation and normalisation.
 *
 * The client validates too, but nothing here trusts it. Error strings match the
 * static copy already sitting in index.html, so when a 400 comes back the field
 * message the visitor sees is the one that was always going to be there.
 */

import { enquiryFor } from './enquiry.js';
import { SURVEY_SITES } from './survey-brands.js';

export const STAGES = ['partial', 'complete'];

/* DampScan's list, kept as the export it always was. The per brand lists live
   in lib/enquiry.js, which the form is written from as well, so the two cannot
   drift apart. */
export const ISSUES = enquiryFor('dampscan').issues;

/* The form stopped asking this in September 2026. The column and this list stay
   because existing leads have a role on them and the dashboard still exports
   it, and because keeping the whitelist means a crafted payload cannot write
   free text into the column now that nothing legitimate writes to it at all. */
export const ROLES = [
  'Homeowner',
  'Landlord',
  'Letting agent / managing agent',
  'Tenant',
  'Buying the property'
];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * UK postcode, outward then inward. Deliberately permissive on spacing and case
 * because visitors type it every possible way.
 */
const POSTCODE_RE = /^([A-Z]{1,2}\d[A-Z\d]?)\s*(\d[A-Z]{2})$/i;

export function normalisePostcode(value) {
  const match = POSTCODE_RE.exec(String(value || '').trim().replace(/\s+/g, ' '));
  if (!match) return null;
  return `${match[1].toUpperCase()} ${match[2].toUpperCase()}`;
}

export function normalisePhone(value) {
  const raw = String(value || '').trim();
  if (!raw) return { ok: true, value: null };
  if (raw.replace(/\D/g, '').length < 9) return { ok: false, value: null };
  return { ok: true, value: raw.slice(0, 40) };
}

/* An address line is free text by nature: British addresses include flat
   numbers, building names, sub-buildings and apostrophes, so there is nothing
   sensible to pattern match against. It is trimmed and capped and that is all.
   Nothing is ever interpolated into SQL, so length is the only real concern. */
export function addressLine(value, max = 120) {
  const out = String(value ?? '').trim().replace(/\s+/g, ' ');
  return out ? out.slice(0, max) : null;
}

function text(value, max) {
  const out = String(value ?? '').trim();
  return out ? out.slice(0, max) : '';
}

/* Attachment pathnames come back to us from /api/upload by way of the browser,
   so they are the visitor's input by the time they arrive here. Only the exact
   shape this app writes is accepted, which is what stops the column being used
   to point the dashboard at somebody else's blob. */
const FILE_RE = /^leads\/\d{4}-\d{2}-\d{2}\/[A-Za-z0-9][A-Za-z0-9._-]{0,180}$/;
const MAX_FILES = 10;

export function attachmentPaths(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map((v) => String(v ?? '').trim()))]
    .filter((v) => FILE_RE.test(v))
    .slice(0, MAX_FILES);
}

/**
 * Returns { ok, errors, value }.
 *
 * `errors` is keyed by the client-side field name so index.html can map each one
 * onto its existing .form-row. `value` is the normalised row ready for insert.
 */
/* `site` decides which issue list a submission is checked against. It comes
   from the Host header, never from the body, for the same reason the site tag
   on the stored lead does. */
export function validateLead(body, site = 'dampscan') {
  const errors = {};
  const allowedIssues = enquiryFor(site).issues;

  const stage = STAGES.includes(body.stage) ? body.stage : null;
  if (!stage) errors.stage = 'Unknown submission stage.';

  const sessionId = String(body.sessionId || '').trim();
  if (!UUID_RE.test(sessionId)) errors.sessionId = 'Missing or malformed session id.';

  const firstName = text(body.firstName, 80);
  if (!firstName) errors.firstName = 'Please enter your first name.';

  const email = text(body.email, 254).toLowerCase();
  if (!EMAIL_RE.test(email)) errors.email = 'Please enter a valid email address.';

  const postcode = normalisePostcode(body.postcode);
  if (!postcode) errors.postcode = 'Please enter your postcode.';

  const phone = normalisePhone(body.phone);
  if (!phone.ok) errors.phone = 'Please enter a valid phone number, or leave it blank.';

  const rawIssues = Array.isArray(body.issues) ? body.issues : [];
  const issues = [...new Set(rawIssues.map((i) => text(i, 60)))].filter((i) => allowedIssues.includes(i));
  if (issues.length !== rawIssues.length) errors.issues = 'Pick at least one, "Not sure" is fine.';

  let role = null;
  if (body.role !== undefined && body.role !== null && text(body.role, 60) !== '') {
    role = text(body.role, 60);
    if (!ROLES.includes(role)) {
      errors.role = 'Please choose one.';
      role = null;
    }
  }

  // Step 2 is where issues are collected, so they are only mandatory once the
  // visitor claims to have finished. Role is no longer asked for at all, so a
  // complete submission arrives without one and that is correct.
  // The damp sites' four-step form lets a customer book on a survey and size
  // alone (the owner, 16 Nov 2026: the picture tiles are never a must), so only
  // Verge and CoolRight's old form still needs one ticked. Requiring it here sent
  // a damp customer who skipped the tiles back to the first card, round and round.
  if (stage === 'complete' && !issues.length && ![...SURVEY_SITES, 'ati'].includes(site)) {
    errors.issues = 'Pick at least one, "Not sure" is fine.';
  }

  const previousSurvey =
    body.previousSurvey === undefined || body.previousSurvey === null
      ? null
      : Boolean(body.previousSurvey);

  const value = {
    stage,
    sessionId,
    firstName,
    email,
    postcode,
    addressLine1: addressLine(body.addressLine1),
    addressLine2: addressLine(body.addressLine2),
    town: addressLine(body.town, 80),
    files: attachmentPaths(body.files),
    phone: phone.value,
    issues,
    role,
    previousSurvey,
    notes: text(body.notes, 4000) || null,
    sourcePath: text(body.sourcePath, 300) || null,
    referrer: text(body.referrer, 500) || null,
    utm: sanitiseUtm(body.utm)
  };

  return { ok: Object.keys(errors).length === 0, errors, value };
}

/* A click id cut short matches nothing at Google, so those are kept whole. ad_ok: they accepted advertising cookies.
   gbraid and wbraid are Google's click ids from iPhones; ag is an estate agent's own booking link (lib/agent-referrals.js). */
const UTM_KEYS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content', 'gclid', 'gbraid', 'wbraid', 'fbclid', 'ag', 'ad_ok'];

/** Keeps only recognised campaign parameters, so the jsonb column cannot be used as free storage. */
export function sanitiseUtm(utm) {
  if (!utm || typeof utm !== 'object' || Array.isArray(utm)) return {};
  const out = {};
  for (const key of UTM_KEYS) {
    const raw = utm[key];
    if (raw === undefined || raw === null) continue;
    const clean = String(raw).trim().slice(0, /clid$|braid$/.test(key) ? 512 : 120);
    if (clean) out[key] = clean;
  }
  return out;
}

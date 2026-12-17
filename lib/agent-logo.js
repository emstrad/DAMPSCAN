/**
 * An estate agent's own logo on their page (the owner, 17 Dec 2026: "so it feels
 * like their own system"). The owners give their website on the Agents tab; we
 * fetch the home page, pick the likeliest logo (an image named logo, then the
 * touch icon, the share picture, the site icon), keep it as a candidate and show
 * it for a yes. Only once approved does it go on the agent's page, with our name
 * small beside it. An upload is the fallback. Kept in Blob under agents/, never
 * under leads/, so the orphan sweep never sees it.
 *
 * The fetch goes only to a public https address (no private or local network, a
 * few redirects each checked again), with time and size limits.
 */
import { put, get } from '@vercel/blob';
import { lookup } from 'node:dns/promises';
import { randomUUID } from 'node:crypto';
import { query, queryOne } from './db.js';
import { blobConfigured } from './blob.js';

const TYPES = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/svg+xml': 'svg', 'image/gif': 'gif' };
const MAX_HTML = 1.5 * 1024 * 1024, MAX_IMG = 10 * 1024 * 1024; /* 10MB (the owner, 17 Dec 2026: logos can be bigger than 2MB) */
const PRIVATE = /^(10\.|127\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|::1$|f[cd][0-9a-f]{2}:|fe80:)/i;

/** A website typed any way ("evalon.co.uk", "www.evalon.co.uk/") as an https address, or null. */
export function siteUrl(raw) {
  const t = String(raw || '').trim();
  if (!t) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t.replace(/^http:/i, 'https:') : `https://${t}`);
    return /\./.test(u.hostname) ? `https://${u.hostname}${u.pathname === '/' ? '' : u.pathname}` : null;
  } catch { return null; }
}

async function publicHost(u) {
  if (u.protocol !== 'https:' || /^(localhost|.*\.local|.*\.internal)$/i.test(u.hostname)) return false;
  try { const all = await lookup(u.hostname, { all: true }); return all.length && all.every((a) => !PRIVATE.test(a.address)); } catch { return false; }
}

/* Fetches with each redirect checked, a time limit and a size limit. */
async function grab(url, max, fetchImpl) {
  let u = new URL(url);
  for (let hop = 0; hop < 4; hop++) {
    if (!(await publicHost(u))) return null;
    const res = await fetchImpl(u, { redirect: 'manual', signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; logo check)' } }).catch(() => null);
    if (!res) return null;
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) { u = new URL(res.headers.get('location'), u); continue; }
    if (!res.ok) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length > max ? null : { buf, type: String(res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase(), url: u };
  }
  return null;
}

const attr = (tag, name) => { const m = new RegExp(`${name}\\s*=\\s*["']([^"']+)["']`, 'i').exec(tag); return m ? m[1] : null; };
/** The likeliest logo addresses on a page, best first. */
export function logoCandidates(html, base) {
  const out = [];
  const add = (src) => { if (src && !/^data:/i.test(src)) { try { out.push(new URL(src.trim(), base).href); } catch { /* skip */ } } };
  const head = (/<header[\s\S]*?<\/header>/i.exec(html) || [''])[0];
  for (const zone of [head, html]) for (const tag of zone.match(/<img\b[^>]*>/gi) || []) {
    if (/logo/i.test([attr(tag, 'src'), attr(tag, 'alt'), attr(tag, 'class'), attr(tag, 'id')].join(' '))) add(attr(tag, 'src') || attr(tag, 'data-src'));
  }
  for (const tag of html.match(/<link\b[^>]*>/gi) || []) if (/apple-touch-icon/i.test(attr(tag, 'rel') || '')) add(attr(tag, 'href'));
  for (const tag of html.match(/<meta\b[^>]*>/gi) || []) if (/og:image$/i.test(attr(tag, 'property') || attr(tag, 'name') || '')) add(attr(tag, 'content'));
  for (const tag of html.match(/<link\b[^>]*>/gi) || []) if (/(^|\s)icon(\s|$)/i.test(attr(tag, 'rel') || '')) add(attr(tag, 'href'));
  return [...new Set(out)];
}

async function keep(agentId, buf, type) {
  const blob = await put(`agents/${Number(agentId)}/logo-${randomUUID()}.${TYPES[type]}`, buf, { access: 'private', addRandomSuffix: false, contentType: type });
  return blob.pathname;
}

/** Finds a logo on their website and keeps it as the one to approve. */
export async function findLogo(agentId, website, fetchImpl = fetch) {
  const url = siteUrl(website);
  if (!url) return { error: 'Type their website, like evalonestates.co.uk.' };
  await query('update estate_agents set website = $2 where id = $1', [agentId, url]);
  if (!blobConfigured()) return { error: 'File storage is not set up.' };
  const page = await grab(url, MAX_HTML, fetchImpl);
  if (!page) return { error: 'Their website did not open. Try the address again, or upload the logo.' };
  for (const src of logoCandidates(page.buf.toString('utf8'), page.url).slice(0, 8)) {
    const img = await grab(src, MAX_IMG, fetchImpl);
    if (!img || !TYPES[img.type] || img.buf.length < 200) continue;
    const path = await keep(agentId, img.buf, img.type);
    await query('update estate_agents set logo_found_path = $2, logo_found_type = $3 where id = $1', [agentId, path, img.type]);
    return { ok: true, found: true, from: src };
  }
  return { error: 'No logo found on their site. Upload it instead.' };
}

/** A logo from an image address (one the assistant was given, or a file uploaded in the chat), kept as the one to approve. */
export async function logoFromImage(agentId, url, fetchImpl = fetch) {
  let u; try { u = new URL(String(url || '')); } catch { return { error: 'That image address is not right.' }; }
  if (!blobConfigured()) return { error: 'File storage is not set up.' };
  const img = await grab(u.href, MAX_IMG, fetchImpl);
  if (!img || !TYPES[img.type]) return { error: 'That is not a PNG, JPG, WebP or SVG under 10MB.' };
  const path = await keep(agentId, img.buf, img.type);
  await query('update estate_agents set logo_found_path = $2, logo_found_type = $3 where id = $1', [agentId, path, img.type]);
  return { ok: true, found: true, from: u.href };
}

/** An upload from the Agents tab, kept as the one to approve. */
export async function uploadLogo(agentId, data, type) {
  if (!TYPES[type]) return { error: 'A PNG, JPG, WebP or SVG.' };
  const buf = Buffer.from(String(data || ''), 'base64');
  if (!buf.length || buf.length > MAX_IMG) return { error: 'Under 10MB, please.' };
  if (!blobConfigured()) return { error: 'File storage is not set up.' };
  const path = await keep(agentId, buf, type);
  await query('update estate_agents set logo_found_path = $2, logo_found_type = $3 where id = $1', [agentId, path, type]);
  return { ok: true, found: true };
}

/** Yes to the candidate: it goes on their page. No: their page shows our mark as before. */
export async function approveLogo(agentId, on) {
  const r = on
    ? await queryOne('update estate_agents set logo_path = logo_found_path, logo_type = logo_found_type where id = $1 and logo_found_path is not null returning id', [agentId])
    : await queryOne('update estate_agents set logo_path = null, logo_type = null where id = $1 returning id', [agentId]);
  return r ? { ok: true } : { error: 'Find or upload a logo first.' };
}

/** Sends a logo (which: live or found) as an image. SVG is sent so it can never run a script. */
export async function sendLogo(res, a, which = 'live') {
  const path = which === 'found' ? a.logo_found_path : a.logo_path;
  const type = which === 'found' ? a.logo_found_type : a.logo_type;
  const file = path ? await get(path, { access: 'private' }).catch(() => null) : null;
  if (!file || file.statusCode !== 200) { res.statusCode = 404; res.end(); return; }
  res.statusCode = 200;
  res.setHeader('Content-Type', type || 'image/png');
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=3600');
  res.end(Buffer.from(await new Response(file.stream).arrayBuffer()));
}

/* Free mail, where the domain says nothing about the agency. */
const FREE = /^(gmail|googlemail|hotmail|outlook|live|msn|yahoo|ymail|icloud|me|mac|aol|btinternet|btopenworld|sky|talktalk|virginmedia|ntlworld|blueyonder|protonmail|proton|gmx|mail|zoho|tiscali|plus|orange|fsmail)\./i;
/** The agency's website from their email (jane@evalonestates.co.uk is evalonestates.co.uk), or null for free mail. */
export function domainOf(email) {
  const d = String(email || '').trim().toLowerCase().split('@')[1] || '';
  return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(d) && !FREE.test(d) ? d : null;
}

/**
 * Looks for a few agents' logos by itself (the owner, 17 Dec 2026: "without me typing in their website"):
 * those with no logo yet, from the website given or else their email's own domain, each tried once a month.
 * What it finds waits on the Agents tab for a yes, as when looked for by hand. From the hourly run.
 */
export async function autoLogos(limit = 5, fetchImpl = fetch) {
  const rows = await query(`select id, email, website from estate_agents
    where logo_path is null and logo_found_path is null and (website is not null or email like '%@%')
      and (logo_tried_at is null or logo_tried_at < now() - interval '30 days') order by id limit $1`, [limit]);
  let found = 0;
  for (const a of rows) {
    await query('update estate_agents set logo_tried_at = now() where id = $1', [a.id]);
    const site = a.website || domainOf(a.email);
    if (!site) continue;
    const out = await findLogo(a.id, site, fetchImpl).catch(() => ({}));
    if (out.ok) found++;
  }
  return found;
}

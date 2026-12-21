/**
 * The branded HTML email each survey brand's replies go out in (the owner, 21 Dec 2026: "a HTML email, fully
 * branded, fully brand guidelines for each business"). Dot writes the words; this wraps them in the brand's own
 * colours and name, from the registry (lib/survey-brands.js: `mail`, else its palette), so a new company has one
 * with no code change. Plain tables and inline styles, as email clients need; one brand only, never another's
 * name or link; a plain-text copy beside it. The words are escaped: a customer's own words never become markup.
 */
import { SURVEY_BRANDS } from './survey-brands.js';

const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function coloursOf(brand) {
  if (brand.mail) return brand.mail;
  const p = brand.palette || {};
  return { head: p.accent || '#17325a', onHead: p.onAccent || '#ffffff', accent: p.accent || '#17325a' };
}

/* Paragraphs from the words: a blank line starts a new one, a line starting "- " is a list item. */
function bodyHtml(text) {
  return String(text || '').trim().split(/\n\s*\n/).map((block) => {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    if (lines.length && lines.every((l) => /^[-*] /.test(l))) {
      return `<ul style="margin:0 0 16px;padding-left:20px">${lines.map((l) => `<li style="margin:0 0 6px">${esc(l.slice(2))}</li>`).join('')}</ul>`;
    }
    return `<p style="margin:0 0 16px">${lines.map(esc).join('<br>')}</p>`;
  }).join('');
}

/**
 * One email in a brand's look: { site, subject, words, button: { label, url }?, signoff }.
 * Returns { subject, html, text } or { error }.
 */
export function brandedEmail({ site, subject, words, button, signoff }) {
  const brand = SURVEY_BRANDS[site];
  if (!brand) return { error: `The brand is one of ${Object.keys(SURVEY_BRANDS).join(', ')}.` };
  if (!String(words || '').trim()) return { error: 'Give the words of the email.' };
  const c = coloursOf(brand);
  let btn = '';
  let btnText = '';
  if (button && button.url) {
    let u;
    try { u = new URL(button.url); } catch { return { error: 'The button link is not right.' }; }
    if (u.protocol !== 'https:') return { error: 'The button link must be https.' };
    btn = `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:8px 0 24px"><tr><td style="background:${c.accent};border-radius:8px">
<a href="${esc(u.href)}" style="display:inline-block;padding:14px 22px;color:#ffffff;font-weight:600;text-decoration:none;font-size:16px">${esc(button.label || 'Open')}</a></td></tr></table>`;
    btnText = `\n${button.label || 'Open'}: ${u.href}\n`;
  }
  const sign = String(signoff || `The ${brand.name} team`).trim();
  const foot = `${esc(brand.name)}${brand.phoneLabel ? ` &middot; ${esc(brand.phoneLabel)}` : ''} &middot; <a href="${esc(brand.origin)}" style="color:${c.accent}">${esc(brand.host)}</a>`;
  const html = `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f4f5f7">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f5f7"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:12px;overflow:hidden;font-family:Arial,Helvetica,sans-serif;color:#1b2430;font-size:16px;line-height:1.5">
<tr><td style="background:${c.head};color:${c.onHead};padding:20px 28px;font-size:20px;font-weight:700">${esc(brand.name)}</td></tr>
<tr><td style="padding:28px">${bodyHtml(words)}${btn}<p style="margin:0">${esc(sign).replace(/\n/g, '<br>')}</p></td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid #e6e8ec;font-size:13px;color:#5b6573">${foot}<br>Damp Surveying Limited</td></tr>
</table></td></tr></table></body></html>`;
  const text = `${String(words).trim()}\n${btnText}\n${sign}\n\n${brand.name}${brand.phoneLabel ? ` · ${brand.phoneLabel}` : ''} · ${brand.host}\nDamp Surveying Limited`;
  return { subject: String(subject || '').trim() || `${brand.name}`, html, text };
}

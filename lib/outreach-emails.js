/**
 * An outreach email in the brand's own look (content/outreach-emails.js has the words): its mark, colours, number and
 * site from the registry, one brand only, in plain tables and inline styles as email clients need, with a plain-text
 * copy. The first is plain on purpose: no pictures, no button. Nothing is sent from here: Dot, or a person, sends it
 * from the brand's own mailbox after lib/outreach.js says it may go.
 */
import { SURVEY_BRANDS } from './survey-brands.js';
import { SEQUENCES, sequenceFor } from '../content/outreach-emails.js';

const esc = (v) => String(v == null ? '' : v).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const typo = (s) => s.replace(/(\w)'(\w)/g, '$1\u2019$2').replace(/&quot;([^&]*?)&quot;/g, '\u201c$1\u201d');
const FONT = '\'Plus Jakarta Sans\',Arial,Helvetica,sans-serif', INK = '#11213c', MUTED = '#4a5871', GROUND = '#f5f5f3', LINE = '#dcdee1';
const TB = 'role="presentation" cellpadding="0" cellspacing="0" border="0"';
const TAG = { good: ['#1d6b46', '#e8f3ec'], warn: ['#8a5200', '#f7f1e8'] };
const PATHS = { agents: '/estate-agents', independence: '/our-independence', pricing: '/pricing' };

function blocks(c, brand) {
  const words = (s) => typo(esc(s)).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
  const card = (inner, gap = 0) => `<table ${TB} width="100%" style="margin:0 0 ${gap}px;background:#ffffff;border:1px solid ${LINE};border-radius:14px"><tr><td style="padding:16px">${inner}</td></tr></table>`;
  const frame = (inner, cap) => `<table ${TB} width="100%" style="margin:4px 0 ${cap ? 8 : 22}px;background:${GROUND};border-radius:16px"><tr><td style="padding:14px">${inner}</td></tr></table>${cap ? `<p style="margin:0 0 22px;font-size:13px;line-height:1.5;color:${MUTED}">${words(cap)}</p>` : ''}`;
  const facts = (rows, w) => `<table ${TB} width="100%" style="font-size:14px;line-height:1.4">${rows.map(([a, b]) => `<tr><td width="${w}" valign="top" style="padding:4px 0;color:${MUTED}">${words(a)}</td><td valign="top" style="padding:4px 0;color:${INK};font-weight:600">${words(b)}</td></tr>`).join('')}</table>`;
  return (b) => {
    if (typeof b === 'string') return `<p style="margin:0 0 16px">${words(b)}</p>`;
    if (b.cards) return frame(b.cards.map(([name, sub, tag, tone, rows], i) => card(`<p style="margin:0;font-size:18px;font-weight:800">${words(name)}</p><p style="margin:0 0 9px;font-size:14px;color:${MUTED}">${words(sub)}</p><span style="display:inline-block;background:${TAG[tone][1]};color:${TAG[tone][0]};font-size:13px;font-weight:700;line-height:1.3;padding:6px 11px;border-radius:99px">${words(tag)}</span><div style="height:8px;line-height:8px">&nbsp;</div>${facts(rows, 78)}`, i < b.cards.length - 1 ? 10 : 0)).join(''), b.caption);
    if (b.points) return `<table ${TB} width="100%" style="margin:0 0 10px">${b.points.map(([a, w]) => `<tr><td style="padding:0 0 14px"><strong>${words(a)}</strong><br>${words(w)}</td></tr>`).join('')}</table>`;
    if (b.facts) return frame(card(facts(b.facts, 140)));
    if (b.times) { const [t, sub, day, slots] = b.times; return frame(card(`<p style="margin:0;font-size:18px;font-weight:800">${words(t)}</p><p style="margin:0 0 12px;font-size:14px;color:${MUTED}">${words(sub)}</p><p style="margin:0 0 8px;font-size:14px;font-weight:700">${words(day)}</p><table ${TB} width="100%" style="font-size:15px;font-weight:700;text-align:center"><tr>${slots.map((s, i) => `<td${i === 1 ? ` bgcolor="${c.accent}"` : ''} style="border-radius:10px;padding:12px 4px;${i === 1 ? `background:${c.accent};color:#ffffff` : `border:1px solid ${LINE}`}">${s}</td>`).join('<td width="8"></td>')}</tr></table>`), b.caption); }
    if (b.steps) return frame(card(`<table ${TB} width="100%">${b.steps.map(([n, h, w], i) => { const e = i < b.steps.length - 1 ? `border-bottom:1px solid ${LINE};` : ''; const v = `${i ? 14 : 0}px`; return `<tr><td width="92" valign="top" style="${e}padding:${v} 12px 14px 0"><span style="font-size:32px;line-height:1;font-weight:800;color:${c.accent}">${n}</span><br><span style="font-size:12px;line-height:1.3;color:${MUTED}">working days</span></td><td valign="top" style="${e}padding:${v} 0 14px;font-size:14px;line-height:1.5"><strong>${words(h)}</strong><br>${words(w)}</td></tr>`; }).join('')}</table>`), b.caption);
    if (b.button) { const [label, where] = b.button; return where === 'agents' && !brand.agentsPage ? '' : `<table ${TB} style="margin:6px 0 22px"><tr><td bgcolor="${c.accent}" style="background:${c.accent};border-radius:12px"><a href="${brand.origin}${PATHS[where]}" style="display:inline-block;padding:15px 24px;font-family:${FONT};font-size:16px;font-weight:700;color:#ffffff;text-decoration:none">${words(label)}</a></td></tr></table>`; }
    return '';
  };
}
const plain = (b, brand) => (typeof b === 'string' ? b.replace(/\*\*/g, '') : b.cards ? b.cards.map(([n, s, t, , r]) => `${n} (${s}): ${t}. ${r.map((x) => x.join(' ')).join(', ')}.`).join('\n') : b.points ? b.points.map((x) => `${x[0]}: ${x[1]}`).join('\n') : b.facts ? b.facts.map((x) => x.join(': ')).join('\n')
  : b.steps ? b.steps.map((x) => `${x[0]} working days, ${x[1].toLowerCase()}: ${x[2]}`).join('\n') : b.button ? (b.button[1] === 'agents' && !brand.agentsPage ? '' : `${b.button[0]}: ${brand.origin}${PATHS[b.button[1]]}`) : '');

/** One email: { site, kind, role, touch: 1 to 3, firstName, agency, line, sender }. Returns { subject, preview, html, text } or { error }. */
export function outreachEmail({ site, kind, role, touch = 1, firstName, agency, line, sender = 'Tom', known = false }) {
  const brand = SURVEY_BRANDS[site], set = SEQUENCES[sequenceFor(kind, role)];
  if (!brand) return { error: 'Which brand is it from?' };
  if (!set || !set[touch - 1]) return { error: 'No email written for that one: estate and letting agents, housing, brokers, conveyancers, surveyors and valuers have three each.' };
  const m = set[touch - 1], c = brand.mail || { accent: (brand.palette || {}).accent || INK };
  const fill = (s) => s.replaceAll('{{first_name}}', String(firstName || '').trim() || 'there').replaceAll('{{agency}}', String(agency || '').trim() || 'your branch').replaceAll('{{line}}', String(line || '').trim());
  const deep = (b) => (typeof b === 'string' ? fill(b) : b);
  const body = m.body.map(deep).filter((b) => typeof b !== 'string' || b.trim());
  const draw = blocks(c, brand), mark = brand.mark || {};
  const logo = mark.img ? `<table ${TB}><tr><td style="padding-right:12px;border-right:1px solid #c5c9d0"><img src="${brand.origin}${mark.img}" width="62" height="44" alt="${esc(mark.alt || brand.name)}" style="display:block;border:0;font-size:16px;font-weight:800;color:${c.accent}"></td><td style="padding-left:12px;font-size:12px;line-height:1.35;font-weight:600;color:${MUTED}">${esc(mark.tag || '')}</td></tr></table>`
    /* A logo made of letters is drawn as letters, as the site's header sets it, so it shows even with pictures blocked. */
    : mark.word && mark.word.join('') === brand.name ? `<span style="font-size:24px;line-height:1.1;font-weight:800;letter-spacing:-.035em;color:${c.head || c.accent}">${esc(mark.word[0]).toUpperCase()}${mark.word[1] ? `<span style="color:${c.accent}">${esc(mark.word[1]).toUpperCase()}</span>` : ''}</span>${mark.tag ? `<br><span style="font-size:10px;line-height:1.8;font-weight:600;letter-spacing:.2em;color:${MUTED}">${esc(mark.tag).toUpperCase()}</span>` : ''}`
    : `<span style="font-size:20px;font-weight:800;color:${c.head || c.accent}">${esc(brand.name)}</span>`;
  const found = touch === 1 && !known ? 'We found your details on your website or a public listing. ' : '';
  const legal = `${brand.name} is a trading name of Damp Surveying Limited, registered in England and Wales, company number 17574155.`;
  const tel = brand.phone || `+44${String(brand.phoneLabel).replace(/\s/g, '').replace(/^0/, '')}`;
  const html = `<!doctype html><html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light only"><title>${typo(esc(m.subject))}</title>
<style>@import url('https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;600;700;800&display=swap');:root{color-scheme:light only}</style></head>
<body style="margin:0;padding:0;background:${GROUND}"><div style="display:none;max-height:0;overflow:hidden;opacity:0">${typo(esc(m.preview))}${'&#847;&zwnj;&nbsp;'.repeat(30)}</div>
<table ${TB} width="100%" bgcolor="${GROUND}" style="background:${GROUND}"><tr><td align="center" style="padding:24px 12px"><table ${TB} width="100%" style="max-width:560px;background:#ffffff;border:1px solid ${LINE};border-radius:18px;font-family:${FONT};font-size:16px;line-height:1.6;color:${INK};text-align:left">
<tr><td style="padding:24px 26px 18px">${logo}</td></tr>
<tr><td style="padding:6px 26px 10px">${body.map(draw).join('\n')}<p style="margin:0 0 18px">${esc(sender)}<br><span style="color:${MUTED}">${esc(brand.name)}<br><a href="tel:${tel}" style="color:${c.accent};font-weight:600">${esc(brand.phoneLabel)}</a></span></p></td></tr>
<tr><td style="padding:16px 26px 22px;border-top:1px solid ${LINE};font-size:12px;line-height:1.55;color:${MUTED}">${found}Not for you? Reply \u201cstop\u201d and we won\u2019t email you again.<br>${esc(legal)} <a href="${brand.origin}" style="color:${MUTED}">${esc(brand.host)}</a></td></tr></table></td></tr></table></body></html>`;
  const text = `${body.map((b) => plain(b, brand)).filter(Boolean).join('\n\n')}\n\n${sender}\n${brand.name}\n${brand.phoneLabel}\n\n${found}Not for you? Reply "stop" and we won't email you again.\n${legal} ${brand.host}`;
  return { subject: typo(m.subject), preview: typo(m.preview), html, text, touch };
}

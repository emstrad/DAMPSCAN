/**
 * Turns a referrer plus campaign parameters into a single channel label, and a
 * user-agent string into a coarse device class. Both are derived on the server
 * so the client cannot invent them.
 */

// Patterns are bare domains or labels, matched on label boundaries by `matches`
// below. Webmail is listed first and tested first: mail.google.com has to read
// as email, and it contains "google", so search cannot get first look.
const MAIL_HOSTS = [
  'mail', 'webmail', 'email', 'e-mail', 'outlook', 'office.com', 'hotmail',
  'mailchimp', 'sendgrid', 'list-manage.com', 'campaign-archive.com'
];

const SEARCH_HOSTS = [
  'google', 'bing', 'duckduckgo', 'yahoo', 'ecosia', 'baidu', 'yandex',
  'startpage', 'qwant', 'brave', 'search.brave', 'ask', 'aol', 'mojeek', 'searx'
];

const SOCIAL_HOSTS = [
  'facebook', 'fb', 'instagram', 'twitter', 'x.com', 't.co', 'linkedin',
  'lnkd.in', 'tiktok', 'reddit', 'pinterest', 'youtube', 'youtu.be',
  'nextdoor', 'threads', 'whatsapp', 'wa.me', 'snapchat', 'mumsnet'
];

/* AI assistants (the owner, 19 Dec 2026: enquiries from ChatGPT and the like read as "Another website",
   and Gemini as Google search). Tested before search: gemini.google.com contains "google". Each with the
   name the Growth tab and the Monday briefing show. */
const AI_TOOLS = [
  ['chatgpt', 'ChatGPT'], ['openai', 'ChatGPT'], ['perplexity', 'Perplexity'], ['gemini.google', 'Gemini'],
  ['bard.google', 'Gemini'], ['copilot.microsoft', 'Copilot'], ['copilot', 'Copilot'], ['claude', 'Claude'],
  ['meta.ai', 'Meta AI'], ['deepseek', 'DeepSeek'], ['grok', 'Grok'], ['mistral.ai', 'Mistral'], ['phind', 'Phind']
];
const AI_HOSTS = AI_TOOLS.map(([h]) => h);

const PAID_MEDIUMS = ['cpc', 'ppc', 'paid', 'cpm', 'cpv', 'display', 'retargeting'];

/** Hostname of a referrer, lowercased and without a leading www. Null when absent. */
export function referrerHost(referrer) {
  if (!referrer) return null;
  try {
    const host = new URL(referrer).hostname.toLowerCase();
    return host.replace(/^www\./, '') || null;
  } catch {
    return null;
  }
}

/**
 * Label-boundary match, never a bare substring. Plain `includes` would read
 * dailymail.co.uk as webmail and notgoogle.com as Google. A pattern matches only
 * as a run of whole dot-separated labels, at any position, so m.facebook.com and
 * us1.list-manage.com both resolve while dailymail.co.uk does not.
 */
function matches(host, list) {
  if (!host) return false;
  const labels = host.split('.');
  return list.some((needle) => {
    const parts = needle.split('.');
    for (let i = 0; i + parts.length <= labels.length; i += 1) {
      if (parts.every((part, j) => labels[i + j] === part)) return true;
    }
    return false;
  });
}

/* Google's AI Mode and AI Overviews add googsrc=ai... to the links they cite (ai-uk here). */
function googleAi(landingPage) {
  const m = /[?&]googsrc=([^&#]*)/i.exec(String(landingPage || ''));
  return !!m && /^ai/i.test(decodeURIComponent(m[1]));
}

/**
 * Which AI assistant sent the visit, or null. A tagged link (utm_source=chatgpt.com) first, then the
 * referrer, then Google's own AI answers.
 */
export function aiToolFor({ utm = {}, referrer = null, landingPage = null } = {}) {
  const find = (host) => host && (AI_TOOLS.find(([h]) => matches(host, [h])) || [])[1];
  const source = String(utm.utm_source || '').toLowerCase().replace(/^https?:\/\//, '').split('/')[0];
  return find(source) || find(referrerHost(referrer)) || (googleAi(landingPage) ? 'Google AI Mode' : null);
}

/**
 * Campaign parameters win, because a tagged link states its channel outright.
 * Only when there is nothing to go on does the referrer host decide.
 */
export function channelFor({ utm = {}, referrer = null, landingPage = null } = {}) {
  const medium = String(utm.utm_medium || '').toLowerCase();
  const source = String(utm.utm_source || '').toLowerCase();

  if (utm.gclid || utm.gbraid || utm.wbraid) return 'paid';
  if (medium && PAID_MEDIUMS.some((m) => medium.includes(m))) return 'paid';
  // Facebook puts fbclid on every link shared there, so alone it is a shared link and never an ad (1 Jan 2027: a landlord's
  // link counted as Google Ads).
  if (utm.fbclid) return 'social';
  // An ad shown inside an AI answer stays paid, above; anything else from an assistant is 'ai'.
  if (aiToolFor({ utm, referrer, landingPage })) return 'ai';
  if (medium === 'email' || medium === 'e-mail' || medium === 'newsletter') return 'email';
  if (medium.includes('social') || (source && matches(source, SOCIAL_HOSTS))) return 'social';
  if (medium === 'organic' || (source && matches(source, SEARCH_HOSTS))) return 'organic';
  if (source && matches(source, MAIL_HOSTS)) return 'email';
  if (medium === 'referral') return 'referral';

  const host = referrerHost(referrer);
  if (!host) return source || medium ? 'referral' : 'direct';
  // Webmail before search: mail.google.com contains "google" and must not be
  // credited to organic.
  if (matches(host, MAIL_HOSTS)) return 'email';
  if (matches(host, SEARCH_HOSTS)) return 'organic';
  if (matches(host, SOCIAL_HOSTS)) return 'social';
  return 'referral';
}

/** mobile / tablet / desktop. Tablets are checked first because most also say "Mobile". */
export function deviceFor(userAgent) {
  const ua = String(userAgent || '').toLowerCase();
  if (!ua) return 'desktop';
  if (/ipad|tablet|playbook|silk|kindle|(android(?!.*mobile))/.test(ua)) return 'tablet';
  if (/mobi|iphone|ipod|android|blackberry|iemobile|opera mini|windows phone/.test(ua)) return 'mobile';
  return 'desktop';
}

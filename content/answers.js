/**
 * The questions customers ask again and again, each with the one answer we give (the owner, 2 Jan 2027: "where Dot gets
 * it correct every time"). Every line here is already Scott's and Tom's own: their playbook, the price list or the
 * website. prepare_reply hands over the ones an email asks for, to be used word for word, and the reply check knows
 * them, so a true answer about VAT or qualifications no longer waits for a person. A question with no answer here is
 * never made up: it goes to Scott or Tom, and their answer is added.
 *
 * asks: how the question reads in an email. say: our words. from: where the answer comes from.
 */
import { SIZES, EXTRAS } from './prices.js';
const DRONE = EXTRAS.find((x) => x.key === 'drone').withSurvey;
const TIMBER = `Timber can be added to the same visit: £${SIZES[0].timber} more for one or two rooms, or £${SIZES[1].timber} more for a whole home.`;
const PRICES = `Our damp surveys are ${SIZES.map((s) => `£${s.damp} for ${s.scope.charAt(0).toLowerCase()}${s.scope.slice(1)}`).join('; ')}.`;
export const ANSWERS = [
  { key: 'vat', asks: /\bVAT\b/i, say: 'The price is the full amount, all included.', from: 'playbook, prices' },
  { key: 'skills', asks: /qualif|accredit|certified surveyor|\bCS(?:RT|TDB|SW)\b/i, say: 'Tom holds the FODCS qualification.', from: 'playbook, policies' },
  { key: 'pca', asks: /\bPCA\b/, say: 'We aren\u2019t PCA members.', from: 'playbook, policies' },
  { key: 'csrt', asks: /\bCS(?:RT|TDB|SW)\b/, say: 'We don\u2019t hold CSRT.', from: 'playbook, policies' },
  { key: 'guarantee', asks: /guarantee|warrant(?:y|ies)/i, say: 'We don\u2019t do the work, so any guarantee on it comes from the contractor who does.', from: 'playbook, policies' },
  { key: 'others', asks: /\b(?:view|opinion|thoughts?|comment|agree)\b[^.?!\n]{0,60}\b(?:findings|report|specialist|surveyor|contractor|quote)/i, say: 'We don\u2019t give a view on somebody else\u2019s findings, but we check the same places ourselves.', from: 'the owner, 31 Dec 2026' },
  { key: 'view', asks: /tanking|simpler (?:fix|solution)|whether[^.?!\n]{0,60}\b(?:need|needed|necessary|required|suitable)\b|do (?:i|we) need/i, say: 'We can\u2019t say what\u2019s needed until we\u2019ve visited. The report then sets out what needs doing and what doesn\u2019t.', from: 'the owner, 31 Dec 2026: no view before we have visited' },
  /* Scott's own answers, 2 Jan 2027. */
  { key: 'thermal', asks: /thermal|infra-?red/i, say: 'Thermal imaging is part of the standard survey.', from: 'Scott, 2 Jan 2027' },
  { key: 'air', asks: /extractor|ventilation|\bheating\b|occupan/i, say: 'We check the heating, ventilation and extractor fans too.', from: 'Scott, 2 Jan 2027' },
  { key: 'jps22', asks: /JPS ?-?22/i, say: 'Our surveys are aligned with JPS22.', from: 'Scott, 2 Jan 2027' },
  { key: 'permission', asks: /permission|(?:seller|vendor|owner)s?(?:'|\u2019)?s? (?:consent|agreement)/i, say: 'The permission can be asked for by you, the estate agent or us, whichever is easiest.', from: 'Scott, 2 Jan 2027' },
  { key: 'neighbour', asks: /neighbour|next door|adjoining (?:flat|house|property|owner)/i, say: 'We can take readings on the neighbour\u2019s side too, if the neighbour agrees.', from: 'Scott, 2 Jan 2027' },
  { key: 'dispute', asks: /\bdisput|neighbour[^.?!\n]{0,60}\b(?:responsib|fault|claim|party wall)|(?:mine|ours|my side|our side)[^.?!\n]{0,40}neighbour/i, say: 'We don\u2019t get involved in disputes, but you\u2019ll have a clear, independent report of what we found.', from: 'Scott, 2 Jan 2027' },
  { key: 'leaks', asks: /(?:check|look|inspect|test|whether|find|identify|detect|rule out|trace)[^?\n]{0,60}\b(?:leak|plumb)/i, say: 'We look for signs of plumbing leaks as part of the survey. If one needs tracing, the report will say so.', from: 'Scott, 2 Jan 2027' },
  { key: 'roof', asks: /(?:check|look|inspect|survey|whether|cover|includ|assess)[^?\n]{0,80}\b(?:roof|gutter)/i, say: `We check the affected area, the rooms around it and the outside, including gutters and the roof as far as we can see from the ground. If you\u2019d like the roof seen close up, a drone roof check can be added for £${DRONE}.`, from: 'Scott, 2 Jan 2027, and the price list' },
  { key: 'behind', asks: /borescope|boroscope|endoscope|(?:bring|use|with|have) an? (?!thermal)(?:\w+ )?camera (?:to|that|for)|behind (?:it\b|(?:the |a |our |my )?(?:\w+ )?(?:bench|unit|cupboard|wardrobe|bath|furniture))/i, say: 'We can look behind with a small camera if there\u2019s a gap. If there isn\u2019t, we\u2019d agree a small opening with you first.', from: 'Scott, 2 Jan 2027' },
  { key: 'photos', asks: /send[^.?!\n]{0,25}\b(?:photos?|pictures?|images?|videos?)\b/i, say: 'Please do send photos, by replying to this email.', from: 'how the inbox works' },
  { key: 'prices', asks: /(?:survey|price|pricing) options|options[^.?!\n]{0,30}\b(?:cost|price)|types? of survey|cost of each|price list/i, say: `${PRICES} ${TIMBER}`, from: 'price list' },
  { key: 'who', asks: /\bwho (?:would|will|is|does)\b.{0,30}\b(?:survey|visit|inspect|attend|com(?:e|ing)|carry(?:ing)? (?:it )?out)|\bsurveyor.s name\b/i, say: 'One of our own surveyors comes, and your page shows you who once you\u2019ve booked.', from: 'their page (lib/portal-view.js)' },
  { key: 'covers', asks: /list of (?:the |your )?checks|plan to check|what (?:is|would be|does|do|will|exactly)[^.?!\n]{0,40}(?:includ|cover|involve)|(?:survey|assessment|inspection|price|fee|quote)\b[^.?!\n]{0,20} (?:covers?|includes?|involves?)\b|what (?:you|we|they|the survey(?:or)?)(?:'d|\u2019d| would| will)? (?:check|inspect|look at)|comprehensive/i, say: 'The survey covers readings, an inspection inside and out, and photographs, to find the cause and set out what to do about it.', from: 'website, survey' },
  { key: 'costs', asks: /(?:outline|estimated?|repair|remedial|itemi[sz]ed|ball ?park).{0,30}(?:costs?|quot|estimate)|costs? (?:of|for) (?:the )?(?:repair|work|remedial)|quot\w+ for (?:the )?(?:repair|work|remedial)/i, say: 'The report gives clear recommendations but not repair costs, because we don\u2019t sell or carry out the work. When you have contractors\u2019 quotes, we\u2019ll go through them with you against the report.', from: 'playbook, policies' },
  { key: 'report', asks: /how (?:long|soon|quick)\b.{0,60}report|report.{0,40}(?:take|turnaround|timescale|time ?scale|ready|receive|have)|turnaround|timescale|\bcauses?\b|next steps|written report|(?:provide|receive|produce|get) (?:me |us )?(?:with )?a (?:\w+ ){0,2}report/i, say: 'You\u2019ll have the written report within 24 hours of the visit, with our readings, photographs, the likely cause and what to do about it.', from: 'playbook, policies' },
  { key: 'open', asks: /intrusive|invasive|open(?:ing)?[- ]up|drill|lift(?:ed|ing)?\b.{0,30}(?:floor|board)|floorboards?|behind (?:the )?(?:lining|plaster|dry)|inside the wall/i, say: 'The survey itself doesn\u2019t open anything up. Where the surveyor needs to see behind a surface or lift a board, a targeted invasive check is from \u00a385 for one area, always agreed with the owner first.', from: 'price list and website' },
  { key: 'readings', asks: /humidity|(?:moisture|condensation|meter|damp) readings?\b.{0,40}(?:\?|height|depth|humid|condens)|how (?:do|will) you (?:test|measure|establish)|methodolog/i, say: 'We measure moisture, humidity and surface temperatures, and check inside and out.', from: 'website' },
  { key: 'salts', asks: /carbide|salt(?:s)? (?:analysis|test)|gravimetric|lab(?:oratory)? (?:test|analysis)|air sampl|mould sampl/i, say: 'We don\u2019t do carbide or laboratory testing ourselves. Salt analysis can be arranged if it\u2019s needed, but in most cases it isn\u2019t necessary to find the cause.', from: 'playbook, policies' },
  { key: 'remedial', asks: /impartial|independent (?:view|opinion|advice|inspection|assessment)|tanking|(?:do|can|would|could) you (?:also )?(?:carry out|do|fix|repair|treat)|remedial work(?:s)? (?:your|you)/i, say: 'We survey and report only. We don\u2019t sell or carry out the work, so our findings are independent.', from: 'playbook, policies' },
  { key: 'deposit', asks: /(?:pay|need|require|take|put down|much|secure)[^.?!\n]{0,25}\bdeposit\b|\bdeposit (?:needed|required|to|and|amount)|how (?:do|can) (?:i|we) (?:pay|book)|payment terms/i, say: 'A 50% deposit secures the date, and the rest is due once your report is ready. You can move it free, or cancel for a full refund, up to 48 hours before.', from: 'playbook and website' }
];
/* How long we are there, by the price list's own minutes. */
const LONG = { 60: 'about an hour', 120: 'about two hours', 150: 'about two and a half hours', 180: 'about three hours' };
const HOW_LONG = /how long (?:the (?:visit|appointment|survey)|will (?:it|you)|you.{0,10}(?:need|be)|.{0,30}(?:likely to take|on site))|long you.{0,8}need on site|duration/i;
export const visitTakes = (minutes) => `The visit takes ${LONG[minutes] || 'one to three hours, depending on the size of the home'}.`;

const STANDARD = ['report', 'readings', 'covers', 'thermal', 'air'];
const WHOLE = 'The survey covers moisture, humidity and surface temperature readings, thermal imaging, the heating, ventilation and extractor fans, and an inspection inside and out. You\u2019ll have the written report within 24 hours of the visit, with photographs, the likely cause and what to do about it.';
/** The answers an email asks for, in order: [{ key, say }]. minutes is the survey's, when it is settled. */
export function answersFor(theirs, minutes) {
  const t = String(theirs || ''), out = ANSWERS.filter((a) => a.asks.test(t)).map((a) => ({ key: a.key, say: a.say }));
  const all = HOW_LONG.test(t) ? [...out, { key: 'visit', say: visitTakes(minutes) }] : out;
  /* Three or four lines that overlap read like a brochure: two or more of them become one. */
  const parts = all.filter((a) => STANDARD.includes(a.key));
  return parts.length < 2 ? all : [{ key: 'standard', say: WHOLE }, ...all.filter((a) => !STANDARD.includes(a.key))];
}
/** Two more that depend on their file: timber they asked for that nothing found calls for, and a report they have not sent. */
const REPORT = 'If you reply with your survey report, we\u2019ll read it before the visit.';
const CHEAPER = `If you\u2019d rather leave the timbers out, the damp survey on its own is £${SIZES[0].damp}.`;
export const extraAnswers = (theirs, file, offer) => [
  ...(offer.state === 'price' && offer.survey.size === 'localised' && offer.service === 'timber' && /cheap|lower|single area|just (?:the|one)|only (?:the|one)/i.test(theirs) ? [{ key: 'cheaper', say: CHEAPER }] : []),
  ...(offer.state === 'price' && offer.service === 'damp' && ANSWERS.find((a) => a.key === 'prices').asks.test(theirs) ? [{ key: 'timber', say: TIMBER }] : offer.service === 'damp' && file.home && file.home.timber_asked && file.home.timber_asked.value === true ? [{ key: 'timber', say: TIMBER }] : []),
  ...(!file.files.length && /\b(?:RICS|level (?:2|3|two|three)|home ?buyers?|survey(?:or)?(?:'s|\u2019s)? (?:report|found|flagged|identified|noted|recommend))/i.test(theirs) ? [{ key: 'send_report', say: REPORT }] : [])];
const ALL = [WHOLE, CHEAPER, TIMBER, REPORT, ...ANSWERS.map((a) => a.say), ...Object.keys(LONG).map((m) => visitTakes(Number(m))), visitTakes(0)];
const plain = (s) => s.replace(/[\u2018\u2019]/g, "'");
/** Our words with every approved answer, and every line this brief gave, taken out when they are word for word: what is left is what still needs checking. */
export const withoutAnswers = (words, given = []) => [...given, ...ALL].sort((a, b) => b.length - a.length).reduce((w, a) => w.split(plain(a)).join(' '), plain(String(words || '')));

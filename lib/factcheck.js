// Looks claims up in Google's Fact Check database: reviews published by fact-checking organisations.
const Detect = require('../public/detect.js');
const STOP = new Set('about after again also because been before being could does doing done from have having here into just like make many more most much only other over same should some such than that their them then there these they this those through very want were what when where which while will with would your youre dont wont cant share shocking breaking video'.split(' '));
const words = s => [...new Set((s.toLowerCase().replace(/https?:\S+/g, ' ').replace(/[’']/g, '').match(/[\p{L}\p{N}]+/gu) || []).filter(w => (w.length > 3 || /^\d{2,}$/.test(w)) && !STOP.has(w)))];
// Endings differ between tellings of one claim ("kill", "kills"), so compare the start of words.
const stem = w => /^\d/.test(w) ? w : w.slice(0, Math.max(4, Math.min(6, w.length - 1)));

// The headline, plus the sentences that say the most.
function queries(title, text) {
  let t = text.slice(0, 20000); for (const s of Detect.cues(t).spans.reverse()) if (s.name !== 'Absolute certainty') t = t.slice(0, s.start) + '. ' + t.slice(s.end);
  const lines = t.split(/(?<=[.!?…])\s+|\n+/).map(s => s.trim()).filter(s => words(s).length >= 3).slice(0, title ? 6 : 12);
  lines.sort((a, b) => Math.min(12, words(b).length) - Math.min(12, words(a).length));
  return [...new Set([title, ...lines].filter(s => s && words(s).length >= 2).map(s => words(s).slice(0, 9).join(' ')))].slice(0, 4);
}
function tone(r) {
  r = String(r).toLowerCase();
  if (/half|part(ly|ially)|mixture|mixed|mislead|context|satir|unproven|unsupported|exaggerat|cherry|parțial|trunchiat|trompeu|engañoso|irreführend/.test(r)) return 'mid';
  if (/false|fake|pants|incorrect|inaccurate|wrong|not true|untrue|hoax|scam|altered|doctored|fabricat|debunk|no evidence|baseless|fals|faux|falsch|bufala|nepravd/.test(r)) return 'bad';
  if (/\b(true|correct|accurate|adevărat|vrai|verdadero|wahr|richtig|vero)\b/.test(r)) return 'ok';
  return '';
}
const web = u => { try { return /^https?:$/.test(new URL(u).protocol); } catch { return false; } };

async function search(title, text, { key = process.env.GOOGLE_FACTCHECK_KEY, signal, get = fetch } = {}) {
  if (!key) return { state: 'off', matches: [] };
  const qs = queries(title, text); if (!qs.length) return { state: 'ok', matches: [] };
  const have = new Set(words(`${title} ${text}`).map(stem)), out = new Map();
  const done = await Promise.allSettled(qs.map(async q => {
    const r = await get(`https://factchecktools.googleapis.com/v1alpha1/claims:search?pageSize=10&query=${encodeURIComponent(q)}`, { headers: { 'x-goog-api-key': key }, signal: AbortSignal.any([AbortSignal.timeout(10000), ...(signal ? [signal] : [])]) });
    if (!r.ok) throw new Error(`Google Fact Check answered ${r.status}`);
    return (await r.json()).claims || [];
  }));
  if (signal?.aborted) throw signal.reason;
  for (const d of done) if (d.status === 'fulfilled') for (const c of d.value) {
    const w = words(c.text || '').map(stem), share = w.filter(x => have.has(x)).length;
    // Search is loose. Keep a review only if most of its claim appears in what is being checked.
    if (share < 3 || share / w.length < .6) continue;
    for (const v of c.claimReview || []) if (web(v.url) && !out.has(v.url)) out.set(v.url, { claim: c.text, by: c.claimant || '', url: v.url, site: v.publisher?.name || v.publisher?.site || new URL(v.url).hostname, rating: v.textualRating || 'Reviewed', tone: tone(v.textualRating), date: String(v.reviewDate || '').slice(0, 10), score: share / w.length });
  }
  const failed = done.filter(d => d.status === 'rejected'); if (failed.length) console.error(failed[0].reason.message);
  return { state: failed.length === done.length ? 'down' : 'ok', matches: [...out.values()].sort((a, b) => b.score - a.score).slice(0, 6) };
}
module.exports = { search, queries, tone, words };

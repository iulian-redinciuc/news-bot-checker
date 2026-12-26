const Detect = require('../public/detect.js'), { queries } = require('./factcheck.js');
const SATIRE = ['theonion.com', 'babylonbee.com', 'clickhole.com', 'waterfordwhispersnews.com', 'newsthump.com', 'thedailymash.co.uk', 'thebeaverton.com', 'betootaadvocate.com', 'timesnewroman.ro', 'der-postillon.com', 'legorafi.fr', 'elmundotoday.com', 'lercio.it', 'speld.nl'];
// Outlets whose names are often imitated, with the addresses they really use.
const OUTLETS = { bbc: ['BBC', 'bbc.com', 'bbc.co.uk', 'bbci.co.uk'], cnn: ['CNN', 'cnn.com'], reuters: ['Reuters', 'reuters.com'], nytimes: ['The New York Times', 'nytimes.com'], washingtonpost: ['The Washington Post', 'washingtonpost.com'], theguardian: ['The Guardian', 'theguardian.com'], foxnews: ['Fox News', 'foxnews.com'], abcnews: ['ABC News', 'abcnews.com', 'abcnews.go.com'], nbcnews: ['NBC News', 'nbcnews.com'], spiegel: ['Der Spiegel', 'spiegel.de'], lemonde: ['Le Monde', 'lemonde.fr'], digi24: ['Digi24', 'digi24.ro'], hotnews: ['HotNews', 'hotnews.ro'], g4media: ['G4Media', 'g4media.ro'] };
const under = (h, d) => h === d || h.endsWith('.' + d);

function signs(page, now = Date.now()) {
  const out = [], host = new URL(page.url).hostname, add = (name, bad, found) => out.push({ name, bad, found });
  const tokens = host.split(/[.-]/), hit = Object.entries(OUTLETS).find(([k, [, ...real]]) => tokens.includes(k) && !real.some(d => under(host, d)));
  add('Web address', !!hit, hit ? `${host} uses the name of ${hit[1][0]}, whose main site is ${hit[1][1]}. It may be an imitation or a local edition.` : host.includes('xn--') ? `${host} uses special characters that can mimic other letters.` : `${host} does not match the well-known names this app checks for imitation.`);
  if (host.includes('xn--')) out.at(-1).bad = true;
  if (page.social) return { signs: out, imitation: !!hit };
  add('Author', !page.author, page.author ? `Names an author: ${page.author.slice(0, 120)}` : 'No author named in the page details.');
  const age = (now - Date.parse(page.date)) / 864e5;
  add('Date', !(age < 365), !page.date || isNaN(age) ? 'No publication date found.' : age >= 365 ? `Published ${page.date}. Old stories are often shared again as if they were new.` : `Published ${page.date}`);
  if (page.full) add('Sources linked', !page.sources, page.sources ? `Links to ${page.sources} other website${page.sources > 1 ? 's' : ''}` : 'Links to no other website in the text.');
  return { signs: out, imitation: !!hit };
}

function report({ url, text, page, facts }) {
  const body = text || page?.text || '', title = page?.title || '', cues = Detect.cues(`${title}\n${body}`).kinds.map(k => k.name);
  const r = page && url ? signs(page) : { signs: [] }, host = url ? new URL(page?.url || url).hostname : '';
  const satire = SATIRE.some(d => under(host, d)), n = r.signs.filter(s => s.bad).length + cues.length;
  const m = facts.matches, worst = m.find(x => x.tone === 'bad') || m.find(x => x.tone === 'mid') || m[0];
  const read = !!(text || page?.text), few = Detect.cues(body).kinds.length === 0 && body.split(/\s+/).length < 8;
  let head, summary;
  if (satire) head = ['This is a satire site', 'mid'], summary = 'Its stories are jokes and are not meant to be believed.';
  else if (worst) head = worst.tone === 'ok' ? ['Fact-checkers back a similar claim', 'ok'] : worst.tone ? ['Fact-checkers disputed a similar claim', worst.tone] : ['Fact-checkers have covered this', 'mid'], summary = 'Open the reviews below to see if they are about the same claim, and whether this text repeats it or corrects it.';
  else if (!read) head = ['Could not read that page', ''], summary = 'It may be behind a login or paywall, or closed to automatic visits. Copy the text into the box and check again.';
  else if (few) head = ['Too short to judge', ''], summary = 'Add more of the text to get a useful result.';
  else head = r.imitation || n >= 4 ? ['Many warning signs', 'bad'] : n >= 2 ? ['Some warning signs', 'mid'] : ['No clear warning signs', ''], summary = n >= 2 || r.imitation ? 'This describes how it is presented, not whether it is true.' : 'That does not mean it is true. False claims are often written calmly, so check the claim itself.';
  const q = queries(title, body)[0] || '';
  return { head, summary, facts: facts.state, matches: m.map(({ score, ...x }) => x), signs: r.signs, cues, page: page ? { title, publisher: page.publisher, date: page.date, full: page.full } : null,
    links: q && !satire ? [{ title: 'Search all fact-checks', url: 'https://toolbox.google.com/factcheck/explorer/search/' + encodeURIComponent(q) }, { title: 'See who else reports it', url: 'https://news.google.com/search?q=' + encodeURIComponent(q) }] : [] };
}
module.exports = { report, signs };

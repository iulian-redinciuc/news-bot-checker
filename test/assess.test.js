const test = require('node:test'), assert = require('node:assert'), F = require('../lib/factcheck.js'), { report } = require('../lib/assess.js');
const POST = "SHARE this before they delete it!!! Drinking hot lemon water kills ALL viruses within 24 hours. Scientists confirmed it but the media won't tell you. My cousin was cured instantly.";
const none = { state: 'ok', matches: [] }, day = d => new Date(Date.now() - d * 864e5).toISOString().slice(0, 10);
const page = o => ({ url: 'https://paper.example/a', title: 'City extends library hours', text: 'The council voted seven to two on Tuesday to extend library hours from next spring.', author: 'A. Writer', date: day(3), full: true, sources: 2, publisher: 'Paper', ...o });
const reply = claims => async () => ({ ok: true, json: async () => ({ claims }) });
const claim = (text, rating, url = 'https://checker.example/1') => ({ text, claimant: 'Posts', claimReview: [{ url, textualRating: rating, publisher: { name: 'Checker' }, reviewDate: '2026-01-02T00:00:00Z' }] });

test('queries keep the claim and drop the bait', () => { const q = F.queries('', POST); assert.match(q[0], /drinking.*lemon.*water/); assert.ok(!q.some(x => /delete/.test(x))); });
test('ratings', () => { for (const [r, t] of [['False', 'bad'], ['Mostly false', 'bad'], ['Pants on Fire', 'bad'], ['Not true', 'bad'], ['Fals', 'bad'], ['Partly false', 'mid'], ['Half true', 'mid'], ['Missing context', 'mid'], ['True', 'ok'], ['Mostly True', 'ok'], ['Explainer', '']]) assert.equal(F.tone(r), t, r); });
test('related reviews kept, unrelated and unsafe ones dropped', async () => {
  const r = await F.search('', POST, { key: 'k', get: reply([claim('Drinking hot lemon water kills viruses', 'False'), claim('Lemon prices doubled in Spain last year', 'False', 'https://checker.example/2'), claim('Hot lemon water kills viruses', 'False', 'javascript:alert(1)')]) });
  assert.equal(r.matches.length, 1); assert.equal(report({ text: POST, facts: r }).head[0], 'Fact-checkers disputed a similar claim');
});
test('no key, and a failing database', async () => { assert.equal((await F.search('', POST, { key: '' })).state, 'off'); assert.equal((await F.search('', POST, { key: 'k', get: async () => ({ ok: false, status: 500 }) })).state, 'down'); });
test('headings', () => {
  const h = (p, o = {}) => report({ url: 'https://paper.example/a', page: p, facts: none, ...o }).head[0];
  assert.equal(h(page()), 'No clear warning signs'); assert.equal(h(page({ author: '', date: '', sources: 0 })), 'Some warning signs'); assert.equal(h(page({ date: day(900), sources: 0 })), 'Some warning signs');
  assert.equal(h(page({ url: 'https://www.bbc-news.example/a' })), 'Many warning signs'); assert.equal(h(page({ url: 'https://www.bbc.co.uk/news/1' })), 'No clear warning signs');
  assert.equal(h(page({ url: 'https://www.theonion.com/x' })), 'This is a satire site'); assert.equal(h(null), 'Could not read that page');
  assert.equal(report({ text: POST, facts: none }).head[0], 'Many warning signs'); assert.equal(report({ text: 'hello there', facts: none }).head[0], 'Too short to judge');
});

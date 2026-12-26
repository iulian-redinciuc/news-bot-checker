const test = require('node:test'), assert = require('node:assert'), D = require('../public/detect.js');
const now = Date.parse('2026-12-26T12:00:00Z'), T0 = Date.parse('2026-12-20T09:00:00Z');
test('obvious bot scores strong', () => {
  const posts = Array.from({ length: 12 }, (_, i) => ({ t: T0 + i * 18e5, text: 'Huge savings today only at our store http://x.example/' + i }));
  assert.equal(D.account({ user: 'deals84730215', created: '2026-12-01', total: '4000', followers: '10', following: '3000', photo: 'default', bio: 'empty', posts }, now).level, 'strong');
});
test('ordinary person scores few', () => {
  const g = [0, 1, 9, 26, 31, 55, 80, 81], tx = ['Lovely walk by the river this morning', 'Anyone know a good plumber nearby please', 'That match was unbelievable last night', 'Reading a great book about bees now', 'Dinner was a total disaster again today', 'Finally fixed the squeaky kitchen door', 'Rain all week and I love it', 'New job starts on Monday, wish me luck'];
  const r = D.account({ user: 'marta', created: '2019-02-01', total: '5000', followers: '300', following: '400', photo: 'own', bio: 'has', posts: g.map((h, i) => ({ t: T0 + h * 36e5, text: tx[i] })) }, now);
  assert.equal(r.level, 'few'); assert.equal(r.score, 0);
});
test('empty input is unknown, not clean', () => assert.equal(D.account({ user: 'a' }, now).level, 'unknown'));
test('new quiet user is not flagged', () => assert.equal(D.account({ user: 'jo12345678', created: '2026-12-10', total: '3', followers: '2', following: '60', photo: 'default', bio: 'empty' }, now).level, 'few'));
test('coordination found, reposts and short texts ignored', () => {
  const m = 'The new bridge toll will ruin every family in this town';
  const rows = ['a', 'b', 'c'].flatMap((u, i) => [{ user: u, text: m + (i ? ' #no' : ''), t: T0 + i * 6e4 }, { user: u, text: 'RT @z one two three four five six', t: T0 }, { user: u, text: 'good morning', t: T0 }]);
  const c = D.clusters(rows); assert.equal(c.length, 1); assert.equal(c[0].users.length, 3); assert.equal(c[0].span, 12e4);
});
test('csv: quotes, newlines, aliases, semicolons; json; missing columns', () => {
  const r = D.table('Username,Full Text,created_at\r\n@a,"Hi, ""you""\nthere",2026-12-20 09:00:00Z\r\n');
  assert.deepEqual([r[0].user, r[0].text, r[0].t], ['a', 'Hi, "you"\nthere', T0]);
  assert.equal(D.table('user;text\na;b, c')[0].text, 'b, c');
  assert.equal(D.table('[{"author":"q","body":"x"}]')[0].user, 'q');
  assert.throws(() => D.table('foo,bar\n1,2'));
});
test('times', () => {
  assert.equal(D.time('Sun Dec 20 09:00:00 +0000 2026'), T0); assert.equal(D.time(T0 / 1000), T0);
  assert.equal(D.time('2026-12-20 09:00:00+00:00'), T0); assert.equal(D.time('2026-12-20 09:00 UTC'), T0);
  assert.ok(isNaN(D.time('2026-12-20')));
  const l = D.timeline('2026-12-20 09:00Z | hello\nplain line'); assert.equal(l[0].t, T0); assert.equal(l[0].text, 'hello'); assert.ok(isNaN(l[1].t));
});
test('cues: bait flagged, plain news clean', () => {
  assert.ok(D.cues("SHARE before they delete this!!! Scientists confirmed it kills ALL viruses.").kinds.length >= 3);
  assert.equal(D.cues('The city council voted 7 to 2 on Tuesday to extend library hours, according to minutes published on its website.').kinds.length, 0);
});
test('5000 rows is quick', () => {
  const w = 'red blue green sun moon tree road car ship house bird fish'.split(' '), rows = Array.from({ length: 5000 }, (_, i) => ({ user: 'u' + i % 400, t: T0 + i * 1e4, text: Array.from({ length: 12 }, (_, j) => w[(i * 7 + j * j * (i % 11 + 1)) % 12]).join(' ') }));
  const s = Date.now(); D.batch(rows, now); assert.ok(Date.now() - s < 5000, 'took ' + (Date.now() - s));
});
test('links', () => {
  assert.equal(D.link('www.news.example/a-story?utm_source=x&id=4#top'), 'https://www.news.example/a-story?id=4');
  for (const bad of ['hello', 'two words.com', 'javascript:alert(1)', 'ftp://a.com', '']) assert.equal(D.link(bad), null);
  assert.equal(D.bare('https://www.a.com/B/'), D.bare('http://a.com/b'));
});
test('profile links', () => {
  const h = v => D.profile(v)?.handle ?? null;
  assert.equal(h('https://x.com/some_one?s=20'), 'some_one'); assert.equal(h('twitter.com/a_b/status/12'), 'a_b');
  assert.equal(h('https://www.tiktok.com/@a.b?_t=1'), 'a.b'); assert.equal(h('https://bsky.app/profile/a.bsky.social'), 'a.bsky.social');
  assert.equal(h('https://mastodon.example/@kim'), 'kim'); assert.equal(h('reddit.com/user/q-1/'), 'q-1');
  assert.equal(h('https://facebook.com/profile.php?id=100012345678'), ''); assert.equal(h('https://ro.linkedin.com/in/ana-pop-12345678'), '');
  for (const bad of ['https://instagram.com/p/abc', 'https://x.com/home', 'https://news.example/story', 'x']) assert.equal(h(bad), null);
});

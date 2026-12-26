// Uses replies shaped like the networks' documented APIs, not live calls.
const test = require('node:test'), assert = require('node:assert'), f = require('../lib/fetch.js');
let table = {}; f.json = async u => { const k = Object.keys(table).find(k => u.includes(k)); if (!k) throw new Error('404 ' + u); return table[k]; };
const { direct, parse } = require('../lib/profile.js'), { read } = require('../lib/article.js');
test('bluesky', async () => {
  table = { 'actor.getProfile?actor=a.bsky.social': { handle: 'a.bsky.social', createdAt: '2024-05-01T00:00:00Z', followersCount: 0, followsCount: 9, postsCount: 3, labels: [{ val: 'bot' }] },
    getAuthorFeed: { feed: [{ post: { author: { handle: 'a.bsky.social' }, record: { text: 'one\ntwo', createdAt: '2026-12-20T09:00:00.123Z' } } }, { reason: { $type: 'app.bsky.feed.defs#reasonRepost', indexedAt: '2026-12-21T09:00:00Z' }, post: { author: { handle: 'b' }, record: { text: 'x', createdAt: '2020-01-01T00:00:00Z' } } }, { reason: { $type: 'app.bsky.feed.defs#reasonPin' }, post: { record: { text: 'pin', createdAt: '2020-01-01T00:00:00Z' } } }] },
    getPostThread: { thread: { post: { author: { handle: 'a' }, record: { text: 'Hello', createdAt: '2026-12-20T09:00:00Z' } } } } };
  const d = await direct(parse('https://bsky.app/profile/a.bsky.social'));
  assert.deepEqual([d.created, d.followers, d.following, d.total, d.photo, d.bio], ['2024-05-01', 0, 9, 3, 'default', 'bot']);
  assert.deepEqual(d.posts, [{ time: '2026-12-20T09:00:00.123Z', text: 'one two' }, { time: '2026-12-21T09:00:00.000Z', text: 'RT @b: x' }]);
  assert.equal((await read('https://bsky.app/profile/a/post/3k')).text, 'Hello');
});
test('mastodon', async () => {
  table = { 'lookup?acct=kim%40other.example': { id: '7', username: 'kim', bot: false, created_at: '2022-11-01T00:00:00.000Z', followers_count: 4, following_count: 5, statuses_count: 6, note: '<p></p>', avatar: 'https://m.example/avatars/original/missing.png' }, 'accounts/7/statuses': [{ created_at: '2026-12-20T09:00:00.000Z', content: '<p>Tea &amp; toast</p>' }] };
  const d = await direct(parse('https://m.example/@kim@other.example')); assert.deepEqual([d.photo, d.bio, d.posts[0].text], ['default', 'empty', 'Tea & toast']);
});
test('closed networks and failures fall back to search', async () => { table = {}; assert.equal(await direct(parse('https://x.com/a')), null); assert.equal(await direct(parse('https://bsky.app/profile/a.b')), null); });

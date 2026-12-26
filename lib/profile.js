const net = require('./fetch.js'), json = (...a) => net.json(...a), { plain } = require('./article.js'), Detect = require('../public/detect.js');
const n = x => Number.isFinite(x) ? x : null, day = s => /^\d{4}-\d\d-\d\d/.test(s || '') ? s.slice(0, 10) : null;
const when = s => { const t = Date.parse(s); return isNaN(t) ? null : new Date(t).toISOString(); };

async function bluesky(p, opt) {
  const api = 'https://public.api.bsky.app/xrpc/', q = encodeURIComponent(p.handle);
  const [a, f] = await Promise.all([json(api + 'app.bsky.actor.getProfile?actor=' + q, opt), json(api + 'app.bsky.feed.getAuthorFeed?limit=100&actor=' + q, opt).catch(() => ({}))]);
  if (!a.handle) return null;
  return {
    handle: a.handle, created: day(a.createdAt), followers: n(a.followersCount), following: n(a.followsCount), total: n(a.postsCount), photo: a.avatar ? 'own' : 'default',
    bio: (a.labels || []).some(l => l.val === 'bot' && !l.neg) ? 'bot' : a.description?.trim() ? 'has' : 'empty',
    posts: (f.feed || []).filter(x => !/reasonPin$/.test(x.reason?.$type)).map(x => { const re = /reasonRepost$/.test(x.reason?.$type); return { time: when(re ? x.reason.indexedAt : x.post?.record?.createdAt), text: (re ? `RT @${x.post?.author?.handle}: ` : '') + (x.post?.record?.text || '') }; })
  };
}
async function mastodon(p, opt) {
  const u = new URL(p.url), acct = decodeURIComponent(u.pathname).replace(/^\/@|\/$/g, '');
  const a = await json(`${u.origin}/api/v1/accounts/lookup?acct=${encodeURIComponent(acct)}`, opt);
  if (!a.id || a.followers_count === undefined) return null;
  const s = await json(`${u.origin}/api/v1/accounts/${encodeURIComponent(a.id)}/statuses?limit=40`, opt).catch(() => []);
  return {
    handle: a.username, created: day(a.created_at), followers: n(a.followers_count), following: n(a.following_count), total: n(a.statuses_count),
    photo: /\/missing\.png/.test(a.avatar || '') || !a.avatar ? 'default' : 'own', bio: a.bot ? 'bot' : plain(a.note) ? 'has' : 'empty',
    posts: (Array.isArray(s) ? s : []).filter(x => !x.pinned).map(x => ({ time: when(x.created_at), text: x.reblog ? `RT @${x.reblog.account?.acct}: ${plain(x.reblog.content)}` : plain(x.content) }))
  };
}
const CLOSED = ['X', 'Instagram', 'TikTok', 'Threads', 'YouTube', 'Reddit', 'Telegram', 'Facebook', 'LinkedIn'];
// Returns null when the network does not publish its accounts openly.
async function direct(p, opt) {
  if (CLOSED.includes(p.site)) return null;
  const d = await (p.site === 'Bluesky' ? bluesky : mastodon)(p, opt).catch(e => { if (opt?.signal?.aborted) throw e; return null; });
  if (d) d.posts = d.posts.map(x => ({ time: x.time, text: x.text.replace(/\s+/g, ' ').slice(0, 1000) })).filter(x => x.time);
  return d;
}
module.exports = { direct, parse: Detect.profile };

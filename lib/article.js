const { Worker } = require('node:worker_threads'), path = require('node:path');
const net = require('./fetch.js'), { get, LinkError } = net, json = (...a) => net.json(...a);
const MAX = 60000;

// Pages are untrusted, and parsing a hostile one can use endless time or memory.
// Each gets its own thread, which is thrown away if it goes over the limits.
// Two at a time, to fit a small hosting plan.
let running = 0; const queue = [];
async function extract(page, ms = 20000) {
  if (running >= 2) await new Promise(r => queue.push(r)); else running++;
  try { return await parse(page, ms); } finally { queue.length ? queue.shift()() : running--; }
}
function parse({ body, type, url }, ms) {
  return new Promise((resolve, reject) => {
    const w = new Worker(path.join(__dirname, 'extract-worker.js'), { workerData: { bytes: body, type, url }, resourceLimits: { maxOldGenerationSizeMb: 128 } });
    const t = setTimeout(() => done(reject, new LinkError('unreadable')), ms);
    const done = (f, v) => { clearTimeout(t); w.terminate(); f(v); };
    w.once('message', m => done(resolve, m)); w.once('error', () => done(reject, new LinkError('unreadable'))); w.once('exit', () => done(reject, new LinkError('unreadable')));
  });
}

const plain = h => String(h || '').replace(/<br\s*\/?>|<\/p>/gi, '\n').replace(/<[^>]*>/g, '').replace(/&(lt|gt|quot|#39|apos|nbsp|amp);/g, (_, k) => ({ lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ', amp: '&' })[k]).trim();

// Open networks serve posts as data; their web pages are empty without JavaScript.
async function socialPost(url, opt) {
  const u = new URL(url); let m;
  if (u.hostname === 'bsky.app' && (m = u.pathname.match(/^\/profile\/([^/]+)\/post\/(\w+)/))) {
    const d = await json('https://public.api.bsky.app/xrpc/app.bsky.feed.getPostThread?depth=0&parentHeight=0&uri=' + encodeURIComponent(`at://${decodeURIComponent(m[1])}/app.bsky.feed.post/${m[2]}`), opt), p = d.thread?.post;
    if (typeof p?.record?.text === 'string') return { title: 'Post by @' + p.author?.handle, publisher: 'Bluesky', date: String(p.record.createdAt || '').slice(0, 10), text: p.record.text };
  } else if ((m = u.pathname.match(/^\/@[\w.@-]+\/(\d{10,})\/?$/))) {
    const d = await json(`${u.origin}/api/v1/statuses/${m[1]}`, opt);
    if (typeof d.content === 'string') return { title: 'Post by @' + d.account?.acct, publisher: u.hostname, date: String(d.created_at || '').slice(0, 10), text: plain(d.content) };
  }
  return null;
}

async function read(url, opt) {
  const post = await socialPost(url, opt).catch(e => { if (opt?.signal?.aborted) throw e; return null; });
  if (post?.text) return { ...post, url, full: true, cut: false, social: true };
  const r = await get(url, opt);
  if (/text\/plain/i.test(r.type)) { const t = r.body.toString('utf8'); return { title: '', publisher: new URL(r.url).hostname, date: '', text: t.slice(0, MAX), url: r.url, full: true, cut: t.length > MAX }; }
  if (r.type && !/html|xml/i.test(r.type)) throw new LinkError('not_a_page');
  const a = await extract(r);
  // Very short text usually means a paywall, a cookie wall or a page built by JavaScript.
  return { ...a, url: r.url, text: a.text.slice(0, MAX), full: a.text.length >= 500, cut: a.text.length > MAX };
}
module.exports = { read, extract, plain };

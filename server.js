const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const { LinkError } = require('./lib/fetch.js'), article = require('./lib/article.js'), profile = require('./lib/profile.js'), claude = require('./lib/claude.js');
const { CheckError, link } = claude;

const FILES = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/detect.js': ['detect.js', 'text/javascript'] };
const HEAD = { 'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; connect-src 'self'; img-src data: blob:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'", 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'cache-control': 'no-store' };
const sha = s => crypto.createHash('sha256').update(s).digest();

function readBody(req, max) {
  return new Promise((resolve, reject) => {
    const parts = []; let size = 0;
    req.on('data', c => { size += c.length; if (size > max) { reject(new CheckError('too_big')); req.resume(); req.removeAllListeners('data'); } else parts.push(c); });
    req.on('end', () => { try { const b = JSON.parse(Buffer.concat(parts)); b && typeof b === 'object' ? resolve(b) : reject(new CheckError('bad_request')); } catch { reject(new CheckError('bad_request')); } });
    req.on('error', reject);
  });
}
function image(v) {
  if (v == null) return null;
  const m = typeof v === 'string' && v.match(/^data:(image\/(?:jpeg|png|webp|gif));base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!m) throw new CheckError('image_rejected');
  return { type: m[1], data: m[2] };
}

function create({ password = '', dailyLimit = 100, parallel = 4, deps = {} } = {}) {
  const run = { read: article.read, direct: profile.direct, check: claude.check, lookup: claude.lookup, screenshot: claude.screenshot, ...deps };
  const want = sha(password); let busy = 0, day = '', used = 0;
  // Every use of Claude costs the owner money, so all of them pass through here.
  async function paid(f) {
    const d = new Date().toISOString().slice(0, 10); if (d !== day) { day = d; used = 0; }
    if (used >= dailyLimit) throw new CheckError('daily_limit');
    if (busy >= parallel) throw new CheckError('busy');
    used++; busy++; try { return await f(); } finally { busy--; }
  }
  const api = {
    async '/api/check'(b, signal) {
      const text = String(b.text ?? '').trim(), img = image(b.image), url = b.url ? link(b.url) : null;
      if (b.url && !url) throw new CheckError('bad_link');
      if (!text && !img && !url) throw new CheckError('bad_request');
      if (text.length > 60000) throw new CheckError('too_big');
      let page = null;
      if (url) try { page = await run.read(url, { signal }); } catch (e) { if (signal.aborted) throw e; if (e.code === 'blocked') throw new CheckError('bad_link'); }
      return { ...await paid(() => run.check({ url, text, image: img, page, signal })), text: page?.full && !text ? page.text : undefined };
    },
    async '/api/profile'(b, signal) {
      const p = profile.parse(b.url); if (!p) throw new CheckError('bad_link');
      const d = await run.direct(p, { signal });
      if (d) return { ...d, site: p.site, via: 'direct', sources: [] };
      return { handle: p.handle, ...await paid(() => run.lookup(p, signal)), site: p.site, via: 'search' };
    },
    async '/api/screenshot'(b, signal) {
      const img = image(b.image); if (!img) throw new CheckError('bad_request');
      return { ...await paid(() => run.screenshot(img, signal)), via: 'screenshot' };
    }
  };

  return http.createServer(async (req, res) => {
    const send = (status, body, type = 'application/json', extra) => { res.writeHead(status, { ...HEAD, 'content-type': type + '; charset=utf-8', ...extra }); res.end(body); };
    const url = req.url.split('?')[0];
    if (url === '/healthz') return send(200, '{"ok":true}');
    if (password) {
      const given = Buffer.from((req.headers.authorization || '').replace(/^Basic /i, ''), 'base64').toString(), pass = given.slice(given.indexOf(':') + 1);
      if (!crypto.timingSafeEqual(sha(pass), want)) return send(401, 'Password needed', 'text/plain', { 'www-authenticate': 'Basic realm="Fake news and bot checker", charset="UTF-8"' });
    } else if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host || '')) return send(403, 'Open this on the computer it runs on, or set ACCESS_PASSWORD.', 'text/plain'); // stops other sites reaching it by DNS tricks
    if (req.method === 'GET' && FILES[url]) return send(200, fs.readFileSync(path.join(__dirname, 'public', FILES[url][0])), FILES[url][1]);
    if (!Object.hasOwn(api, url)) return send(404, '{"error":"not_found"}');
    // Requiring JSON makes browsers refuse requests from other websites.
    if (req.method !== 'POST' || !/^application\/json\b/i.test(req.headers['content-type'] || '')) return send(405, '{"error":"bad_request"}');

    const stop = new AbortController(); res.on('close', () => { if (!res.writableFinished) stop.abort(); });
    let beat;
    try {
      const body = await readBody(req, 8e6);
      // Checks take minutes. Leading spaces are valid JSON and stop hosting proxies closing a quiet connection.
      res.writeHead(200, { ...HEAD, 'content-type': 'application/json; charset=utf-8', 'x-accel-buffering': 'no' }); res.write(' ');
      beat = setInterval(() => res.write(' '), 10000);
      res.end(JSON.stringify(await api[url](body, stop.signal)));
    } catch (e) {
      if (!(e instanceof CheckError) && !(e instanceof LinkError) && !stop.signal.aborted) console.error(e);
      const out = JSON.stringify({ error: e instanceof CheckError ? e.code : 'failed' });
      res.headersSent ? res.end(out) : send(400, out);
    } finally { clearInterval(beat); }
  });
}
module.exports = { create };

if (require.main === module) {
  const { HOST = '127.0.0.1', PORT = 3000, ACCESS_PASSWORD = '', DAILY_LIMIT = 100 } = process.env, limit = Number(DAILY_LIMIT);
  if (!['127.0.0.1', 'localhost', '::1'].includes(HOST) && ACCESS_PASSWORD.length < 12) { console.error('Set ACCESS_PASSWORD (12 characters or more) before opening this to a network. Without it, anyone could spend your Claude credit.'); process.exit(1); }
  if (!(limit >= 0)) { console.error('DAILY_LIMIT must be a number.'); process.exit(1); }
  const s = create({ password: ACCESS_PASSWORD, dailyLimit: limit }).listen(PORT, HOST, () => console.log(`Fake news and bot checker is running at http://${HOST}:${PORT}`));
  for (const k of ['SIGTERM', 'SIGINT']) process.on(k, () => { s.close(() => process.exit(0)); s.closeAllConnections(); });
}

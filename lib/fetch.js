// Opens links given by users. Only public web addresses on standard ports, checked on every
// connection and redirect, so a link can never reach the server's own network.
const http = require('node:http'), https = require('node:https'), dns = require('node:dns'), net = require('node:net'), zlib = require('node:zlib');

const blocked = new net.BlockList();
for (const [a, n] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]]) blocked.addSubnet(a, n, 'ipv4');
const globalV6 = new net.BlockList(); globalV6.addSubnet('2000::', 3, 'ipv6');
// Transition ranges can embed a private IPv4 address.
for (const [a, n] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16], ['3fff::', 20]]) blocked.addSubnet(a, n, 'ipv6');
function isPublic(ip) {
  const v = net.isIP(ip);
  if (v === 4) return !blocked.check(ip, 'ipv4');
  return v === 6 && globalV6.check(ip, 'ipv6') && !blocked.check(ip, 'ipv6');
}

class LinkError extends Error { constructor(code, status) { super(code); this.code = code; this.status = status; } }

// The address checked here is the address connected to, so DNS cannot change in between.
const guard = ok => (host, opt, cb) => dns.lookup(host, { ...opt, all: true }, (err, list) => {
  if (err) return cb(err);
  if (!list.length || !list.every(a => ok(a.address))) return cb(new LinkError('blocked'));
  opt.all ? cb(null, list) : cb(null, list[0].address, list[0].family);
});

function once(url, { accept, max, signal, ok, anyPort }) {
  return new Promise((resolve, reject) => {
    const u = new URL(url), host = u.hostname.replace(/^\[|\]$/g, '');
    if (!/^https?:$/.test(u.protocol) || u.username || (!anyPort && u.port) || (net.isIP(host) && !ok(host))) return reject(new LinkError('blocked'));
    const req = (u.protocol === 'https:' ? https : http).request(u, {
      signal, lookup: guard(ok), agent: false, headers: { 'user-agent': 'Mozilla/5.0 (compatible; NewsBotChecker/1.0)', accept, 'accept-language': 'en;q=0.8,*;q=0.5', 'accept-encoding': 'gzip, br, deflate' }
    }, res => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) { res.destroy(); let to; try { to = new URL(res.headers.location, u).href; } catch { return reject(new LinkError('unreadable')); } return resolve({ redirect: to }); }
      const enc = String(res.headers['content-encoding'] || '').toLowerCase(), un = { gzip: zlib.createGunzip, 'x-gzip': zlib.createGunzip, br: zlib.createBrotliDecompress, deflate: zlib.createInflate }[enc];
      const body = un ? res.pipe(un()) : res, parts = []; let size = 0;
      const stop = e => { res.destroy(); reject(e); };
      res.on('error', stop); res.on('aborted', () => stop(new LinkError('unreadable')));
      body.on('error', stop);
      // The limit counts unpacked bytes, so a small compressed file cannot fill memory.
      body.on('data', c => { size += c.length; if (size > max) stop(new LinkError('too_big')); else parts.push(c); });
      body.on('end', () => resolve({ status: res.statusCode, type: String(res.headers['content-type'] || ''), body: Buffer.concat(parts) }));
    });
    req.on('error', reject); req.end();
  });
}

async function get(url, o = {}) {
  const opt = { accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.1', max: 4e6, ok: isPublic, ...o, signal: AbortSignal.any([AbortSignal.timeout(o.ms || 12000), ...(o.signal ? [o.signal] : [])]) };
  try {
    for (let i = 0; i < 6; i++) {
      const r = await once(url, opt);
      if (r.redirect) { url = r.redirect; continue; }
      if (r.status >= 400) throw new LinkError('http', r.status);
      return { ...r, url };
    }
    throw new LinkError('unreadable');
  } catch (e) { if (o.signal?.aborted) throw o.signal.reason; throw e instanceof LinkError ? e : new LinkError(e.name === 'TimeoutError' || e.name === 'AbortError' ? 'timeout' : 'unreachable'); }
}
async function json(url, o) {
  const r = await get(url, { ...o, accept: 'application/json' });
  try { return JSON.parse(r.body.toString('utf8')); } catch { throw new LinkError('unreadable'); }
}
module.exports = { get, json, isPublic, LinkError };

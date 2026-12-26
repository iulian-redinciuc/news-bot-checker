const test = require('node:test'), assert = require('node:assert'), http = require('node:http'), zlib = require('node:zlib');
const { get, isPublic } = require('../lib/fetch.js'), { extract, read } = require('../lib/article.js'), { create } = require('../server.js');
const listen = s => new Promise(r => s.listen(0, '127.0.0.1', () => r(`http://127.0.0.1:${s.address().port}`)));
const local = { ok: () => true, anyPort: true };
const para = 'The council voted seven to two on Tuesday to extend library opening hours across the whole city from next spring. '.repeat(3);
const PAGE = `<html><head><title>x</title><meta property="og:title" content="Library hours extended"><meta property="og:site_name" content="City News"><meta property="article:published_time" content="2026-12-01T08:00:00Z"></head><body><nav>Home Sport</nav><article><h1>Library hours extended</h1><p>${para}</p><p>${para}</p><p>${para} <a href="https://council.example/minutes">minutes</a> <a href="/local">more</a></p></article></body></html>`;

test('private addresses are refused, public ones allowed', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.20.0.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '::1', '::', 'fe80::1', 'fd00::1', '::ffff:127.0.0.1', '::ffff:a00:1', '64:ff9b::7f00:1', '2002:7f00:1::', 'nonsense']) assert.equal(isPublic(ip), false, ip);
  for (const ip of ['1.1.1.1', '93.184.216.34', '2606:4700::1111']) assert.equal(isPublic(ip), true, ip);
});
test('blocked links: names, odd ports, ip spellings, other schemes', async () => {
  for (const u of ['http://localhost/', 'http://127.0.0.1/', 'http://2130706433/', 'http://0x7f.1/', 'http://[::1]/', 'http://1.1.1.1:22/', 'http://169.254.169.254/latest/meta-data', 'file:///etc/passwd', 'http://a:b@1.1.1.1/']) await assert.rejects(get(u), e => e.code === 'blocked', u);
});
test('a redirect to a private address is refused', async () => {
  const s = http.createServer((q, r) => { r.writeHead(302, { location: 'http://10.0.0.5/' }); r.end(); }), u = await listen(s);
  await assert.rejects(get(u, { anyPort: true, ok: ip => ip === '127.0.0.1' || isPublic(ip) }), e => e.code === 'blocked'); s.close();
});
test('compressed bombs, errors, slow sites and non-pages', async () => {
  const s = http.createServer((q, r) => {
    if (q.url === '/bomb') { r.writeHead(200, { 'content-encoding': 'gzip', 'content-type': 'text/html' }); return r.end(zlib.gzipSync(Buffer.alloc(2e7))); }
    if (q.url === '/pdf') { r.writeHead(200, { 'content-type': 'application/pdf' }); return r.end('x'); }
    if (q.url === '/slow') return; r.writeHead(404); r.end();
  }), u = await listen(s);
  for (const [p, c] of [['/bomb', 'too_big'], ['/pdf', 'not_a_page'], ['/none', 'http'], ['/slow', 'timeout']]) await assert.rejects(read(u + p, { ...local, ms: 700 }), e => e.code === c, p);
  s.closeAllConnections(); s.close();
});
test('article text and details are extracted', async () => {
  const s = http.createServer((q, r) => { r.writeHead(200, { 'content-type': 'text/html' }); r.end(PAGE); }), u = await listen(s), a = await read(u, local);
  assert.equal(a.title, 'Library hours extended'); assert.equal(a.publisher, 'City News'); assert.equal(a.date, '2026-12-01'); assert.ok(a.full); assert.equal(a.sources, 1); assert.match(a.text, /voted seven to two/); assert.doesNotMatch(a.text, /Home Sport/); s.close();
});
test('character sets are respected', async () => {
  const a = await extract({ body: Buffer.concat([Buffer.from('<title>'), Buffer.from([0xe3]), Buffer.from('</title>')]), type: 'text/html; charset=iso-8859-2', url: 'https://a.example/' }); assert.equal(a.title, 'ă');
});
test('a hostile page cannot freeze the server', async () => {
  const t = Date.now(); await extract({ body: Buffer.from('<div>'.repeat(4e5)), type: 'text/html', url: 'https://a.example/' }, 1500).catch(e => assert.equal(e.code, 'unreadable')); assert.ok(Date.now() - t < 4000);
});
const post = (u, p, b, h = {}) => fetch(u + p, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(b) });
test('server: password, limits, routing and errors', async () => {
  const s = create({ password: 'correct horse', hourlyLimit: 6, deps: { read: async u => ({ full: true, title: 'A title', text: 'T', url: u }), facts: async () => ({ state: 'ok', matches: [] }), direct: async p => p.site === 'Bluesky' ? { handle: 'a', posts: [] } : null } }), u = await listen(s);
  const auth = { authorization: 'Basic ' + btoa('me:correct horse') };
  assert.equal((await fetch(u)).status, 401); assert.equal((await post(u, '/api/check', {}, { authorization: 'Basic ' + btoa('me:wrong') })).status, 401);
  assert.equal((await fetch(u, { headers: auth })).status, 200); assert.equal((await fetch(u + '/healthz')).status, 200); assert.equal((await fetch(u + '/../package.json', { headers: auth })).status, 404);
  assert.equal((await fetch(u + '/api/check', { method: 'POST', headers: { ...auth, 'content-type': 'text/plain' }, body: '{}' })).status, 405);
  const j = async (p, b) => (await post(u, p, b, auth)).json();
  assert.equal((await j('/api/check', { url: 'nope' })).error, 'bad_link'); assert.equal((await j('/api/check', {})).error, 'bad_request');
  assert.equal((await j('/api/profile', { url: 'https://bsky.app/profile/a.b' })).found, true); assert.equal((await j('/api/profile', { url: 'https://x.com/ab' })).found, false);
  assert.equal((await j('/api/check', { url: 'https://a.example/s' })).text, 'T'); assert.equal((await j('/api/check', { text: 'x' })).text, undefined);
  assert.equal((await j('/api/check', { text: 'x' })).error, 'limit'); s.close();
});
test('on a personal computer, other host names are refused', async () => {
  const s = create({ local: true }), u = await listen(s); assert.equal((await fetch(u)).status, 200);
  const status = await new Promise(r => http.get(u, { headers: { host: 'evil.example' } }, x => r(x.statusCode))); assert.equal(status, 403); s.close();
});

// Runs the real SDK against a stand-in for the Claude API.
const test = require('node:test'), assert = require('node:assert'), http = require('node:http');
test('request shape, paused turns, parsing and refusals', async () => {
  const seen = []; let mode = 'ok';
  const s = http.createServer(async (q, r) => {
    let b = ''; for await (const c of q) b += c; b = JSON.parse(b); seen.push({ b, beta: q.headers['anthropic-beta'] });
    if (mode === 'key') { r.writeHead(401, { 'content-type': 'application/json' }); return r.end('{"type":"error","error":{"type":"authentication_error","message":"bad"}}'); }
    const paused = mode === 'ok' && seen.length === 1;
    const hit = [{ type: 'server_tool_use', id: 'srvtoolu_1', name: 'web_search', input: {} }, { type: 'web_search_tool_result', tool_use_id: 'srvtoolu_1', content: [{ type: 'web_search_result', url: 'https://ind.example/a', title: 'Ind', encrypted_content: 'x', page_age: null }] }];
    const reply = JSON.stringify({ found: true, page: { title: 'P', publisher: '', date: '' }, kind: 'factual', summary: 'S', claims: [{ claim: 'c', verdict: 'false', explanation: 'e', sources: [{ title: 't', url: 'https://ind.example/a' }] }] });
    const blocks = paused ? hit : mode === 'refuse' ? [] : [{ type: 'text', text: reply.slice(0, 20) }, { type: 'text', text: reply.slice(20) }];
    r.writeHead(200, { 'content-type': 'text/event-stream' }); const ev = d => r.write(`event: ${d.type}\ndata: ${JSON.stringify(d)}\n\n`);
    ev({ type: 'message_start', message: { id: 'm', type: 'message', role: 'assistant', model: b.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } });
    blocks.forEach((c, index) => { ev({ type: 'content_block_start', index, content_block: c.type === 'text' ? { type: 'text', text: '' } : c }); if (c.type === 'text') ev({ type: 'content_block_delta', index, delta: { type: 'text_delta', text: c.text } }); ev({ type: 'content_block_stop', index }); });
    ev({ type: 'message_delta', delta: { stop_reason: paused ? 'pause_turn' : mode === 'refuse' ? 'refusal' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 5 } }); ev({ type: 'message_stop' }); r.end();
  });
  await new Promise(r => s.listen(0, '127.0.0.1', r));
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${s.address().port}`; process.env.ANTHROPIC_API_KEY = 'test';
  const { check } = require('../lib/claude.js'), page = { full: true, url: 'https://paper.example/s', title: 'P', text: 'BODY' };
  const r = await check({ url: page.url, page, image: { type: 'image/png', data: 'AA' } });
  assert.equal(r.head[0], 'Contains false claims'); assert.equal(r.claims[0].links.length, 1); assert.equal(r.page.read, 'full');
  assert.equal(seen.length, 2); assert.equal(seen[1].b.messages.length, 2); assert.equal(seen[1].b.messages[1].content[0].type, 'server_tool_use');
  assert.match(seen[0].beta, /server-side-fallback/); assert.equal(seen[0].b.messages[0].content[0].type, 'image'); assert.match(seen[0].b.messages[0].content[1].text, /BODY/);
  mode = 'refuse'; await assert.rejects(check({ text: 'x' }), e => e.code === 'refused');
  mode = 'key'; await assert.rejects(check({ text: 'x' }), e => e.code === 'no_key');
  s.closeAllConnections(); s.close();
});

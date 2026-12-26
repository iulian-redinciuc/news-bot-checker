{
const $ = i => document.getElementById(i), D = Detect;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
const FIELDS = ['p-link', 'p-text', 'a-link', 'a-user', 'a-created', 'a-followers', 'a-following', 'a-total', 'a-photo', 'a-bio', 'a-posts', 'b-text'];
const pad = n => String(n).padStart(2, '0'), stamp = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
const base = new Date(); base.setDate(base.getDate() - 1); base.setHours(9, 0, 0, 0);
const at = m => stamp(new Date(+base + m * 6e4));

/* Invented examples */
const POST = "SHARE this before they delete it!!! Drinking hot lemon water kills ALL viruses within 24 hours. Scientists confirmed it but the media won't tell you. My cousin was cured instantly.";
const offers = ['Huge savings today only, grab yours at https://deals.example/a', 'Best prices of the year are here https://deals.example/b', 'Huge savings today only, grab yours at https://deals.example/c'];
const ACC = { 'a-user': 'sample_deals_84730215', 'a-created': at(-40 * 1440).slice(0, 10), 'a-followers': '41', 'a-following': '2870', 'a-total': '3900', 'a-photo': 'default', 'a-bio': 'empty', 'a-posts': Array.from({ length: 12 }, (_, i) => `${at(i * 30)} | ${offers[i % 3]}`).join('\n') };
const line = 'The new harbour toll will bankrupt every family in Eastport, say no before Friday';
const BATCH = 'account,time,text\n' + [
  ['sample_eastport_first', 0, line], ['sample_voter_55120987', 1, line + ' #NoToll'], ['sample_jane_4471902', 2, line + '!'], ['sample_truth_harbour', 4, line], ['sample_patriot_9082234', 5, line + ' #NoToll'],
  ...Array.from({ length: 8 }, (_, i) => ['sample_voter_55120987', 61 + i * 60, 'Stop the harbour toll now, sign the petition today https://petition.example/' + i]),
  ['sample_marta', 12, 'Does anyone know when the toll meeting starts tonight?'], ['sample_marta', 95, 'Found it, seven at the town hall'], ['sample_marta', 700, 'Long meeting. The toll exempts residents, which nobody mentioned.'],
  ['sample_oduya', 44, 'Ferry was late again this morning'], ['sample_oduya', 380, 'I would pay a small toll if the road got fixed']
].map(([u, m, t]) => `${u},${at(m)},"${t}"`).join('\n');

let pageText = '', view = 'post', report = null, last = null, ctl = null, actl = null;

/* ---------- Views ---------- */
function show() {
  const h = location.hash.slice(1); if (['post', 'account', 'batch'].includes(h)) view = h;
  for (const v of ['post', 'account', 'batch']) $('v-' + v).hidden = v !== view;
  document.querySelectorAll('nav a').forEach(a => a.hash === '#' + view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'));
}
addEventListener('hashchange', show);

/* ---------- Post ---------- */
function proof() {
  const t = $('p-text').value || pageText, c = D.cues(t); let h = '', i = 0;
  for (const s of c.spans) { h += esc(t.slice(i, s.start)) + `<mark title="${esc(s.name)}">${esc(t.slice(s.start, s.end))}</mark>`; i = s.end; }
  $('p-proof').innerHTML = t ? h + esc(t.slice(i)) : '';
  $('p-cues').innerHTML = !t.trim() ? '<li>Paste a post to see its pressure tactics marked here.</li>' : c.kinds.length ? c.kinds.map(k => `<li><h3>${k.name}</h3><p>${k.why}</p></li>`).join('') : '<li><h3>None of the usual pressure tactics</h3><p>Calm wording says nothing about whether it is true. Check the claims.</p></li>';
}
function drawReport() {
  const r = report, o = $('result'); o.hidden = !r; if (!r) return;
  const note = { off: 'Automatic fact-check search is not switched on for this site. Use the first link below to search yourself.', down: 'The fact-check database could not be reached. Use the first link below to search yourself.', ok: 'No published fact-check matches this text. That does not make it true: most claims are never reviewed.' }[r.facts];
  const say = m => `Rated “${m.rating}” by ${m.site}`;
  o.innerHTML = `<p class="verdict ${r.head[1]}">${esc(r.head[0])}</p>${r.page?.title ? `<p><b>${esc(r.page.title)}</b><br><span class="dim">${esc([r.page.publisher, r.page.date].filter(Boolean).join(', '))}</span></p>` : ''}<p>${esc(r.summary)}</p>${r.page && !r.page.full ? '<p class="dim">Only part of the page could be read. It may have a paywall.</p>' : ''}
  <ul>${r.matches.length ? r.matches.map(m => `<li><p class="tag ${m.tone}">${esc(say(m))}</p><h3>${esc(m.claim)}</h3><p class="dim">${esc([m.by && 'Claimed by ' + m.by, m.date && 'Reviewed ' + m.date].filter(Boolean).join('. '))}</p><a class="src" rel="noopener" href="${esc(m.url)}">Read the fact-check</a></li>`).join('') : `<li><h3>Published fact-checks</h3><p>${note}</p></li>`}
  ${r.signs.map(s => `<li><h3 class="${s.bad ? 'bad' : ''}">${esc(s.name)}</h3><p>${esc(s.found)}</p></li>`).join('')}</ul>
  ${r.links.map(l => `<a class="src" rel="noopener" href="${esc(l.url)}">${esc(l.title)}</a>`).join('')}
  <div class="row"><button id="p-copy">Copy report</button></div>`;
  $('p-copy').onclick = e => copy(e.target, [r.head[0], r.summary, ...r.matches.map(m => `${say(m)}: ${m.claim}\n${m.url}`), ...[...r.signs.filter(s => s.bad).map(s => `${s.name}: ${s.found}`), ...r.cues.map(c => `Wording: ${c}`)]].join('\n\n'));
}
async function copy(b, text) { const was = b.textContent; try { await navigator.clipboard.writeText(text); b.textContent = 'Copied'; } catch { b.textContent = 'Copying was blocked'; } setTimeout(() => b.textContent = was, 1800); }
const FAIL = {
  cancelled: 'Stopped.', limit: 'Too many checks this hour. Try again later.', busy: 'Several checks are already running. Try again in a minute.',
  bad_link: 'That link cannot be opened. Check it and try again.', too_big: 'That is too long. Paste a shorter part.', offline: 'The server could not be reached. Check that it is running.'
};
const fail = e => FAIL[e?.code] || 'That did not go through. Try again.';
async function call(path, body, signal) {
  let d; try { const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal }); d = await r.json(); } catch { throw { code: signal?.aborted ? 'cancelled' : 'offline' }; }
  if (d.error) throw { code: d.error }; return d;
}
const say = (id, t, bad) => { $(id).textContent = t; $(id).classList.toggle('err', !!bad); };

const forget = () => { report = null; pageText = ''; drawReport(); proof(); };
$('p-go').onclick = async () => {
  if (!$('p-link').value.trim() && /^(https?:\/\/|www\.)\S+$/i.test($('p-text').value.trim())) { $('p-link').value = $('p-text').value.trim(); $('p-text').value = ''; proof(); save(); }
  const text = $('p-text').value.trim(), raw = $('p-link').value.trim(), url = raw && D.link(raw);
  if (raw && !url) return say('p-msg', 'That does not look like a web link. Check it and try again.', 1);
  if (!text && !url) return say('p-msg', 'Add a link or some text first.', 1);
  forget(); $('p-go').disabled = true; $('p-stop').hidden = false;
  say('p-msg', 'Checking…');
  ctl = new AbortController();
  try {
    const { text: read, ...r } = await call('/api/check', { url, text }, ctl.signal);
    report = r; if (read) { pageText = read; proof(); } say('p-msg', ''); drawReport();
    if (innerWidth < 820) $('result').scrollIntoView({ block: 'start' });
  } catch (e) { say('p-msg', fail(e), e?.code !== 'cancelled'); }
  $('p-go').disabled = false; $('p-stop').hidden = true;
};
$('p-stop').onclick = () => ctl?.abort();
$('p-clear').onclick = () => { ctl?.abort(); $('p-text').value = $('p-link').value = ''; forget(); say('p-msg', ''); save(); $('p-text').focus(); };
$('p-text').oninput = forget;
// A pasted link replaces the invented example, so the two are never checked together.
$('p-link').oninput = () => { if ($('p-text').value === POST && D.link($('p-link').value)) $('p-text').value = ''; forget(); };

/* ---------- Account ---------- */
const LV = { strong: ['Strong signs of automation', 'bad'], some: ['Some signs of automation', 'mid'], few: ['Few signs of automation', 'ok'], unknown: ['Not enough information', ''], declared: ['Says it is automated', 'mid'] };
const sigs = r => r.signals.map(s => `<li class="sig"><b>${esc(s.name)}</b><b class="${s.pts > 0 ? 'bad' : s.pts < 0 ? 'ok' : 'dim'}">${s.pts > 0 ? '+' : s.pts < 0 ? '−' : ''}${Math.abs(s.pts)}</b><p>${esc(s.found)}</p>${s.pts > 0 ? `<p class="dim">${esc(s.but)}</p>` : ''}</li>`).join('') + (r.capped ? '<li class="dim">New account, handle, photo and bio count for 20 points at most, because many real newcomers look like this.</li>' : '');
function drawAccount() {
  const v = i => $('a-' + i).value.trim();
  const posts = D.timeline($('a-posts').value);
  const r = D.account({ user: v('user').replace(/^@/, ''), created: v('created'), followers: v('followers'), following: v('following'), total: v('total'), photo: v('photo'), bio: v('bio'), posts });
  const [t, c] = LV[r.level], known = r.level !== 'unknown';
  $('a-out').innerHTML = `<p class="verdict ${c}">${t}</p>${known ? `<div class="bar ${c}"><i style="width:${r.score}%"></i></div><p>${r.score} out of 100, from ${r.signals.length} checks</p>` : '<p>Fill in more details. At least three checks are needed for a result.</p>'}${known && r.signals.length < 6 ? '<p class="dim">This rests on few checks. Adding timed posts would help most.</p>' : ''}<ul>${sigs(r)}</ul>`;
}
const setAll = o => { for (const k in o) if ($(k)) $(k).value = o[k]; };
$('v-account').oninput = drawAccount;
const blank = () => { for (const k in ACC) $(k).value = ''; };
function fill(d) {
  blank(); const put = (id, x) => { if (x !== null && x !== undefined && x !== '') $(id).value = x; };
  put('a-user', d.handle && String(d.handle).replace(/^@/, '')); put('a-created', d.created); put('a-followers', d.followers); put('a-following', d.following); put('a-total', d.total); put('a-photo', d.photo); put('a-bio', d.bio);
  $('a-posts').value = (d.posts || []).map(p => (p.time ? p.time.replace(/\.\d+Z$/, 'Z').replace('T', ' ') + ' | ' : '') + p.text.replace(/\s+/g, ' ')).join('\n');
  drawAccount(); save();
}
$('a-go').onclick = async () => {
  const p = D.profile($('a-link').value);
  if (!p) return say('a-msg', 'That does not look like a profile link. It should lead to the account, such as https://bsky.app/profile/name.', 1);
  say('a-msg', `Looking up this ${p.site} profile…`); $('a-go').disabled = true; $('a-stop').hidden = false; actl = new AbortController();
  try {
    const d = await call('/api/profile', { url: p.url }, actl.signal); fill(d);
    say('a-msg', d.found ? `Read directly from ${d.site}, with ${d.posts.length} recent posts.` : `${d.site} did not share this profile. Open it yourself and copy the numbers into the boxes below.`);
  } catch (e) { say('a-msg', fail(e), e?.code !== 'cancelled'); }
  $('a-go').disabled = false; $('a-stop').hidden = true;
};
$('a-stop').onclick = () => actl?.abort();
$('a-clear').onclick = () => { actl?.abort(); blank(); $('a-link').value = ''; drawAccount(); save(); };
$('a-sample').onclick = () => { actl?.abort(); blank(); $('a-link').value = ''; setAll(ACC); drawAccount(); save(); };

/* ---------- Batch ---------- */
function scan() {
  last = null; $('b-out').innerHTML = $('b-groups').innerHTML = ''; $('b-copy').disabled = true;
  let rows; try { rows = D.table($('b-text').value); } catch (e) { return say('b-msg', e instanceof SyntaxError ? 'That JSON could not be read. It should be a list of posts.' : e.message, 1); }
  if (!rows.length) return say('b-msg', 'No posts found. Add rows below the column names.', 1);
  const cut = rows.length > 5000; rows = rows.slice(0, 5000);
  last = D.batch(rows); $('b-copy').disabled = false;
  const timed = rows.filter(r => !isNaN(r.t)).length, n = last.accounts.length;
  say('b-msg', `Scanned ${rows.length.toLocaleString()} posts from ${n.toLocaleString()} accounts.${cut ? ' Only the first 5,000 posts were used.' : ''}${timed < rows.length ? ` ${rows.length - timed} had no readable time.` : ''}`);
  $('b-groups').innerHTML = `<h2>${last.clusters.length ? 'Accounts posting the same text' : 'No shared scripts found'}</h2>` + (last.clusters.length ? '<ul>' + last.clusters.slice(0, 10).map(c => `<li><h3>${c.users.length} accounts${c.span !== null ? ' within ' + D.dur(c.span) : ''}</h3><p>“${esc(c.text.slice(0, 280))}”</p><p class="dim">${c.users.slice(0, 12).map(u => '@' + esc(u)).join(', ')}${c.users.length > 12 ? ` and ${c.users.length - 12} more` : ''}</p></li>`).join('') + '</ul>' : '<p>No text of five or more words appears on three or more accounts.</p>');
  $('b-out').innerHTML = `<h2>Accounts, most suspicious first</h2><ul class="acc">${last.accounts.slice(0, 100).map(r => `<li><details><summary><span><b>@${esc(r.user)}</b><br><span class="${LV[r.level][1] || 'dim'}">${LV[r.level][0]}${r.level === 'unknown' && r.signals.some(s => s.name === 'Shared script' && s.pts) ? ', but posts the same text as others' : ''}</span></span>${r.level === 'unknown' ? '' : `<span class="bar ${LV[r.level][1]}"><i style="width:${r.score}%"></i></span><b>${r.score}</b>`}</summary><ul>${sigs(r)}</ul></details></li>`).join('')}</ul>${n > 100 ? '<p class="dim">Showing the top 100. Copy the results to get them all.</p>' : ''}`;
}
$('b-go').onclick = scan;
$('b-sample').onclick = () => { $('b-text').value = BATCH; scan(); save(); };
$('b-file').onchange = async () => { const f = $('b-file').files[0]; if (!f) return; if (f.size > 2e7) return say('b-msg', 'That file is over 20 MB. Split it first.', 1); $('b-text').value = await f.text(); scan(); };
// A leading quote stops spreadsheets running cells that start like a formula.
const cell = s => '"' + String(s).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""') + '"';
$('b-copy').onclick = e => last && copy(e.target, 'account,score,result,reasons\n' + last.accounts.map(r => [r.user, r.level === 'unknown' ? '' : r.score, LV[r.level][0], r.signals.filter(s => s.pts > 0).map(s => s.found).join('; ')].map(cell).join(',')).join('\n'));

/* ---------- Start, remember ---------- */
function save() { try { const s = Object.fromEntries(FIELDS.map(i => [i, $(i).value])); if (s['b-text'].length > 2e5) delete s['b-text']; localStorage.setItem('checker', JSON.stringify(s)); } catch {} }
addEventListener('input', save);
function start() {
  let old = null; try { old = JSON.parse(localStorage.getItem('checker')); } catch {}
  setAll({ 'p-text': POST, ...ACC, 'b-text': BATCH, ...old });
  show(); proof(); drawReport(); drawAccount(); scan();
}
start();
}

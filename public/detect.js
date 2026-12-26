// Detection logic, no DOM. Points are hand-set rules of thumb, not a trained model.
const Detect = (() => {
  const DAY = 864e5;

  /* ---------- Wording cues in a post (English) ---------- */
  const CUES = [
    ['Pressure to share', /\b(share|repost|retweet|forward|spread)( this)?( now| fast| widely)?( (before|to everyone|with everyone|if you)\b[^.!?\n]{0,40})|\bbefore (they|it'?s|it is|this is|this gets)[^.!?\n]{0,20}(delete|deleted|removed|taken down|banned)\b/gi, 'Urgency pushes people to pass it on before checking.'],
    ['Hidden-truth framing', /\b(they|doctors|the media|mainstream media|the government|big pharma|elites?)( really)? (don'?t|do not|doesn'?t|won'?t|will not) (want|tell|report|show|talk)[^.!?\n]{0,30}|\bwake up\b|\bcover[- ]?up\b|\bwhat they'?re hiding\b/gi, 'Treats missing coverage as proof, which makes the claim impossible to test.'],
    ['Unnamed authority', /\b(scientists|experts|doctors|insiders|researchers|studies|sources|a study|a doctor|an insider)( have| has)? (say|says|said|confirm|confirms|confirmed|admit|admits|admitted|prove|proves|proved|proven|reveal|reveals|revealed|show|shows)\b/gi, 'No name, institution or paper you could look up.'],
    ['Absolute certainty', /\b(100 ?%|guaranteed|undeniable|irrefutable|miracle|instantly|proven fact|cures? (all|every|any)|kills? (all|every|any))/gi, 'Real findings rarely come without limits.'],
    ['Loaded language', /\b(shocking|outrageous|disgusting|horrifying|bombshell|terrifying|evil|traitors?|sheeple|you won'?t believe)\b/gi, 'Aims for a reaction rather than giving information.'],
    ['Shouting', /(?:\b[A-Z]{4,}\b[ ,]*){2,}|[!?]{3,}/g, 'Capitals and stacked punctuation are common in engagement bait.']
  ];
  function cues(text) {
    const hits = [];
    CUES.forEach(([name, re, why], k) => {
      for (const m of text.matchAll(re)) hits.push({ k, name, why, start: m.index, end: m.index + m[0].trimEnd().length });
    });
    hits.sort((a, b) => a.start - b.start || b.end - a.end);
    const out = []; let end = 0;
    for (const h of hits) if (h.start >= end) { out.push(h); end = h.end; }
    return { spans: out, kinds: [...new Map(hits.map(h => [h.k, h])).values()] };
  }

  /* ---------- Parsing ---------- */
  // Date-only values return NaN on purpose: read as midnight they would look like bursts.
  function time(v) {
    v = String(v ?? '').trim();
    if (/^\d{10}(\.\d+)?$/.test(v)) return v * 1000;
    if (/^\d{13}$/.test(v)) return +v;
    if (!/\d:\d\d/.test(v)) return NaN;
    const tw = v.match(/^\w{3} (\w{3}) (\d+) ([\d:]+) ([+-]\d{4}) (\d{4})$/);
    if (tw) return Date.parse(`${tw[2]} ${tw[1]} ${tw[5]} ${tw[3]} ${tw[4]}`);
    return Date.parse(v.replace(/^(\d{4}-\d\d-\d\d) +(?=\d)/, '$1T').replace(/ (?=(UTC|Z|[+-]\d\d:?\d\d)$)/, '').replace(/UTC$/, 'Z'));
  }
  function day(v) {
    v = String(v ?? '').trim();
    const m = v.match(/^(\d{4})-(\d\d)-(\d\d)$/);
    if (m) return +new Date(m[1], m[2] - 1, m[3]);
    const t = time(v); return isNaN(t) ? Date.parse(v) : t;
  }
  function timeline(s) {
    return s.split(/\r?\n/).filter(l => l.trim()).map(l => {
      const m = l.match(/^\s*(\d{4}-\d\d-\d\d[T ]\d\d?:\d\d(?::\d\d(?:\.\d+)?)?(?: ?(?:Z|UTC|[+-]\d\d:?\d\d))?)\s*[|,;\t-]?\s*(.*)$/);
      return m ? { t: time(m[1]), text: m[2] } : { t: NaN, text: l.trim() };
    });
  }
  function csv(s) {
    s = s.replace(/^\uFEFF/, '');
    const head = s.split(/\r?\n/, 1)[0];
    const sep = [',', '\t', ';'].sort((a, b) => head.split(b).length - head.split(a).length)[0];
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (q) { if (c === '"') { if (s[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
      else if (c === '"' && cell === '') q = true;
      else if (c === sep) { row.push(cell); cell = ''; }
      else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
      else cell += c;
    }
    if (cell || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
    return rows.filter(r => r.some(x => x.trim()));
  }
  const COLS = {
    user: ['account', 'author', 'username', 'user', 'handle', 'screen_name', 'user_name', 'author_username', 'from'],
    text: ['text', 'content', 'post', 'tweet', 'body', 'message', 'full_text', 'caption', 'comment'],
    t: ['time', 'timestamp', 'created_at', 'date', 'datetime', 'posted_at', 'created_utc', 'published_at'],
    created: ['account_created', 'user_created_at', 'joined', 'account_created_at'],
    followers: ['followers', 'followers_count', 'follower_count'],
    following: ['following', 'following_count', 'friends_count'],
    total: ['total_posts', 'statuses_count', 'posts_count', 'tweet_count']
  };
  const num = v => { v = String(v ?? '').replace(/[,\s]/g, ''); return v === '' || isNaN(v) ? null : Math.max(0, +v); };
  function table(s) {
    let rows;
    if (/^\s*\[/.test(s)) {
      const a = JSON.parse(s); const keys = [...new Set(a.flatMap(o => Object.keys(o ?? {})))];
      rows = [keys, ...a.map(o => keys.map(k => String(o?.[k] ?? '')))];
    } else rows = csv(s);
    const head = (rows[0] || []).map(h => h.trim().toLowerCase().replace(/[ .-]+/g, '_')), at = {};
    for (const k in COLS) at[k] = COLS[k].map(n => head.indexOf(n)).find(i => i >= 0) ?? -1;
    if (at.user < 0 || at.text < 0) throw new Error('The first row needs column names, including one for the account (such as "account") and one for the post text (such as "text").');
    const get = (r, k) => at[k] < 0 ? '' : (r[at[k]] ?? '').trim();
    return rows.slice(1).map(r => ({ user: get(r, 'user').replace(/^@/, ''), text: get(r, 'text'), t: time(get(r, 't')),
      created: get(r, 'created'), followers: get(r, 'followers'), following: get(r, 'following'), total: get(r, 'total') })).filter(r => r.user && r.text);
  }

  /* ---------- Text similarity ---------- */
  function shingles(text) {
    const w = text.toLowerCase().replace(/https?:\S+|[@#]\S+/g, ' ').match(/[\p{L}\p{N}']+/gu) || [];
    const s = new Set();
    if (w.length >= 5) for (let i = 0; i + 2 < w.length; i++) s.add(w.slice(i, i + 3).join(' '));
    return s;
  }
  const alike = (a, b) => { let n = 0; for (const x of a) if (b.has(x)) n++; return n / (a.size + b.size - n || 1); };
  const isRepost = t => /^RT @/i.test(t);

  function clusters(rows) {
    const list = [], index = new Map();
    for (const r of rows) {
      if (isRepost(r.text)) continue;
      const s = shingles(r.text); if (!s.size) continue;
      const cand = new Set(); for (const x of s) (index.get(x) || []).forEach(c => cand.add(c));
      let best = null, top = .6;
      for (const c of cand) { const v = alike(s, c.s); if (v >= top) { top = v; best = c; } }
      if (best) best.rows.push(r);
      else { const c = { s, rows: [r] }; list.push(c); for (const x of s) index.has(x) ? index.get(x).push(c) : index.set(x, [c]); }
    }
    return list.map(c => {
      const ts = c.rows.map(r => r.t).filter(t => !isNaN(t)).sort((a, b) => a - b);
      return { text: c.rows[0].text, rows: c.rows, users: [...new Set(c.rows.map(r => r.user))], span: ts.length === c.rows.length ? ts.at(-1) - ts[0] : null };
    }).filter(c => c.users.length >= 3).sort((a, b) => b.users.length - a.users.length);
  }

  /* ---------- Account signals ---------- */
  const dur = ms => ms < 9e4 ? Math.round(ms / 1000) + ' seconds' : ms < 54e5 ? Math.round(ms / 6e4) + ' minutes' : ms < 2 * DAY ? Math.round(ms / 36e5) + ' hours' : Math.round(ms / DAY) + ' days';

  function account(a, now = Date.now()) {
    const sig = [], add = (name, pts, found, but) => sig.push({ name, pts, found, but });
    const posts = (a.posts || []).filter(p => p.text || !isNaN(p.t));
    const own = posts.filter(p => p.text && !isRepost(p.text));
    const ts = posts.map(p => p.t).filter(t => !isNaN(t)).sort((x, y) => x - y);
    const created = a.created ? day(a.created) : NaN, age = (now - created) / DAY;
    const total = num(a.total), followers = num(a.followers), following = num(a.following);

    if (age >= 0 && total !== null) {
      const r = total / Math.max(1, age);
      add('Posting volume', r >= 144 ? 30 : r >= 72 ? 22 : r >= 36 ? 12 : 0, `About ${r < 10 ? r.toFixed(1) : Math.round(r)} posts a day since it was created`, 'News outlets and heavy reposters also post a lot.');
    }
    if (age >= 0) add('Account age', age < 30 ? 12 : age < 90 ? 7 : age > 1095 ? -8 : 0, `Created ${dur(age * DAY)} ago`, 'Everyone is new once, and old accounts can be bought or hacked.');
    if (followers !== null && following !== null) {
      const r = following / Math.max(1, followers);
      add('Follow pattern', following >= 500 && r >= 10 ? 12 : following >= 500 && r >= 5 ? 6 : 0, `Follows ${following.toLocaleString()}, followed by ${followers.toLocaleString()}`, 'People who mostly read follow far more than they are followed.');
    }
    if (a.user) { const d = /\d{5,}$/.test(a.user); add('Handle', d ? 8 : 0, d ? 'Ends in a long run of digits' : 'No long run of digits', 'Some platforms suggest names like this to real people.'); }
    if (a.photo) add('Profile photo', a.photo === 'default' ? 8 : 0, a.photo === 'default' ? 'Default or missing' : 'Has its own photo', 'Many private people skip it, and fake photos are easy to make.');
    if (a.bio) add('Bio', a.bio === 'empty' ? 4 : 0, { empty: 'Empty', bot: 'Says the account is automated', has: 'Filled in' }[a.bio], 'Plenty of people leave it blank.');

    if (ts.length >= 7) {
      const g = ts.slice(1).map((t, i) => t - ts[i]), mean = g.reduce((x, y) => x + y) / g.length;
      if (mean > 0) {
        const cv = Math.sqrt(g.reduce((x, y) => x + (y - mean) ** 2, 0) / g.length) / mean;
        add('Clockwork timing', cv < .15 ? 28 : cv < .35 ? 14 : 0, cv < .35 ? `Posts about every ${dur(mean)}, with little variation` : 'Gaps between posts vary, as they do for people', 'Scheduling tools make real brands look regular too.');
      }
    }
    if (ts.length >= 5) {
      let best = 1; for (let i = 0, j = 0; i < ts.length; i++) { while (ts[i] - ts[j] > 6e4) j++; best = Math.max(best, i - j + 1); }
      add('Bursts', best >= 5 ? 15 : 0, best >= 5 ? `${best} posts within one minute` : 'No minute with five or more posts', 'Threads published in one go look like this.');
    }
    if (ts.length >= 40 && ts.at(-1) - ts[0] >= 3 * DAY) {
      const h = new Set(ts.map(t => new Date(t).getUTCHours())); let run = 0, quiet = 0;
      for (let i = 0; i < 48; i++) { run = h.has(i % 24) ? 0 : run + 1; quiet = Math.max(quiet, Math.min(run, 24)); }
      add('Sleep', quiet < 3 ? 18 : 0, quiet < 3 ? 'Active around the clock, with no regular rest' : `Regularly quiet for ${quiet} hours a day`, 'Shared accounts and shift workers can look sleepless.');
    }
    if (own.length >= 5) {
      const s = own.slice(0, 300).map(p => shingles(p.text)), raw = own.slice(0, 300).map(p => p.text.toLowerCase().trim());
      let n = 0; s.forEach((x, i) => { if (s.some((y, j) => i !== j && (raw[i] === raw[j] || (x.size && y.size && alike(x, y) >= .6)))) n++; });
      const f = n / s.length;
      add('Repeated text', f >= .5 ? 22 : f >= .25 ? 12 : 0, `${Math.round(f * 100)}% of posts nearly repeat another one`, 'Shops and event pages repeat announcements.');
      const hosts = {}; own.forEach(p => { const m = p.text.match(/https?:\/\/(?:www\.)?([^\/\s?#]+)/i); if (m) hosts[m[1]] = (hosts[m[1]] || 0) + 1; });
      const [host, c] = Object.entries(hosts).sort((x, y) => y[1] - x[1])[0] || ['', 0];
      const push = c / own.length >= .7;
      add('Links', push ? 8 : 0, push ? `${Math.round(c / own.length * 100)}% of posts link to ${host}` : 'Not pushing a single site', 'Writers and shops link to their own site.');
    }
    if (a.cluster !== undefined) {
      const c = a.cluster, fast = c && c.span !== null && c.span <= 6e5, sameDay = c && c.span !== null && c.span <= DAY;
      add('Shared script', fast ? 30 : sameDay ? 15 : c ? 8 : 0, c ? `Posted nearly the same text as ${c.users.length - 1} other accounts${c.span !== null ? ' within ' + dur(c.span) : ''}` : 'No text shared with other accounts', 'Campaigns, petitions and memes spread copied text too.');
    }
    // Looks alone (new, no photo, no bio, odd handle) describe many real newcomers, so together they add at most 20.
    const LOOKS = ['Account age', 'Handle', 'Profile photo', 'Bio'];
    const sum = f => sig.filter(f).reduce((n, s) => n + s.pts, 0);
    const looks = sum(s => LOOKS.includes(s.name)), capped = looks > 20;
    const score = Math.max(0, Math.min(100, Math.min(20, looks) + sum(s => !LOOKS.includes(s.name))));
    const enough = sig.length >= 3;
    const level = a.bio === 'bot' ? 'declared' : score >= 60 ? 'strong' : score >= 30 ? 'some' : enough ? 'few' : 'unknown';
    sig.sort((x, y) => y.pts - x.pts);
    return { user: a.user, score, level: enough || level === 'declared' ? level : 'unknown', signals: sig, capped, posts: posts.length };
  }

  function batch(rows, now) {
    const cl = clusters(rows), by = new Map();
    rows.forEach(r => by.has(r.user) ? by.get(r.user).push(r) : by.set(r.user, [r]));
    const mine = new Map();
    const span = c => c.span ?? Infinity;
    cl.forEach(c => c.users.forEach(u => { if (!mine.has(u) || span(c) < span(mine.get(u))) mine.set(u, c); }));
    const accounts = [...by].map(([user, rs]) => {
      const f = k => rs.find(r => r[k])?.[k] || '';
      return account({ user, posts: rs, created: f('created'), followers: f('followers'), following: f('following'), total: f('total'), cluster: mine.get(user) || null }, now);
    }).sort((x, y) => y.score - x.score);
    return { rows: rows.length, accounts, clusters: cl };
  }
  /* ---------- Links ---------- */
  // Accepts links without https://, drops tracking parameters and the fragment.
  function link(v) {
    v = String(v ?? '').trim(); if (!v || /\s/.test(v)) return null;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(v)) v = 'https://' + v;
    let u; try { u = new URL(v); } catch { return null; }
    if (!/^https?:$/.test(u.protocol) || !/\.[a-z]{2,}$/i.test(u.hostname) || u.username) return null;
    u.hash = '';
    for (const k of [...u.searchParams.keys()]) if (/^(utm_.*|fbclid|gclid|igsh|igshid|mc_[ce]id|si|ref|ref_src|ref_url|s|t|mibextid|share_id|_[rt])$/i.test(k)) u.searchParams.delete(k);
    return u.href;
  }
  const bare = u => { try { const x = new URL(u); return x.hostname.replace(/^(www|m|mobile|amp)\./, '') + decodeURIComponent(x.pathname).replace(/\/+$/, '').toLowerCase() + x.search; } catch { return ''; } };
  // handle is '' where the address is an id or generated slug, which would trip the handle check unfairly.
  const SITES = [
    ['X', /^(x|twitter)\.com$/, /^\/@?(\w{1,15})(?:\/|$)/, /^(home|explore|search|i|intent|share|hashtag|settings|login)$/i],
    ['Instagram', /^instagram\.com$/, /^\/([\w.]+)(?:\/|$)/, /^(p|reel|reels|stories|explore|tv|accounts)$/i],
    ['TikTok', /^tiktok\.com$/, /^\/@([\w.]+)/], ['Threads', /^threads\.(net|com)$/, /^\/@([\w.]+)/],
    ['YouTube', /^youtube\.com$/, /^\/@([^\/]+)/], ['Reddit', /^(old\.|new\.)?reddit\.com$/, /^\/(?:u|user)\/([\w-]+)/i],
    ['Bluesky', /^bsky\.app$/, /^\/profile\/([^\/]+)/], ['Telegram', /^(t\.me|telegram\.me)$/, /^\/(?:s\/)?(\w{4,})/, /^(joinchat|share)$/i],
    ['Facebook', /^facebook\.com$/, /^\/([\w.-]+)(?:\/|$)/, /^(profile\.php|people|groups|watch|share|story\.php|permalink\.php|photo|photo\.php|events|marketplace|reel|login)$/i]
  ];
  function profile(v) {
    const url = link(v); if (!url) return null;
    const u = new URL(url), h = u.hostname.replace(/^(www|m|mobile)\./, ''), path = decodeURIComponent(u.pathname);
    if (h === 'facebook.com' && ((path === '/profile.php' && u.searchParams.get('id')) || /^\/people\/[^/]+\/\d+/.test(path))) return { site: 'Facebook', handle: '', url };
    if (/(^|\.)linkedin\.com$/.test(h) && /^\/(in|company)\/[^/]+/.test(path)) return { site: 'LinkedIn', handle: '', url };
    if (h === 'youtube.com' && /^\/(channel|c|user)\/[^/]+/.test(path)) return { site: 'YouTube', handle: '', url };
    for (const [site, dom, re, no] of SITES) if (dom.test(h)) { const m = path.match(re); return m && !no?.test(m[1]) ? { site, handle: m[1], url } : null; }
    const m = path.match(/^\/@([\w.-]+)(?:@[\w.-]+)?\/?$/); // Mastodon and similar
    return m ? { site: h, handle: m[1], url } : null;
  }
  return { link, bare, profile, cues, time, timeline, table, clusters, account, batch, dur, DAY };
})();
if (typeof module !== 'undefined') module.exports = Detect;

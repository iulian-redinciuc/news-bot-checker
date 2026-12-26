const { parentPort, workerData } = require('node:worker_threads');
const { parseHTML } = require('linkedom'), { Readability } = require('@mozilla/readability');
const { bytes, type, url } = workerData, buf = Buffer.from(bytes);
const cs = type.match(/charset=["']?([\w-]+)/i)?.[1] || buf.subarray(0, 4096).toString('latin1').match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] || 'utf-8';
let html; try { html = new TextDecoder(cs).decode(buf); } catch { html = buf.toString('utf8'); }
const { document } = parseHTML(html);
const meta = (...n) => { for (const x of n) { const v = document.querySelector(`meta[property="${x}"],meta[name="${x}"]`)?.getAttribute('content')?.trim(); if (v) return v; } return ''; };
let ld = {};
for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
  try { const d = JSON.parse(s.textContent), all = [d, d['@graph']].flat(2).filter(Boolean); const a = all.find(x => /Article|Posting/.test(String(x['@type']))); if (a) { ld = a; break; } } catch {}
}
const info = {
  title: meta('og:title', 'twitter:title') || document.querySelector('title')?.textContent?.trim() || '',
  publisher: meta('og:site_name') || (typeof ld.publisher?.name === 'string' ? ld.publisher.name : '') || new URL(url).hostname.replace(/^www\./, ''),
  date: String(meta('article:published_time', 'date', 'pubdate') || ld.datePublished || '').slice(0, 10),
  author: meta('author') || [ld.author].flat().map(a => typeof a === 'string' ? a : a?.name).filter(x => typeof x === 'string').join(', '),
  description: meta('og:description', 'description')
};
const art = new Readability(document).parse();
const own = new URL(url).hostname.replace(/^www\./, ''), sites = new Set();
for (const m of (art?.content || '').matchAll(/<a\b[^>]*?\bhref="(https?:\/\/[^"]+)"/gi)) { try { const h = new URL(m[1]).hostname.replace(/^www\./, ''); if (h !== own && !h.endsWith('.' + own) && !own.endsWith('.' + h)) sites.add(h); } catch {} }
if (!info.author && art?.byline) info.author = art.byline.replace(/\s+/g, ' ').trim();
let text = (art?.textContent || '').replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
if (typeof ld.articleBody === 'string' && ld.articleBody.length > text.length) text = ld.articleBody.trim();
for (const k in info) info[k] = String(info[k]).slice(0, 500);
parentPort.postMessage({ ...info, text, sources: sites.size });

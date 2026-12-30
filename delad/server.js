// Hämtar flöden åt den delade appen. Sparar ingenting: kanaler och val finns bara i användarens enhet.
//   /api/flode?u=<adress>&t=<ämne>   artiklarna i ett flöde
//   /api/last?u=<adress>             är artikeln låst?
//   /api/youtube?k=<@namn eller id>  kanalens senaste videor
// Flödeslogiken följer fetch.py och youtube.py i roten.
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; PersonalRSSReader/1.0)' };
const NAMES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', hellip: '…', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', auml: 'ä', aring: 'å', ouml: 'ö', Auml: 'Ä', Aring: 'Å', Ouml: 'Ö', eacute: 'é', Eacute: 'É', uuml: 'ü', aelig: 'æ', oslash: 'ø' };
const point = n => n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : '';
export const unescape = s => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (m, h, d, n) => h ? point(parseInt(h, 16)) : d ? point(+d) : NAMES[n] ?? m);
const clean = (s, n) => {
  s = unescape(unescape(s || '')).replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  return s.length <= n ? s : s.slice(0, n).replace(/\s\S*$/, '') + '…';
};
const iso = d => d.toISOString().slice(0, 19) + 'Z';
const when = s => { const t = Date.parse((s || '').trim()); return isNaN(t) ? null : iso(new Date(Math.min(t, Date.now()))); };

class Fel extends Error { constructor(status, text) { super(text); this.status = status; } }

// Bara vanliga https-adresser med värdnamn, inga ip-nummer, portar eller lösenord.
export function address(raw) {
  let u; try { u = new URL(raw); } catch { throw new Fel(400, 'ogiltig adress'); }
  if (u.protocol !== 'https:' || u.port || u.username || u.password || raw.length > 1000 || !/\.[a-z][a-z0-9-]*$/i.test(u.hostname) || /\.(local|internal|localhost)$/i.test(u.hostname)) throw new Fel(400, 'ogiltig adress');
  return u.href;
}

async function open(url, ttl) {
  for (let i = 0; i < 5; i++) {
    const r = await fetch(address(url), { headers: UA, redirect: 'manual', signal: AbortSignal.timeout(10000), cf: { cacheEverything: true, cacheTtlByStatus: { '200-299': ttl, '300-599': 0 } } });
    if (r.status >= 300 && r.status < 400 && r.headers.get('location')) { url = new URL(r.headers.get('location'), url).href; await r.body?.cancel(); continue; }
    if (!r.ok) { await r.body?.cancel(); throw new Fel(502, 'sajten svarade ' + r.status); }
    return { r, url };
  }
  throw new Fel(502, 'för många omdirigeringar');
}

// Gratisnivån ger 10 ms processortid per anrop, så texten läses och tolkas så sparsamt som möjligt.
// Med find letas ett mönster upp bit för bit utan att hela sidan sparas. Läsningen slutar vid första träffen.
async function read(url, ttl, find, max = 3e6) {
  const { r, url: final } = await open(url, ttl);
  const kind = /charset=["']?([\w-]+)/i.exec(r.headers.get('content-type') || '')?.[1] || 'utf-8';
  let dec; try { dec = new TextDecoder(kind); } catch { dec = new TextDecoder(); }
  const reader = r.body.getReader(); let text = '', size = 0, hit = null;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const part = dec.decode(value, { stream: true }); size += part.length;
    text = find ? text.slice(-100) + part : text + part;
    if ((find && (hit = find.exec(text))) || size > max) { await reader.cancel(); break; }
  }
  return { text, url: final, hit };
}

const cached = f => { const m = new Map(); return n => m.get(n) || m.set(n, f(n)).get(n); };
const tagRx = cached(n => new RegExp(`<(?:[\\w-]+:)?${n}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${n}>`, 'i'));
const attrRx = cached(n => new RegExp(`\\s${n}=(?:"([^"]*)"|'([^']*)')`, 'i'));
const field = (x, ...names) => {
  for (const n of names) {
    const m = tagRx(n).exec(x);
    if (m) { const c = /^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/.exec(m[1]); return c ? c[1] : unescape(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')); }
  }
  return '';
};
const attr = (tag, n) => { const m = attrRx(n).exec(tag); return m ? unescape(m[1] ?? m[2]) : ''; };

// Kort nyckel för en adress (två 32-bitars FNV-1a). Behöver bara vara stabil och unik bland några tusen artiklar.
export function id(s) {
  let a = 0x811c9dc5, b = 0x1000193;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x01000197); }
  return [a, b].map(n => (n >>> 0).toString(16).padStart(8, '0')).join('');
}

const OP_PATH = /\/(ledare|ledarkronika|kronikor|kronikorer|kronika|kolumner|opinion|commentisfree|columns?|columnists)\//i;
const OP_TITLE = /^(ledare|krönika|kolumn|opinion)\s*[:.|]/i;
const OP_DN = /^[A-ZÅÄÖÉ][\p{L}\d_-]+( [A-ZÅÄÖÉ][\p{L}\d_-]+){1,2}: (?!["”])/u;
const opinion = (url, title) => { const u = new URL(url); return OP_PATH.test(u.pathname) || OP_TITLE.test(title) || (u.hostname === 'www.dn.se' && OP_DN.test(title)); };

export function parse(xml, topic) {
  const out = [];
  for (const [, , x] of xml.matchAll(/<(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/g)) {
    if (out.length >= 60) break;
    const links = [...x.matchAll(/<(?:atom:)?link\b[^>]*>/gi)].map(m => m[0]).filter(t => attr(t, 'href') && (attr(t, 'rel') || 'alternate') === 'alternate');
    let url = (field(x, 'link') || (links[0] ? attr(links[0], 'href') : '')).trim().replace(/^http:/, 'https:');
    const title = clean(field(x, 'title'), 220);
    try { url = new URL(url).href; } catch { continue; }
    if (!url.startsWith('https://') || !title) continue;
    const a = { id: id(url.replace(/[?#].*/, '')), title, url, summary: clean(field(x, 'description', 'summary'), 320),
      at: when(field(x, 'pubDate', 'published', 'updated', 'date')) || iso(new Date()), topic: topic || null, pos: out.length, locked: null };
    if (opinion(url, title)) a.op = true;
    out.push(a);
  }
  return out;
}

const isFeed = t => /<(rss|feed|rdf:RDF)[\s>]/i.test(t.slice(0, 2000));
async function feed(url, topic) {
  let page = await read(url, 300);
  if (!isFeed(page.text)) {
    // En vanlig webbadress: leta upp sidans RSS-länk.
    const tag = (page.text.match(/<link\b[^>]*>/gi) || []).find(t => /application\/(rss|atom)\+xml/i.test(t) && attr(t, 'href'));
    if (!tag) throw new Fel(422, 'inget RSS-flöde på adressen');
    page = await read(new URL(attr(tag, 'href'), page.url).href, 300);
    if (!isFeed(page.text)) throw new Fel(422, 'inget RSS-flöde på adressen');
  }
  const items = parse(page.text, topic);
  return url.startsWith('https://tldr.tech/api/rss/') ? tldr(items) : items;
}

// Ett TLDR-nummer är en lista korta nyheter: gör en artikel av varje.
async function tldr(issues) {
  const out = await Promise.all(issues.slice(0, 2).map(async issue => {
    const list = []; let page = '';
    try { page = (await read(issue.url, 3600)).text; } catch {}
    for (const m of page.matchAll(/<article\b[^>]*>\s*<a\b[^>]*href="([^"]+)"[^>]*>\s*<h3[^>]*>([\s\S]*?)<\/h3>\s*<\/a>\s*<div[^>]*>([\s\S]*?)<\/div>/g)) {
      const url = unescape(unescape(m[1])).replace(/[?&]utm_source=tldr\w*$/, ''), title = clean(m[2], 220);
      if (/sponsor/i.test(title) || !url.startsWith('https://')) continue;
      list.push({ ...issue, id: id(url), title: title.replace(/\s*\(\d+ minute read\)$/, ''), url, summary: clean(m[3], 700), pos: list.length });
    }
    return list.length ? list : [issue];
  }));
  return out.flat();
}

// Tidningar märker låsta artiklar för sökmotorer med isAccessibleForFree.
const FREE = /"isAccessibleForFree"\s*:\s*"?(true|false)/i;
async function locked(url) {
  const { hit } = await read(url, 3600, FREE, 2e6);
  return hit ? hit[1].toLowerCase() === 'false' : null;
}

async function youtube(key) {
  if (!/^(UC[\w-]{22}|(@|c\/|user\/)[\w.%-]{1,100})$/.test(key)) throw new Fel(400, 'okänd adress');
  let cid = key;
  if (!/^UC[\w-]{22}$/.test(key)) {
    const { hit: m } = await read('https://www.youtube.com/' + key, 86400, /channel_id=(UC[\w-]{22})|"externalId":"(UC[\w-]{22})"/);
    if (!m) throw new Fel(404, 'ingen kanal');
    cid = m[1] || m[2];
  }
  const { text } = await read('https://www.youtube.com/feeds/videos.xml?channel_id=' + cid, 600);
  const name = clean(field(text.split('<entry>')[0], 'title'), 80), items = [];
  for (const [, x] of text.matchAll(/<entry>([\s\S]*?)<\/entry>/g)) {
    const vid = field(x, 'videoId'), title = clean(field(x, 'title'), 200), at = when(field(x, 'published'));
    if (!/^[\w-]{11}$/.test(vid) || !title || !at) continue;
    const short = /<link[^>]*\/shorts\//.test(x);
    items.push({ id: 'yt' + vid, title, url: 'https://www.youtube.com/' + (short ? 'shorts/' : 'watch?v=') + vid, summary: clean(field(x, 'description'), 160), at, channel: name, key, short, locked: null });
  }
  return { cid, name, items };
}

const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });

export default {
  async fetch(req, env) {
    const u = new URL(req.url), q = k => u.searchParams.get(k) || '';
    if (!u.pathname.startsWith('/api/')) return env.ASSETS ? env.ASSETS.fetch(req) : json({ fel: 'finns inte' }, 404);
    if (req.method !== 'GET') return json({ fel: 'bara GET' }, 405);
    // Servern är till för appen, inte för andra sajter.
    if ((req.headers.get('sec-fetch-site') || 'same-origin') !== 'same-origin') return json({ fel: 'bara för appen' }, 403);
    if (env.TAK && !(await env.TAK.limit({ key: req.headers.get('cf-connecting-ip') || '-' })).success) return json({ fel: 'för många hämtningar, vänta en minut' }, 429);
    try {
      if (u.pathname === '/api/flode') return json({ items: await feed(address(q('u')), /^[a-z0-9-]{1,40}$/.test(q('t')) ? q('t') : null) });
      if (u.pathname === '/api/last') return json({ locked: await locked(address(q('u'))) });
      if (u.pathname === '/api/youtube') return json(await youtube(q('k')));
      return json({ fel: 'finns inte' }, 404);
    } catch (e) { return json({ fel: e instanceof Fel ? e.message : 'sajten gick inte att nå' }, e.status || 502); }
  }
};

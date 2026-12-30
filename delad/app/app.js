// index.html pratar med window.claude (databas och uppdateringsknapp). I den delade appen svarar den här filen:
// kanaler, val och hämtade nyheter sparas på enheten, och servern (server.js) hämtar flödena.
(() => {
  const KATALOG = __KATALOG__, VAL = __VAL__;
  const DAGAR = 7, MAX = 60, MAX_OP = 20, MAX_LAS = 15, VIDEO = 150;
  // Kanalernas egna flöden för ledare och krönikor, efter värdnamnet i kanalens adress.
  const OPINION = {
    'www.dn.se': [['https://www.dn.se/rss/ledare/', 'politik']],
    'feeds.expressen.se': [['https://feeds.expressen.se/ledare/', 'politik'], ['https://feeds.expressen.se/kronikorer/', null]],
    'www.nytimes.com': [['https://www.nytimes.com/athletic/rss/opinion/', 'sport']],
    'www.theguardian.com': [['https://www.theguardian.com/commentisfree/rss', null]]
  };
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } };
  const mine = { klar: false, channels: {}, yt: [], settings: VAL, saved: {}, locked: {}, ...read('delad-val', {}) };
  let feeds = read('delad-nyheter', {});
  const subs = new Set(), emit = () => subs.forEach(f => f());
  const err = code => Object.assign(new Error(code), { code });
  const store = () => { localStorage.setItem('delad-val', JSON.stringify(mine)); emit(); };
  const keep = () => { try { localStorage.setItem('delad-nyheter', JSON.stringify(feeds)); } catch (e) { console.error(e); } };
  const now = () => new Date().toISOString(), since = d => new Date(Date.now() - d * 864e5).toISOString();

  // Högst sex hämtningar åt gången.
  let busy = 0; const queue = [];
  const api = path => new Promise((ok, no) => {
    const go = async () => {
      busy++;
      try { const r = await fetch('/api/' + path); const v = await r.json(); if (r.ok) ok(v); else no(Object.assign(new Error(v.fel), { status: r.status })); }
      catch (e) { no(Object.assign(e, { offline: true })); }
      finally { busy--; queue.shift()?.(); }
    };
    busy < 6 ? go() : queue.push(go);
  });
  const q = encodeURIComponent;

  async function channel(id) {
    const c = mine.channels[id], old = feeds[id], items = new Map(), errors = [];
    const jobs = c.feeds.map(f => [f.url, f.topic, false]);
    for (const h of new Set(c.feeds.map(f => new URL(f.url).hostname))) if (c.opinion !== false) for (const [u, t] of OPINION[h] || []) jobs.push([u, t, true]);
    let fresh = 0;
    await Promise.all(jobs.map(async ([url, topic, op]) => {
      try {
        const got = (await api(`flode?u=${q(url)}&t=${q(topic || '')}`)).items;
        if (!op) fresh += got.length;
        for (const a of got) {
          const have = items.get(a.id) || a;
          have.topic ||= a.topic; if (op) have.op = true;
          items.set(a.id, have);
        }
      } catch (e) { errors.push({ kind: op ? 'opinion' : e.offline ? 'offline' : 'failed', url, why: e.message }); }
    }));
    if (errors.length && errors.every(e => e.kind === 'offline' || e.kind === 'opinion') && !items.size && old) return;
    for (const a of old?.items || []) {
      const b = items.get(a.id);
      if (b) { b.locked = a.locked; for (const k of ['checked', 'tries']) if (a[k]) b[k] = a[k]; if (a.at < b.at) b.at = a.at; } else items.set(a.id, a);
    }
    if (!mine.channels[id]) return;
    const edge = since(DAGAR), l = [...items.values()].filter(a => a.at > edge).sort((a, b) => a.at < b.at ? 1 : -1);
    const list = [...l.filter(a => !a.op).slice(0, MAX), ...l.filter(a => a.op).slice(0, MAX_OP)];
    if (c.paywall !== 'mixed') for (const a of list) a.locked = c.paywall === 'all';
    feeds[id] = { checkedAt: now(), okAt: fresh ? now() : old?.okAt || null, errors, items: list };
  }

  // Frågar servern om de nyaste artiklarna är låsta. Svaret sparas, så varje artikel kontrolleras en gång.
  async function locks(id) {
    const c = mine.channels[id];
    if (!c?.on || c.login || c.paywall !== 'mixed') return;
    await Promise.all((feeds[id]?.items || []).filter(a => a.locked === null && !a.checked).slice(0, MAX_LAS).map(async a => {
      try { a.locked = (await api('last?u=' + q(a.url))).locked; a.checked = true; } catch (e) { if (!e.offline && e.status !== 429 && (a.tries = (a.tries || 0) + 1) > 2) a.checked = true; }
    }));
  }

  async function tube() {
    if (!mine.yt.length) return;
    const old = feeds.youtube || {}, known = { ...old.known }, items = new Map(), errors = [];
    await Promise.all(mine.yt.map(async c => {
      try { const r = await api('youtube?k=' + q(known[c.id]?.cid || c.id)); known[c.id] = { cid: r.cid, name: r.name }; for (const v of r.items) items.set(v.id, { ...v, key: c.id }); }
      catch (e) { if (!e.offline) errors.push({ kind: 'failed', key: c.id, why: e.message }); }
    }));
    const edge = since(30);
    for (const v of old.items || []) if (!items.has(v.id)) items.set(v.id, v);
    feeds.youtube = { checkedAt: now(), okAt: items.size ? now() : old.okAt || null, errors, known, items: [...items.values()].filter(v => v.at > edge).sort((a, b) => a.at < b.at ? 1 : -1).slice(0, VIDEO) };
  }

  let last = 0, running = null;
  async function load(ids) {
    const all = !ids; ids ||= Object.keys(mine.channels).filter(id => mine.channels[id].on);
    if (all) last = Date.now();
    const first = !Object.keys(feeds).length;
    await Promise.all([...ids.map(async id => { await channel(id); if (first) emit(); }), all && tube()]);
    keep(); emit();
    await Promise.all(ids.map(locks));
    keep(); emit();
    if (all && ids.length && ids.every(id => feeds[id]?.errors.some(e => e.kind === 'offline') || !feeds[id])) { last = 0; throw err('offline'); }
  }
  window.reloadNews = () => {
    if (!navigator.onLine) return Promise.reject(err('offline'));
    return running ||= load().finally(() => running = null);
  };
  const auto = () => { if (mine.klar && Date.now() - last > 6e5) window.reloadNews().catch(console.error); };

  const names = () => new Set(Object.values(mine.channels).flatMap(c => c.feeds.map(f => f.url)));
  window.SUGG_ALL = () => { const have = names(); return KATALOG.filter(c => !have.has(c.feeds[0].url)).map(c => [c.name, c.feeds[0].url, c.feeds[0].topic || '']); };
  const fromList = (c, i) => { const { id, ...v } = c; return { ...v, order: Date.now() + i }; };

  function write(op, path, v) {
    const [c, id] = path.split('/');
    if (c === 'settings') mine.settings = v;
    else if (c === 'saved' || c === 'locked') { if (op === 'delete') delete mine[c][id]; else mine[c][id] = v; }
    else if (path === 'channels/youtube') { mine.yt = v.list; store(); tube().then(() => { keep(); emit(); }).catch(console.error); return; }
    else if (op === 'delete') { delete mine.channels[id]; delete feeds[id]; keep(); }
    else if (op === 'update') { Object.assign(mine.channels[id], v); if (v.on || v.login === false) load([id]).catch(console.error); }
    else {
      // Finns kanalen i utbudet används dess alla flöden och regler.
      const k = KATALOG.find(x => x.feeds[0].url === v.feeds[0].url);
      mine.channels[id] = k ? { ...fromList(k, 0), login: v.login } : v;
      load([id]).catch(console.error);
    }
    store();
  }

  // Första starten: välj ämnen och kanaler.
  function welcome(skip) {
    const box = document.createElement('div'), esc = s => String(s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
    const home = !skip && ios && !navigator.standalone;
    const row = (k, id, name) => `<label class="ck"><input type="checkbox" data-${k}="${esc(id)}">${esc(name)}</label>`;
    box.id = 'hej'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', 'Kom igång');
    box.innerHTML = '<div>' + (home
      ? '<h1>Lägg appen på hemskärmen</h1><p>Öppna sidan i Safari. Tryck på Dela och sedan på Lägg till på hemskärmen. Öppna appen därifrån och välj dina kanaler.</p><p class="dim">Dina val sparas där du gör dem, så gör det här först.</p><button class="big">Fortsätt här ändå</button>'
      : `<h1>Välj dina nyheter</h1><p>Dina val sparas bara på den här enheten. Du kan ändra allt senare under Mina val.</p><h2>Ämnen</h2>${VAL.topics.map(t => row('t', t.id, t.name)).join('')}<h2>Kanaler</h2>${KATALOG.map(c => row('c', c.id, c.name)).join('')}<p class="dim">Saknar du en kanal? Lägg till den med dess webbadress under Mina val sedan. Låsta artiklar döljs tills du säger att du har inloggning.</p><p role="alert" id="hej-fel"></p><button class="big">Visa mina nyheter</button>`) + '</div>';
    box.querySelector('button').addEventListener('click', () => {
      if (home) { box.remove(); return welcome(true); }
      const on = k => [...box.querySelectorAll(`[data-${k}]:checked`)].map(e => e.dataset[k]), t = on('t'), c = on('c');
      if (!t.length) { box.querySelector('#hej-fel').textContent = 'Välj minst ett ämne.'; return; }
      mine.settings = { ...VAL, topics: VAL.topics.map(x => ({ ...x, on: t.includes(x.id) })) };
      KATALOG.filter(x => c.includes(x.id)).forEach((x, i) => mine.channels[x.id] = fromList(x, i));
      mine.klar = true; store();
      document.documentElement.style.overflow = ''; box.remove(); scrollTo(0, 0); auto();
    });
    document.documentElement.style.overflow = 'hidden';
    document.body.append(box); box.querySelector('input,button').focus({ preventScroll: true });
  }

  const tables = () => ({ channels: { ...mine.channels, youtube: { type: 'youtube', on: true, list: mine.yt } }, feeds, settings: { main: mine.settings }, saved: mine.saved, locked: mine.locked });
  const watch = (snap, cb) => { const f = () => cb(snap(tables())); subs.add(f); queueMicrotask(f); return () => subs.delete(f); };
  const metadata = { fromCache: false };
  const db = {
    collection: n => ({ onSnapshot: cb => watch(t => ({ metadata, docs: Object.entries(t[n]).map(([id, v]) => ({ id, data: () => v })) }), cb) }),
    doc: p => {
      const [c, id] = p.split('/');
      return {
        set: async v => write('set', p, v), update: async v => write('update', p, v), delete: async () => write('delete', p),
        onSnapshot: cb => watch(t => ({ exists: !!t[c][id], data: () => t[c][id], metadata }), cb)
      };
    }
  };
  window.claude = { use: async n => { if (n === 'db') return db; throw err('unavailable'); } };

  addEventListener('DOMContentLoaded', () => mine.klar ? auto() : welcome());
  addEventListener('online', auto);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) auto(); });
  navigator.serviceWorker?.register('sw.js').catch(console.error);
})();

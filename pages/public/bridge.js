// index.html pratar med window.claude (databas och uppdateringsknapp). Här svarar den här filen i stället:
// kanaler och nyheter kommer från data.json, egna val sparas på enheten.
(() => {
  const NEWS = 'nyheter-data', MINE = 'nyheter-val';
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; } };
  let news = read(NEWS, null), live = false;
  // edits: ändringar av publicerade kanaler, added: egna som inte publicerats än, gone: borttagna.
  const mine = { edits: {}, added: {}, gone: {}, ytGone: {}, ytAdded: [], settings: null, saved: {}, locked: {}, ...read(MINE, {}) };
  const subs = new Set(), emit = () => subs.forEach(f => f());
  const err = code => Object.assign(new Error(code), { code });
  const store = () => { localStorage.setItem(MINE, JSON.stringify(mine)); emit(); };

  const ytBase = () => news?.channels.youtube?.list || [];
  function tables() {
    const channels = {};
    for (const [id, c] of Object.entries({ ...mine.added, ...news.channels })) if (!mine.gone[id] && id !== 'youtube') channels[id] = { ...c, ...mine.edits[id] };
    const have = new Set(ytBase().map(c => c.id));
    channels.youtube = { type: 'youtube', on: true, list: [...ytBase(), ...mine.ytAdded.filter(c => !have.has(c.id))].filter(c => !mine.ytGone[c.id]) };
    return { channels, feeds: news.feeds, settings: { main: mine.settings || news.settings }, saved: mine.saved, locked: mine.locked };
  }

  async function load() {
    const r = await fetch('data.json', { cache: 'no-store' });
    if (!r.ok) throw err('http_' + r.status);
    news = await r.json(); live = true;
    for (const id of Object.keys(mine.added)) if (news.channels[id]) delete mine.added[id];
    const have = new Set(ytBase().map(c => c.id));
    mine.ytAdded = mine.ytAdded.filter(c => !have.has(c.id));
    try { localStorage.setItem(NEWS, JSON.stringify(news)); } catch {}
    try { store(); } catch { emit(); }
  }

  // En ny kanal måste in i den publika listan för att hämtas. Det görs med ett förifyllt ärende på GitHub.
  function send(title, payload) {
    const href = `https://github.com/${news.repo}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(JSON.stringify(payload))}`;
    document.getElementById('gh-send')?.remove();
    const box = document.createElement('div');
    box.id = 'gh-send'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Ett steg kvar');
    box.style.cssText = 'position:fixed;left:16px;right:16px;bottom:calc(78px + env(safe-area-inset-bottom));max-width:500px;margin:auto;background:var(--soft);border:1px solid var(--act);border-radius:16px;padding:16px;z-index:3';
    box.innerHTML = '<h3>Ett steg kvar</h3><p style="margin-top:6px">Tryck på knappen och sedan på Create på GitHub. Nyheterna kommer efter några minuter. Listan på GitHub är synlig för alla.</p><a class="big" style="display:flex;align-items:center;justify-content:center" target="_blank" rel="noopener">Skicka till GitHub</a><button style="width:100%">Stäng</button>';
    box.querySelector('a').href = href;
    // Hindrar appens Firefox-omväg, eftersom GitHub kräver inloggning.
    box.addEventListener('click', e => { e.stopPropagation(); if (e.target.closest('a,button')) setTimeout(() => box.remove()); });
    document.body.append(box);
  }

  async function write(op, path, v) {
    const [c, id] = path.split('/');
    if (c === 'settings') mine.settings = v;
    else if (c === 'saved' || c === 'locked') { if (op === 'delete') delete mine[c][id]; else mine[c][id] = v; }
    else if (path === 'channels/youtube') {
      const now = new Set(tables().channels.youtube.list.map(x => x.id)), next = new Set(v.list.map(x => x.id)), base = new Set(ytBase().map(x => x.id));
      for (const x of now) if (!next.has(x)) { if (base.has(x)) mine.ytGone[x] = 1; mine.ytAdded = mine.ytAdded.filter(y => y.id !== x); }
      const add = v.list.filter(x => !now.has(x.id));
      for (const x of add) { delete mine.ytGone[x.id]; if (!base.has(x.id)) mine.ytAdded.push(x); }
      if (add.some(x => !base.has(x.id))) {
        // Adressen får inte bli för lång. Resten skickas när nästa kanal läggs till.
        const list = []; let n = 0;
        for (const x of mine.ytAdded) { n += encodeURIComponent(JSON.stringify(x.id)).length + 3; if (n > 6000) break; list.push(x.id); }
        send('Lägg till YouTube-kanaler', { youtube: list });
      }
    }
    else if (op === 'delete') { if (mine.added[id]) delete mine.added[id]; else mine.gone[id] = 1; delete mine.edits[id]; }
    else if (op === 'update') { if (mine.added[id]) Object.assign(mine.added[id], v); else mine.edits[id] = { ...mine.edits[id], ...v }; }
    else {
      const url = v.feeds[0].url, old = Object.keys(news.channels).find(k => mine.gone[k] && news.channels[k].feeds?.some(f => f.url === url));
      if (old) { delete mine.gone[old]; mine.edits[old] = { on: true, login: v.login }; }
      else { mine.added[id] = v; send('Lägg till kanal: ' + v.name, { channel: { id, name: v.name, url, topic: v.feeds[0].topic } }); }
    }
    store();
  }

  const metadata = () => ({ fromCache: !live });
  const watch = (snap, cb) => { const f = () => { if (news) cb(snap(tables())); }; subs.add(f); queueMicrotask(f); return () => subs.delete(f); };
  const db = {
    collection: n => ({ onSnapshot: cb => watch(t => ({ metadata: metadata(), docs: Object.entries(t[n]).map(([id, v]) => ({ id, data: () => v })) }), cb) }),
    doc: p => {
      const [c, id] = p.split('/');
      return {
        set: v => write('set', p, v), update: v => write('update', p, v), delete: () => write('delete', p),
        onSnapshot: cb => watch(t => ({ exists: !!t[c][id], data: () => t[c][id], metadata: metadata() }), cb)
      };
    }
  };
  window.claude = { use: async n => { if (n === 'db') return db; throw err('unavailable'); } };
  window.reloadNews = load;

  const go = () => load().catch(console.error);
  addEventListener('DOMContentLoaded', go);
  addEventListener('online', go);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) go(); });
  navigator.serviceWorker?.register('sw.js').catch(console.error);
})();

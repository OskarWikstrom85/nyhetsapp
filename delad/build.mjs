// Gör den delade appen i dist/ av index.html i roten. Körs av wrangler före varje publicering.
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
const at = p => new URL(p, import.meta.url), text = p => readFileSync(at(p), 'utf8');
let html = text('../index.html');
const swap = (a, b) => { const n = html.replace(a, () => b); if (n === html) throw new Error('index.html har ändrats, hittar inte: ' + a); html = n; };

swap(/<meta name="claude:search"[^>]*>\n?/, '');
swap('content="width=device-width,initial-scale=1"', 'content="width=device-width,initial-scale=1,viewport-fit=cover"');
swap('</head>', `<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="icon-180.png"><link rel="icon" href="icon-192.png">
<meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes">
<meta name="theme-color" content="#eeebe3" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#17130e" media="(prefers-color-scheme: dark)">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<style>header{padding-top:calc(16px + env(safe-area-inset-top))}nav{top:env(safe-area-inset-top)}body::before{content:"";position:fixed;inset:0 0 auto;height:env(safe-area-inset-top);background:var(--bg);z-index:3}body{padding-bottom:calc(40px + env(safe-area-inset-bottom))}#msg,#alt{bottom:calc(24px + env(safe-area-inset-bottom))}
#hej{position:fixed;inset:0;overflow:auto;background:var(--bg);z-index:4;padding:calc(24px + env(safe-area-inset-top)) var(--gut) calc(40px + env(safe-area-inset-bottom))}#hej>div{max-width:34rem;margin:auto}#hej h1{white-space:normal}#hej h2{margin-top:var(--s5)}#hej p{margin-top:var(--s3)}</style>
<script src="app.js"></script></head>`);
// Uppdatera hämtar på riktigt, via servern.
swap(/const TASK='[^']*';\n/, '');
swap(/async function start\(\)\{[\s\S]*?\n  throw why\|\|\{code:'unavailable'\}\}/, "async function start(){await reloadNews();if(run)stop('Klart. Inget nytt just nu.')}");
swap('Hämtningen gick inte att starta. Nyheterna uppdateras ändå varannan timme.', 'Det gick inte att hämta. Kontrollera nätet och försök igen.');
swap("' är tillagd. Nyheterna kommer vid nästa uppdatering.'", "' är tillagd. Hämtar nyheter…'");
swap("' Tryck på Uppdatera för att hämta videorna.'", "''");
swap('Hämtas vid nästa uppdatering', 'Hämtar…');
// Förslagen är hela utbudet, och Firefox är avstängt från början.
swap("$('sugg').innerHTML=SUGG.filter(", "$('sugg').innerHTML=SUGG_ALL().filter(");
swap('const s=SUGG.find(', 'const s=SUGG_ALL().find(');
swap("if(localStorage.getItem('ff')==='0')ff=false", "if(localStorage.getItem('ff')!=='1')ff=false");

const app = text('app/app.js').replace('__KATALOG__', () => JSON.stringify(JSON.parse(text('katalog.json')))).replace('__VAL__', () => JSON.stringify(JSON.parse(text('settings.json'))));
const version = createHash('sha256').update(html).update(app).digest('hex').slice(0, 12);
rmSync(at('dist'), { recursive: true, force: true }); mkdirSync(at('dist'));
for (const f of ['icon-180.png', 'icon-192.png', 'icon-512.png', 'manifest.webmanifest']) cpSync(at('../pages/public/' + f), at('dist/' + f));
writeFileSync(at('dist/index.html'), html); writeFileSync(at('dist/app.js'), app);
writeFileSync(at('dist/sw.js'), text('../pages/public/sw.js').replace('__VERSION__', version).replace("'bridge.js'", "'app.js'").replace("u.pathname.endsWith('/data.json')", "u.pathname.startsWith('/api/')"));

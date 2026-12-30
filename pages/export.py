#!/usr/bin/env python3
"""python3 pages/export.py <mapp>: gör hemskärmsappen av index.html. Kör sedan <mapp>/build.py."""
import os, re, shutil, sys
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE); OUT = sys.argv[1]
html = open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()
def swap(pat, new):
    global html
    html, n = re.subn(pat, lambda m: new, html, count=1, flags=re.S)
    if not n: sys.exit("index.html har ändrats, hittar inte: " + pat)
swap(r'<meta name="claude:search"[^>]*>\n?', "")
swap(re.escape('content="width=device-width,initial-scale=1"'), 'content="width=device-width,initial-scale=1,viewport-fit=cover"')
swap("</head>", """<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="icon-180.png"><link rel="icon" href="icon-192.png">
<meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes">
<meta name="theme-color" content="#eeebe3" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#17130e" media="(prefers-color-scheme: dark)">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<style>header{padding-top:calc(16px + env(safe-area-inset-top))}nav{top:env(safe-area-inset-top)}body::before{content:"";position:fixed;inset:0 0 auto;height:env(safe-area-inset-top);background:var(--bg);z-index:3}body{padding-bottom:calc(40px + env(safe-area-inset-bottom))}#msg,#alt{bottom:calc(24px + env(safe-area-inset-bottom))}</style>
<script src="bridge.js"></script></head>""")
# Uppdatera läser in den senaste hämtningen. Själva hämtningen sköts av GitHub Actions.
swap(r"const TASK='[^']*';\n", "")
swap(r"async function start\(\)\{.*?\n  throw why\|\|\{code:'unavailable'\}\}", "async function start(){await reloadNews();if(run)stop('Du har redan det senaste. Nyheter hämtas ungefär varje halvtimme.')}")
swap(re.escape("Hämtningen gick inte att starta. Nyheterna uppdateras ändå varannan timme."), "Det gick inte att hämta. Kontrollera nätet och försök igen.")
swap(re.escape("Tryck på Uppdatera för att hämta dem nu."), "Det sker ungefär varje halvtimme.")
swap(re.escape("' Tryck på Uppdatera för att hämta videorna.'"), "''")
swap(re.escape("Appen har ingen kontakt med databasen just nu."), "Vänta tills nyheterna har laddats.")

os.makedirs(OUT, exist_ok=True)
with open(os.path.join(OUT, "index.html"), "w", encoding="utf-8") as f: f.write(html)
for f in ("fetch.py", "youtube.py", "settings.json"): shutil.copy(os.path.join(ROOT, f), OUT)
for f in ("build.py", "channels.json", "youtube.json"): shutil.copy(os.path.join(HERE, f), OUT)
shutil.copytree(os.path.join(HERE, "public"), os.path.join(OUT, "public"), dirs_exist_ok=True)

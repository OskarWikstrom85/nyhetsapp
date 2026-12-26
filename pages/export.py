#!/usr/bin/env python3
"""python3 pages/export.py <mapp>: skriver innehållet till det publika repot.
Bara det som får vara publikt följer med. Finns kanallistorna redan i mappen behålls de."""
import json, os, re, shutil, sys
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
<meta name="theme-color" content="#ffb8c6" media="(prefers-color-scheme: light)"><meta name="theme-color" content="#5a1f33" media="(prefers-color-scheme: dark)">
<meta name="robots" content="noindex"><meta name="referrer" content="no-referrer">
<style>header{padding-top:calc(20px + env(safe-area-inset-top))}body{padding-bottom:calc(88px + env(safe-area-inset-bottom))}#msg,#alt{bottom:calc(78px + env(safe-area-inset-bottom))}</style>
<script src="bridge.js"></script></head>""")
# Uppdatera läser in den senaste hämtningen. Själva hämtningen sköts av GitHub Actions.
swap(r"const TASK='[^']*';\n", "")
swap(r"async function start\(\)\{.*?\n  throw why\|\|\{code:'unavailable'\}\}", "async function start(){await reloadNews();if(run)stop('Du har redan det senaste. Nyheter hämtas ungefär varje halvtimme.')}")
swap(re.escape("Hämtningen gick inte att starta. Nyheterna uppdateras ändå varannan timme."), "Det gick inte att hämta. Kontrollera nätet och försök igen.")
swap(re.escape("Tryck på Uppdatera för att hämta dem nu."), "Det sker ungefär varje halvtimme.")
swap(re.escape("' Tryck på Uppdatera för att hämta videorna.'"), "''")
swap(re.escape("Appen har ingen kontakt med databasen just nu."), "Vänta tills nyheterna har laddats.")

os.makedirs(os.path.join(OUT, ".github/workflows"), exist_ok=True)
open(os.path.join(OUT, "index.html"), "w", encoding="utf-8").write(html)
for f in ("fetch.py", "youtube.py", "settings.json"): shutil.copy(os.path.join(ROOT, f), OUT)
for f in ("build.py", "add.py"): shutil.copy(os.path.join(HERE, f), OUT)
shutil.copy(os.path.join(HERE, "PUBLIC_README.md"), os.path.join(OUT, "README.md"))
shutil.copy(os.path.join(HERE, "workflow.yml"), os.path.join(OUT, ".github/workflows/nyheter.yml"))
shutil.copytree(os.path.join(HERE, "public"), os.path.join(OUT, "public"), dirs_exist_ok=True)
open(os.path.join(OUT, ".gitignore"), "w").write("dist/\nwork/\n__pycache__/\n")
for name, rows in (("channels.json", [json.loads(l.rstrip(",")) for f in (os.path.join(ROOT, "channels.json"), os.path.join(HERE, "seed.json")) for l in open(f, encoding="utf-8").read().split("\n") if l.startswith("{")]), ("youtube.json", [])):
    p = os.path.join(OUT, name)
    if not os.path.exists(p):
        for r in rows: r["login"] = False
        open(p, "w", encoding="utf-8").write("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False) for r in rows) + "\n]\n")

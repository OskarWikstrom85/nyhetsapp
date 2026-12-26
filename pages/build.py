#!/usr/bin/env python3
"""Hämtar nyheterna och bygger sajten i dist/. Körs av GitHub Actions i det publika repot."""
import hashlib, json, os, shutil, subprocess, sys, urllib.error, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import youtube
at = lambda *p: os.path.join(HERE, *p)
load = lambda p: json.load(open(p, encoding="utf-8"))
def dump(v, p):
    with open(p, "w", encoding="utf-8") as f: json.dump(v, f, ensure_ascii=False, separators=(",", ":"))

repo = os.environ.get("GITHUB_REPOSITORY", "")
chans, yt = load(at("channels.json")), load(at("youtube.json"))
# Förra hämtningen ligger på den publicerade sajten: låsmärkning och äldre artiklar följer med därifrån.
old = {}
if repo:
    owner, name = repo.split("/")
    try:
        with urllib.request.urlopen(f"https://{owner.lower()}.github.io/{name}/data.json", timeout=20) as r: old = json.load(r)["feeds"]
    except (urllib.error.URLError, ValueError, KeyError, OSError) as e: print("ingen tidigare data:", e)

shutil.rmtree(at("dist"), ignore_errors=True); shutil.rmtree(at("work"), ignore_errors=True)
os.makedirs(at("work"))
dump(chans, at("work", "channels.json")); dump(old, at("work", "old.json"))
subprocess.run([sys.executable, at("fetch.py"), at("work", "channels.json"), at("work", "old.json"), at("work", "out")], check=True)
feeds = {c["id"]: load(at("work", "out", c["id"] + ".json")) for c in chans}
for f in feeds.values(): f.pop("mailSeen", None)
if yt: feeds["youtube"] = youtube.run({"list": yt}, old.get("youtube"))

shutil.copytree(at("public"), at("dist"))
shutil.copy(at("index.html"), at("dist", "index.html"))
dump({"repo": repo, "channels": {**{c["id"]: c for c in chans}, "youtube": {"type": "youtube", "on": True, "list": yt}},
      "settings": load(at("settings.json")), "feeds": feeds}, at("dist", "data.json"))
version = hashlib.sha256(b"".join(open(at("dist", f), "rb").read() for f in ("index.html", "bridge.js"))).hexdigest()[:12]
sw = open(at("dist", "sw.js"), encoding="utf-8").read()
open(at("dist", "sw.js"), "w", encoding="utf-8").write(sw.replace("__VERSION__", version))

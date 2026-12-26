#!/usr/bin/env python3
"""Lägger till kanaler från ett ärende (texten i miljövariabeln BODY). Skriver svaret till ärendet på stdout."""
import json, os, re, sys, urllib.parse
HERE = os.path.dirname(os.path.abspath(__file__))
def load(n): return json.load(open(os.path.join(HERE, n), encoding="utf-8"))
def dump(n, rows):
    with open(os.path.join(HERE, n), "w", encoding="utf-8") as f: f.write("[\n" + ",\n".join(json.dumps(r, ensure_ascii=False) for r in rows) + "\n]\n")
def fail(t): print(t); sys.exit(1)

try: body = json.loads(os.environ.get("BODY", ""))
except ValueError: fail("Ärendet gick inte att läsa. Lägg till kanalen från appen.")
if not isinstance(body, dict): fail("Ärendet gick inte att läsa. Lägg till kanalen från appen.")
if isinstance(body.get("youtube"), list):
    have = load("youtube.json"); ids = {c["id"] for c in have}
    new = [i for i in dict.fromkeys(body["youtube"]) if isinstance(i, str) and i not in ids and re.fullmatch(r"UC[\w-]{22}|(@|c/|user/)[\w.%-]{1,100}", i)]
    dump("youtube.json", (have + [{"id": i} for i in new])[:500])
    print(f"{len(new)} YouTube-kanaler tillagda.")
elif isinstance(body.get("channel"), dict):
    c, have = body["channel"], load("channels.json")
    cid, name, url, topic = (str(c.get(k) or "") for k in ("id", "name", "url", "topic"))
    host = urllib.parse.urlsplit(url).hostname or ""
    if not re.fullmatch(r"[a-z0-9-]{1,40}", cid) or not name.strip() or not url.startswith("https://") or "." not in host or len(url) > 500: fail("Kanalen har ogiltigt namn eller adress.")
    if len(have) >= 60: fail("Listan är full (60 kanaler).")
    if any(x["id"] == cid or any(f["url"] == url for f in x["feeds"]) for x in have): print("Kanalen fanns redan."); sys.exit()
    have.append({"id": cid, "name": name.strip()[:40], "order": max((x["order"] for x in have), default=0) + 1, "on": True, "login": False, "paywall": "mixed",
                 "feeds": [{"url": url, "topic": topic if re.fullmatch(r"[a-z0-9-]{1,40}", topic) else None}]})
    dump("channels.json", have)
    print("Kanalen är tillagd.")
else: fail("Ärendet gick inte att läsa. Lägg till kanalen från appen.")

#!/usr/bin/env python3
"""Hämtar kanalernas flöden. Användning:
  python3 -I fetch.py channels.json old.json outdir
channels.json: [{"id","name","feeds":[{"url","topic"}],"paywall":"mixed|all|none"}]
old.json: {"<kanal-id>": <tidigare feeds-dokument>}   (får vara {})
Skriver outdir/<kanal-id>.json, ett feeds-dokument per kanal."""
import sys, json, re, html, hashlib, os, urllib.request, urllib.error, urllib.parse
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone, timedelta
from email.utils import parsedate_to_datetime

UA = {"User-Agent": "Mozilla/5.0 (compatible; PersonalRSSReader/1.0)"}
MAX_ITEMS, MAX_CHECKS, DAYS = 60, 40, 7
now = datetime.now(timezone.utc)

# Kanalernas egna flöden för ledare och krönikor, efter värdnamnet i kanalens adress.
OPINION = {
    "www.dn.se": [("https://www.dn.se/rss/ledare/", "politik")],
    "feeds.expressen.se": [("https://feeds.expressen.se/ledare/", "politik"), ("https://feeds.expressen.se/kronikorer/", None)],
    "www.nytimes.com": [("https://www.nytimes.com/athletic/rss/opinion/", "sport")],
    "www.theguardian.com": [("https://www.theguardian.com/commentisfree/rss", None)],
}
OP_PATH = re.compile(r"/(ledare|ledarkronika|kronikor|kronikorer|kronika|kolumner|opinion|commentisfree|columns?|columnists)/", re.I)
OP_TITLE = re.compile(r"^(ledare|krönika|kolumn|opinion)\s*[:.|]", re.I)
# DN skriver skribentens namn före krönikor. Citat efter kolon är intervjuer.
OP_DN = re.compile(r"^[A-ZÅÄÖÉ][\wé-]+( [A-ZÅÄÖÉ][\wé-]+){1,2}: (?![”\"])")
MAX_OPINION = 20

def is_opinion(it):
    u = urllib.parse.urlsplit(it["url"])
    return bool(OP_PATH.search(u.path) or OP_TITLE.match(it["title"]) or (u.hostname == "www.dn.se" and OP_DN.match(it["title"])))

class Blocked(Exception): pass

def get(url, limit=3_000_000):
    if not url.startswith("https://"):
        raise ValueError("bara https")
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=10) as r:
            return r.read(limit), r.geturl()
    except urllib.error.HTTPError:
        raise
    except (urllib.error.URLError, OSError) as e:
        if "Tunnel connection failed: 403" in str(e):
            raise Blocked(urllib.parse.urlsplit(url).hostname)
        raise

def clean(s, n):
    s = re.sub(r"(?s)<(script|style).*?</\1>", " ", s or "")
    s = html.unescape(re.sub(r"<[^>]+>", " ", html.unescape(s)))
    s = re.sub(r"\s+", " ", s).strip()
    return s if len(s) <= n else s[:n].rsplit(" ", 1)[0] + "…"

def when(s):
    if not s: return None
    try: d = parsedate_to_datetime(s.strip())
    except Exception:
        try: d = datetime.fromisoformat(s.strip().replace("Z", "+00:00"))
        except Exception: return None
    if d.tzinfo is None: d = d.replace(tzinfo=timezone.utc)
    return min(d.astimezone(timezone.utc), now)

def local(t): return t.tag.rsplit("}", 1)[-1] if isinstance(t.tag, str) else ""

def parse(raw, topic):
    if b"<!ENTITY" in raw: raise ValueError("otillåten XML")
    out = []
    for pos, el in enumerate(e for e in ET.fromstring(raw.lstrip()).iter() if local(e) in ("item", "entry")):
        f = {}
        for c in el:
            k = local(c)
            if k == "link" and c.get("href"):
                if c.get("rel", "alternate") == "alternate": f["link"] = c.get("href")
            elif k not in f: f[k] = "".join(c.itertext())
        url = (f.get("link") or "").strip()
        if not url.startswith("https://"):
            if url.startswith("http://"): url = "https://" + url[7:]
            else: continue
        title = clean(f.get("title"), 220)
        if not title: continue
        d = when(f.get("pubDate") or f.get("published") or f.get("updated") or f.get("date"))
        key = re.sub(r"[?#].*", "", url)
        out.append({"id": hashlib.sha1(key.encode()).hexdigest()[:16], "title": title, "url": url,
                    "summary": clean(f.get("description") or f.get("summary"), 320),
                    "at": (d or now).isoformat(timespec="seconds").replace("+00:00", "Z"),
                    "topic": topic, "pos": pos, "locked": None})
    return out

def feed(url, topic):
    raw, final = get(url)
    try: return parse(raw, topic)
    except ET.ParseError:
        # En vanlig webbadress: leta upp sidans RSS-länk.
        page = raw.decode("utf-8", "replace")
        for tag in re.findall(r"<link\b[^>]*>", page, re.I):
            if re.search(r"application/(rss|atom)\+xml", tag, re.I):
                m = re.search(r"href=[\"']([^\"']+)", tag, re.I)
                if m: return parse(get(urllib.parse.urljoin(final, html.unescape(m[1])))[0], topic)
        raise ValueError("inget RSS-flöde på adressen")

def tldr_stories(issues):
    """Ett TLDR-nummer är en lista korta nyheter: gör en artikel av varje."""
    out = []
    for iss in issues[:4]:
        try: page = get(iss["url"])[0].decode("utf-8", "replace")
        except Exception: page = ""
        n = 0
        for m in re.finditer(r'(?s)<article\b[^>]*>\s*<a\b[^>]*href="([^"]+)"[^>]*>\s*<h3[^>]*>(.*?)</h3>\s*</a>\s*<div[^>]*>(.*?)</div>', page):
            url, title = html.unescape(html.unescape(m[1])), clean(m[2], 220)
            if "sponsor" in title.lower() or not url.startswith("https://"): continue
            url = re.sub(r"[?&]utm_source=tldr\w*$", "", url)
            t = re.sub(r"\s*\((\d+) minute read\)$", "", title)
            out.append({**iss, "id": hashlib.sha1(url.encode()).hexdigest()[:16], "title": t, "url": url,
                        "summary": clean(m[3], 700), "pos": n})
            n += 1
        if not n: out.append(iss)
    return out

def locked(item):
    """Tidningar märker låsta artiklar för sökmotorer med isAccessibleForFree."""
    try: page = get(item["url"])[0].decode("utf-8", "replace")
    except Exception: return None
    item["checked"] = True
    m = re.search(r'"isAccessibleForFree"\s*:\s*"?(true|false)', page, re.I)
    return None if not m else m[1].lower() == "false"

def channel(ch, old):
    items, errs = {}, []
    for f in ch["feeds"]:
        try:
            got = feed(f["url"], f.get("topic") or None)
            if f["url"].startswith("https://tldr.tech/api/rss/"): got = tldr_stories(got)
            for it in got:
                have = items.get(it["id"])
                if have: have["topic"] = have["topic"] or it["topic"]
                else: items[it["id"]] = it
        except Blocked as e: errs.append({"kind": "blocked", "host": str(e)})
        except Exception as e: errs.append({"kind": "failed", "url": f["url"], "why": str(e)[:120]})
    for it in items.values():
        if is_opinion(it): it["op"] = True
    for u, topic in {x for f in ch["feeds"] for x in OPINION.get(urllib.parse.urlsplit(f["url"]).hostname, [])}:
        try:
            for it in feed(u, topic):
                have = items.setdefault(it["id"], it)
                have["op"], have["topic"] = True, have["topic"] or topic
        except Exception as e: errs.append({"kind": "opinion", "url": u, "why": type(e).__name__})
    # Artiklar ur nyhetsbrev (se README): läggs in som om de kom från flödet.
    mail = ch.get("mail") or {}
    for pos, m in enumerate(mail.get("items", [])):
        url, title = str(m.get("url", "")), clean(m.get("title"), 220)
        if not url.startswith("https://") or not title: continue
        i = hashlib.sha1(re.sub(r"[?#].*", "", url).encode() if "dn.se/" in url else title.lower().encode()).hexdigest()[:16]
        items.setdefault(i, {"id": i, "title": title, "url": url, "summary": clean(m.get("summary"), 320),
                             "at": (when(m.get("at")) or now).isoformat(timespec="seconds").replace("+00:00", "Z"),
                             "topic": m.get("topic") or None, "pos": pos, "locked": None})
    prev = {i["id"]: i for i in (old or {}).get("items", [])}
    for i, it in items.items():
        if i in prev:
            it["locked"] = prev[i].get("locked")
            if prev[i].get("checked"): it["checked"] = True
            it["at"] = min(it["at"], prev[i]["at"])
    fresh = len(items)
    for i, it in prev.items(): items.setdefault(i, it)
    edge = (now - timedelta(days=DAYS)).isoformat().replace("+00:00", "Z")
    lst = sorted((x for x in items.values() if x["at"] > edge), key=lambda x: x["at"], reverse=True)
    lst = [x for x in lst if not x.get("op")][:MAX_ITEMS] + [x for x in lst if x.get("op")][:MAX_OPINION]
    rule = ch.get("paywall", "mixed")
    if rule in ("all", "none"):
        for it in lst: it["locked"] = rule == "all"
    else:
        todo = [x for x in lst if x["locked"] is None and not x.get("checked")][:MAX_CHECKS]
        with ThreadPoolExecutor(4) as p:
            for it, v in zip(todo, p.map(locked, todo)): it["locked"] = v
    ok = fresh > 0
    return {"checkedAt": now.isoformat(timespec="seconds").replace("+00:00", "Z"),
            "okAt": now.isoformat(timespec="seconds").replace("+00:00", "Z") if ok else (old or {}).get("okAt"),
            "errors": errs, "items": lst,
            "mailSeen": (mail.get("seen", []) + (old or {}).get("mailSeen", []))[:60]}

if __name__ == "__main__":
    chans, old, out = json.load(open(sys.argv[1])), json.load(open(sys.argv[2])), sys.argv[3]
    os.makedirs(out, exist_ok=True)
    with ThreadPoolExecutor(6) as p: docs = list(p.map(lambda c: channel(c, old.get(c["id"])), chans))
    for ch, d in zip(chans, docs):
        json.dump(d, open(os.path.join(out, ch["id"] + ".json"), "w"), ensure_ascii=False)
        n = d["items"]
        print(ch["id"], "artiklar", len(n), "ledare/krönikor", sum(bool(x.get("op")) for x in n), "låsta", sum(x["locked"] is True for x in n),
              "okända", sum(x["locked"] is None for x in n), "fel", json.dumps(d["errors"], ensure_ascii=False))

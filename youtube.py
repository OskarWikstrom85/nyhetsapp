"""Senaste videorna från en lista YouTube-kanaler, via YouTubes öppna flöden per kanal."""
import re, html
import xml.etree.ElementTree as ET
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
import fetch
MAX_VIDEOS, DAYS = 150, 30
A, Y, M = "{http://www.w3.org/2005/Atom}", "{http://www.youtube.com/xml/schemas/2015}", "{http://search.yahoo.com/mrss/}"

def resolve(key):
    """@handle eller /c/namn till kanalens id."""
    page = fetch.get("https://www.youtube.com/" + key)[0].decode("utf-8", "replace")
    m = re.search(r'channel_id=(UC[\w-]{22})', page) or re.search(r'"externalId":"(UC[\w-]{22})"', page) or re.search(r'/channel/(UC[\w-]{22})"', page)
    if not m: raise ValueError("ingen kanal")
    return m[1]

def one(ch, known):
    cid = ch["id"] if re.fullmatch(r"UC[\w-]{22}", ch["id"]) else known.get(ch["id"], {}).get("cid")
    if not cid:
        if not re.fullmatch(r"(@|c/|user/)[\w.%-]{1,100}", ch["id"]): raise ValueError("okänd adress")
        cid = resolve(ch["id"])
    raw = fetch.get("https://www.youtube.com/feeds/videos.xml?channel_id=" + cid)[0]
    if b"<!ENTITY" in raw: raise ValueError("otillåten XML")
    root = ET.fromstring(raw)
    name, vids = fetch.clean(root.findtext(A + "title"), 80), []
    for e in root.iter(A + "entry"):
        vid, title, link = e.findtext(Y + "videoId") or "", fetch.clean(e.findtext(A + "title"), 200), e.find(A + "link")
        at = fetch.when(e.findtext(A + "published"))
        if not re.fullmatch(r"[\w-]{11}", vid) or not title or not at: continue
        short = link is not None and "/shorts/" in (link.get("href") or "")
        vids.append({"id": "yt" + vid, "title": title, "url": "https://www.youtube.com/" + ("shorts/" if short else "watch?v=") + vid,
                     "summary": fetch.clean(e.findtext(f"{M}group/{M}description"), 160), "at": at.isoformat(timespec="seconds").replace("+00:00", "Z"),
                     "channel": name, "key": ch["id"], "short": short, "locked": None})
    return {"cid": cid, "name": name}, vids

def run(doc, old):
    old, lst = old or {}, doc.get("list", [])
    known, errs, vids, ok = dict(old.get("known", {})), [], {}, 0
    def safe(c):
        try: return c, one(c, known), None
        except fetch.Blocked as e: return c, None, {"kind": "blocked", "host": str(e)}
        except Exception as e: return c, None, {"kind": "failed", "key": c["id"], "why": str(e)[:80]}
    with ThreadPoolExecutor(8) as p: res = list(p.map(safe, lst))
    for c, r, err in res:
        if err:
            if err not in errs: errs.append(err)
            continue
        ok += 1; known[c["id"]] = r[0]
        for v in r[1]: vids[v["id"]] = v
    keys = {c["id"] for c in lst}
    for v in old.get("items", []):
        if v["key"] in keys: vids.setdefault(v["id"], v)
    z = lambda d: d.isoformat(timespec="seconds").replace("+00:00", "Z")
    edge = z(fetch.now - timedelta(days=DAYS))
    items = sorted((v for v in vids.values() if v["at"] > edge), key=lambda v: v["at"], reverse=True)[:MAX_VIDEOS]
    return {"checkedAt": z(fetch.now), "okAt": z(fetch.now) if ok else old.get("okAt"), "errors": errs[:50],
            "items": items, "known": {k: v for k, v in known.items() if k in keys}}

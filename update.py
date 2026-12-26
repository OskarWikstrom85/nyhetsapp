#!/usr/bin/env python3
"""python3 -I update.py channels.txt feeds.txt arbetsmapp [mejl.json]
mejl.json: {"<kanal-id>": {"seen": ["<mejl-id>"], "items": [{"title","url","summary","at","topic"}]}}
Tar de två filerna från db_list (as_file) och skriver ut listan "files" för db_write_files."""
import sys, json, os, re, subprocess
rows = lambda p: [json.loads(l) for l in open(p) if l.strip().startswith("{")]
ch, fe, work = rows(sys.argv[1]), rows(sys.argv[2]), sys.argv[3]
os.makedirs(work, exist_ok=True)
ch = [c for c in ch if re.fullmatch(r"[a-z0-9-]{1,40}", c["id"]) and c["data"].get("on")]
yt = next((c["data"] for c in ch if c["data"].get("type") == "youtube"), None)
ch = [c for c in ch if c["data"].get("type") != "youtube"]
mail = json.load(open(sys.argv[4])) if len(sys.argv) > 4 else {}
json.dump([{**c["data"], "id": c["id"], "mail": mail.get(c["id"])} for c in ch], open(work + "/channels.json", "w"))
json.dump({f["id"]: f["data"] for f in fe}, open(work + "/old.json", "w"))
subprocess.run([sys.executable, "-I", os.path.join(os.path.dirname(os.path.abspath(__file__)), "fetch.py"),
                work + "/channels.json", work + "/old.json", work + "/out"], check=True)
if yt and yt.get("list"):
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
    import youtube
    d = youtube.run(yt, next((f["data"] for f in fe if f["id"] == "youtube"), None))
    json.dump(d, open(work + "/out/youtube.json", "w"), ensure_ascii=False)
    print("youtube kanaler", len(yt["list"]), "videor", len(d["items"]), "fel", json.dumps(d["errors"][:5], ensure_ascii=False))
    ch.append({"id": "youtube"})
ver = {f["id"]: f["version"] for f in fe}
print(json.dumps([{"op": "set", "path": "feeds/" + c["id"], "file_path": f"{work}/out/{c['id']}.json",
                   **({"ifVersion": ver[c["id"]]} if c["id"] in ver else {})} for c in ch]))

#!/usr/bin/env python3
"""Download the CC0 freesound.org source recordings used by tools/build_sfx.py.

    python3 tools/fetch_sfx.py sfx_src

Only sounds whose page carries the Creative Commons 0 (public domain) license
are kept; the script aborts on anything else.
"""
import json, os, re, sys, urllib.request, concurrent.futures as cf

IDS = """420674 370204 441666 428073 639429 222521 222517 843339 202877 568574 402818 267887 442872 539972
235968 251759 132929 431174 215162 685253 263595 221528 418194 422623 452645 399656 512471 136542 189630
536741 75329 446010 259300 255111 457531 351408 188033 181889 372876 453391 150950 504626 82610 257518
212143 410335 512217 264981 136778 683101 397548 172631 179365 397596 332058 443293 66780 569510 721600
712918 117136
332820 651108 610562 186374 203281 879263 877978 730959 253327 876917 870684 680836 130387 264376 880771""".split()
H = {"User-Agent": "Mozilla/5.0 (sfx fetch)"}

def get(sid, outdir):
    r = urllib.request.urlopen(urllib.request.Request(f"https://freesound.org/s/{sid}/", headers=H), timeout=40)
    page = r.read().decode("utf8", "ignore")
    if "publicdomain/zero" not in page:
        raise SystemExit(f"{sid}: not CC0, refusing")
    mp3 = re.search(r'https://cdn\.freesound\.org/previews/\d+/' + sid + r'_\d+-hq\.mp3', page).group(0)
    title = re.search(r'<title>Freesound - (.*?)</title>', page, re.S).group(1).strip()
    data = urllib.request.urlopen(urllib.request.Request(mp3, headers=H), timeout=60).read()
    open(os.path.join(outdir, sid + ".mp3"), "wb").write(data)
    return sid, dict(title=title, page=r.geturl(), license="CC0 1.0")

if __name__ == "__main__":
    out = sys.argv[1] if len(sys.argv) > 1 else "sfx_src"
    os.makedirs(out, exist_ok=True)
    mp = os.path.join(out, "meta.json")
    meta = json.load(open(mp)) if os.path.exists(mp) else {}
    todo = [s for s in IDS if s not in meta or not os.path.exists(os.path.join(out, s + ".mp3"))]
    with cf.ThreadPoolExecutor(8) as ex:
        meta.update(dict(ex.map(lambda s: get(s, out), todo)))
    json.dump(meta, open(mp, "w"), indent=1)
    print(f"fetched {len(meta)} CC0 sources into {out}")

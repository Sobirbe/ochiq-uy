#!/usr/bin/env python3
"""Ochiq Uy harvest — download the lawful open data yourself.

Downloads the UyScan Tashkent district aggregates (CC BY 4.0,
attribution "UyScan, uyscan.uz" + data date), validates them, and
archives a dated snapshot. One polite GET, no crawling.

Usage:
    python harvest.py              # archive into ./ochiq-uy-data/
    python harvest.py --out DIR    # archive into DIR

No OLX/Uybor scraping: their terms prohibit automated collection.
Listing-level data unlocks only with their written permission/feed.
"""
import argparse, csv, hashlib, io, os, sys, urllib.request
from collections import Counter
from datetime import date

URL = "https://uyscan.uz/open-data/uyscan-districts-latest.csv"

def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--out", default="ochiq-uy-data", help="output folder")
    args = ap.parse_args()

    req = urllib.request.Request(URL, headers={"User-Agent": "OchiqUy-harvest/1.0 (open-data, CC BY)"})
    with urllib.request.urlopen(req, timeout=30) as r:
        raw = r.read()
    sha = hashlib.sha256(raw).hexdigest()
    rows = list(csv.DictReader(io.StringIO(raw.decode("utf-8-sig"))))
    if not rows:
        sys.exit("Empty file — nothing archived.")
    dates = Counter(row.get("date", "") for row in rows)
    slice_date = dates.most_common(1)[0][0]
    print(f"Downloaded {len(raw):,} bytes, {len(rows)} rows, sha256 {sha[:12]}…")
    print(f"Slice date inside file: {slice_date} (dates found: {dict(dates)})")

    # Basic validation: p25 <= median <= p75 where present
    bad = 0
    for row in rows:
        try:
            p25, med, p75 = (float(row[k]) for k in ("p25_usd_per_m2", "median_usd_per_m2", "p75_usd_per_m2"))
            if not (p25 <= med <= p75):
                bad += 1
        except (KeyError, TypeError, ValueError):
            pass
    print(f"Validation: {bad} rows with p25/median/p75 out of order")

    os.makedirs(args.out, exist_ok=True)
    name = f"uyscan-districts-{slice_date or date.today().isoformat()}.csv"
    path = os.path.join(args.out, name)
    if os.path.exists(path) and hashlib.sha256(open(path, "rb").read()).hexdigest() == sha:
        print(f"Unchanged — {path} already holds this exact slice. Nothing to do.")
        return
    with open(path, "wb") as f:
        f.write(raw)
    latest = os.path.join(args.out, "uyscan-districts-latest.csv")
    with open(latest, "wb") as f:
        f.write(raw)
    print(f"Archived: {path}")
    print(f"Latest copy: {latest}")
    print('Cite as: UyScan (uyscan.uz), asking prices of apartments in '
          f'Tashkent, data as of {slice_date}. CC BY 4.0.')

if __name__ == "__main__":
    main()

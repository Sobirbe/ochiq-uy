#!/usr/bin/env python3
"""Ochiq Uy local checks: CSV contract, i18n parity, internal links,
placeholder text, author-name absence. Run: python3 scripts/check.py
Exit code 0 = all checks pass (missing data files are reported, not
failed: the site must render 'not published' for them)."""
import csv
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
errors, warnings = [], []

REQUIRED = {
    "data/nsc_index.csv": ["period", "segment_code", "segment_en",
        "index_level_2024eq100", "yoy_pct", "qoq_pct", "source",
        "source_url", "vintage", "basis", "unit", "note"],
    "data/narxstat_regions.csv": ["period", "region_code", "region_en",
        "region_uz", "median_uzs_per_m2", "yoy_pct", "qoq_pct",
        "median_uzs_per_sotka_houses", "source", "source_url", "vintage",
        "basis", "unit", "note"],
    "data/areas35.csv": ["as_of", "area_en", "area_uz", "agglomeration_en",
        "apt_mean_uzs_per_m2", "house_mean_uzs_per_sotka",
        "nonres_mean_uzs_per_m2", "source", "source_url", "vintage",
        "basis", "unit", "note"],
    "data/cerr_levels.csv": ["period", "geography_en", "segment", "value",
        "unit", "yoy_pct", "source", "source_url", "vintage", "basis", "note"],
    "data/rents.csv": ["period", "geography_en", "rent_value", "unit",
        "yoy_pct", "source", "source_url", "vintage", "basis", "note"],
    "data/market_context.csv": ["period", "indicator_code", "indicator_en",
        "value", "unit", "yoy_pct", "source", "source_url", "vintage",
        "basis", "note"],
    "data/wages.csv": ["period", "geography_en", "mean_wage_uzs",
        "median_wage_uzs", "source", "source_url", "vintage", "basis",
        "unit", "note"],
    "data/mortgage_rates.csv": ["period", "funding_source_en", "rate_pct",
        "source", "source_url", "vintage", "basis", "unit", "note"],
    "data/uyscan_districts.csv": ["date", "updated_at", "scope",
        "district_ru", "district_uz", "district_en", "rooms", "market",
        "listings", "median_price_usd", "median_usd_per_m2",
        "p25_usd_per_m2", "p75_usd_per_m2", "median_area_m2",
        "new_listings", "price_drops"],
    "data/dictionary.csv": ["file", "column", "definition", "unit", "source"],
}

# 1. CSVs parse + required columns
for rel, cols in REQUIRED.items():
    path = os.path.join(ROOT, rel)
    if not os.path.exists(path):
        warnings.append(f"{rel}: absent (site will show 'not published')")
        continue
    try:
        with open(path, newline="", encoding="utf-8-sig") as f:
            reader = csv.DictReader(f)
            header = [h.strip() for h in (reader.fieldnames or [])]
            rows = list(reader)
    except Exception as e:  # noqa: BLE001
        errors.append(f"{rel}: does not parse: {e}")
        continue
    missing = [c for c in cols if c not in header]
    if missing:
        errors.append(f"{rel}: missing columns {missing}")
    print(f"  {rel}: {len(rows)} rows, columns ok" if not missing
          else f"  {rel}: {len(rows)} rows")

geo = os.path.join(ROOT, "data/regions.geojson")
if os.path.exists(geo):
    try:
        gj = json.load(open(geo, encoding="utf-8"))
        feats = gj.get("features", [])
        codes = [f.get("properties", {}).get("region_code") for f in feats]
        print(f"  data/regions.geojson: {len(feats)} features, codes={codes}")
        if not feats or any(not c for c in codes):
            errors.append("regions.geojson: features without region_code")
    except Exception as e:  # noqa: BLE001
        errors.append(f"regions.geojson: does not parse: {e}")
else:
    warnings.append("data/regions.geojson: absent (bar-ranking fallback)")

# 1b. UyScan cube validation (see docs/HARVEST.md)
uy_path = os.path.join(ROOT, "data/uyscan_districts.csv")
if os.path.exists(uy_path):
    with open(uy_path, newline="", encoding="utf-8-sig") as f:
        uy = list(csv.DictReader(f))
    dates = sorted({r["date"] for r in uy})
    if len(dates) != 1:
        errors.append(f"uyscan_districts.csv: expected one date, got {dates}")
    scopes = sorted({r["scope"] for r in uy})
    combos = {(r["scope"], r["rooms"], r["market"]) for r in uy}
    expected = {(sc, rm, mk) for sc in scopes
                for rm in ("all", "1", "2", "3", "4+")
                for mk in ("all", "new", "secondary")}
    if combos != expected or len(uy) != len(expected):
        errors.append(
            f"uyscan_districts.csv: cube incomplete "
            f"({len(uy)} rows, {len(combos)} combos, "
            f"missing={sorted(expected - combos)[:5]}, "
            f"extra={sorted(combos - expected)[:5]})")
    if "city" not in scopes:
        errors.append("uyscan_districts.csv: no city scope")
    for r in uy:
        try:
            n = int(r["listings"])
            p25, med, p75 = (float(r["p25_usd_per_m2"]),
                             float(r["median_usd_per_m2"]),
                             float(r["p75_usd_per_m2"]))
            float(r["median_price_usd"])
        except (TypeError, ValueError):
            errors.append(f"uyscan_districts.csv: non-numeric row {r}")
            break
        if not p25 <= med <= p75:
            errors.append(
                f"uyscan_districts.csv: p25<=median<=p75 violated "
                f"for {r['scope']}/{r['rooms']}/{r['market']}")
            break
    def uy_n(scope, rooms, market):
        return sum(int(r["listings"]) for r in uy
                   if r["scope"] == scope and r["rooms"] == rooms
                   and r["market"] == market)
    city_n = uy_n("city", "all", "all")
    district_n = sum(uy_n(sc, "all", "all") for sc in scopes if sc != "city")
    if city_n != district_n:
        errors.append(
            f"uyscan_districts.csv: district listings {district_n} "
            f"!= city listings {city_n}")
    unknown_rooms = city_n - sum(uy_n("city", rm, "all")
                                 for rm in ("1", "2", "3", "4+"))
    small = [r for r in uy if int(r["listings"]) < 50]
    print(f"  uyscan: date={dates}, scopes={len(scopes)}, "
          f"city listings={city_n}, unknown-rooms={unknown_rooms}, "
          f"small-n slices (n<50)={len(small)} "
          f"(min n={min(int(r['listings']) for r in uy)})")
    if dates:
        archive = os.path.join(
            ROOT, "data", "archive", f"uyscan-districts-{dates[0]}.csv")
        if not os.path.exists(archive):
            errors.append(f"uyscan archive snapshot missing: {archive}")
        elif open(archive, "rb").read() != open(uy_path, "rb").read():
            errors.append("uyscan archive snapshot differs from "
                          "data/uyscan_districts.csv")
        else:
            print(f"  uyscan archive: data/archive/"
                  f"uyscan-districts-{dates[0]}.csv identical")

# 2. i18n key parity (extracted from JS via node)
try:
    out = subprocess.run(
        ["node", "-e",
         "const i=require(process.argv[1]);"
         "const o={};for(const l of Object.keys(i))o[l]=Object.keys(i[l]);"
         "console.log(JSON.stringify(o))",
         os.path.join(ROOT, "assets/i18n.js")],
        capture_output=True, text=True, timeout=30)
    if out.returncode != 0:
        errors.append(f"i18n extraction failed: {out.stderr.strip()[:300]}")
    else:
        keys = json.loads(out.stdout)
        langs = sorted(keys)
        base = set(keys.get("en", []))
        for lang in langs:
            ks = set(keys[lang])
            if ks != base:
                errors.append(
                    f"i18n {lang}: missing={sorted(base-ks)} extra={sorted(ks-base)}")
        print(f"  i18n: {len(base)} keys x {len(langs)} languages {langs}")
        for lang in ("uz", "uz-Cyrl", "ru", "en"):
            if lang not in keys:
                errors.append(f"i18n: language {lang} missing")
except FileNotFoundError:
    warnings.append("node not found: i18n parity not checked")

# 2b. estimator wiring + maths (pure helpers exported from app.js)
try:
    est_js = r"""
const fs = require("fs");
const OU = require(process.argv[1]);
const rows = OU.parseCSV(fs.readFileSync(process.argv[2], "utf8"));
const assert = (c, m) => { if (!c) { console.error(m); process.exit(1); } };
// confidence tiers at boundaries
assert(OU.confidenceTier(500) === "high", "tier 500");
assert(OU.confidenceTier(499) === "med", "tier 499");
assert(OU.confidenceTier(100) === "med", "tier 100");
assert(OU.confidenceTier(99) === "low", "tier 99");
assert(OU.confidenceTier(30) === "low", "tier 30");
assert(OU.confidenceTier(29) === "caution", "tier 29");
// every selectable combination resolves to a real slice
const scopes = [...new Set(rows.map(r => r.scope))];
for (const sc of scopes) for (const rm of ["all","1","2","3","4+"])
  for (const mk of ["all","new","secondary"]) {
    const p = OU.pickSlice(rows, sc, rm, mk);
    assert(p && p.row, `no slice ${sc}/${rm}/${mk}`);
    const e = OU.estimateRange(p.row, 65);
    assert(e && e.lo <= e.median && e.median <= e.hi,
           `bad range ${sc}/${rm}/${mk}`);
    if (p.fallback !== "none")
      assert(Number(p.row.listings) >= 30 && p.exactN < 30,
             `bad fallback ${sc}/${rm}/${mk}`);
  }
// known fallback: Bektemir 4+ new has n=8 -> widen rooms (n=205)
const fb = OU.pickSlice(rows, "bektemir", "4+", "new");
assert(fb.fallback === "rooms" && fb.exactN === 8 &&
       fb.row.rooms === "all" && fb.row.market === "new" &&
       Number(fb.row.listings) === 205, "bektemir fallback");
// exact slice stays exact; range maths = area x per-m2 figures
const city = OU.pickSlice(rows, "city", "all", "all");
assert(city.fallback === "none", "city exact");
const e65 = OU.estimateRange(city.row, 65);
assert(e65.lo === 65 * 1178 && e65.median === 65 * 1458 &&
       e65.hi === 65 * 1893 && e65.tier === "high", "city 65m2 maths");
// area extremes scale linearly
const e20 = OU.estimateRange(city.row, 20);
const e200 = OU.estimateRange(city.row, 200);
assert(e200.lo === 10 * e20.lo && e200.hi === 10 * e20.hi, "area extremes");
console.log(`  estimator: ${scopes.length} scopes x 15 combos ok, ` +
            `fallback + tiers + range maths ok`);
"""
    out = subprocess.run(
        ["node", "-e", est_js,
         os.path.join(ROOT, "assets/app.js"),
         os.path.join(ROOT, "data/uyscan_districts.csv")],
        capture_output=True, text=True, timeout=30)
    if out.returncode != 0:
        errors.append(f"estimator checks failed: "
                      f"{(out.stderr or out.stdout).strip()[:300]}")
    else:
        print(out.stdout.strip())
except FileNotFoundError:
    warnings.append("node not found: estimator maths not checked")

_app_text = open(os.path.join(ROOT, "assets/app.js"), encoding="utf-8").read()
for needle in ['id="est-scope"', 'id="est-rooms"', 'id="est-market"',
               'id="est-area-range"', 'id="est-area-num"', 'id="est-out"',
               "bindEstimator()", "pickSlice(rows", "estimateRange(picked.row"]:
    if needle not in _app_text:
        errors.append(f"app.js estimator wiring missing: {needle}")
_i18n_text = open(os.path.join(ROOT, "assets/i18n.js"), encoding="utf-8").read()
for stale in ["tayyorlanmoqda", "тайёрланмоқда", "в подготовке",
              "in preparation"]:
    if stale in _i18n_text:
        errors.append(f"i18n still says estimator in preparation: {stale}")

# 3. shipped files: internal links exist, no placeholder, no author name
SHIPPED = ["index.html", "assets/style.css", "assets/app.js",
           "assets/i18n.js", "README.md", "LICENSE", "LICENSE-DATA.md",
           "robots.txt", "sitemap.xml", "version.json"]
AUTHOR_PATTERNS = [r"Sobir", r"Shukurov", r"sobirbek", r"Sobirbe"]
PLACEHOLDER = [r"lorem", r"\bTODO\b", r"\bFIXME\b", r"placeholder text",
               r"XXX+", r"coming soon\.\.\."]
for rel in SHIPPED:
    path = os.path.join(ROOT, rel)
    if not os.path.exists(path):
        errors.append(f"{rel}: shipped file missing")
        continue
    text = open(path, encoding="utf-8").read()
    for pat in AUTHOR_PATTERNS:
        if re.search(pat, text):
            errors.append(f"{rel}: author name pattern /{pat}/ found")
    for pat in PLACEHOLDER:
        if re.search(pat, text, re.IGNORECASE):
            errors.append(f"{rel}: placeholder pattern /{pat}/ found")

index = open(os.path.join(ROOT, "index.html"), encoding="utf-8").read()
for href in re.findall(r'(?:href|src)="([^"#]+)"', index):
    if href.startswith(("http://", "https://", "mailto:", "?")):
        continue
    target = href.split("?")[0]
    if target and not os.path.exists(os.path.join(ROOT, target)):
        # data/ links are rendered dynamically and may be absent pre-launch
        if target.startswith("data/"):
            warnings.append(f"index.html links {target} (absent for now)")
        else:
            errors.append(f"index.html: broken internal link {href}")

app = open(os.path.join(ROOT, "assets/app.js"), encoding="utf-8").read()
for rel in sorted(set(re.findall(r'"(data/[^"]+)"', app))):
    if rel not in REQUIRED and rel != "data/regions.geojson":
        errors.append(f"app.js reads {rel}, which is not in the data contract")

try:
    v = json.load(open(os.path.join(ROOT, "version.json"), encoding="utf-8"))
    print(f"  version.json: {v.get('version')}")
    if f"v{v.get('version')}" not in _app_text:
        errors.append("app.js footer version != version.json")
    if f"?v={v.get('version')}" not in index:
        errors.append("index.html asset version != version.json")
except Exception as e:  # noqa: BLE001
    errors.append(f"version.json: {e}")

print()
for w in warnings:
    print(f"WARN  {w}")
for e in errors:
    print(f"ERROR {e}")
print(f"\n{'FAIL' if errors else 'PASS'}: {len(errors)} errors, "
      f"{len(warnings)} warnings")
sys.exit(1 if errors else 0)

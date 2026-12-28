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

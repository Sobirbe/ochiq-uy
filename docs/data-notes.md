# Ochiq Uy Track A — data notes

Compiled 2026-12-28 from official/public aggregate sources only (v0.2.0
adds UyScan open aggregates, CC BY 4.0 — see below). No listing
scraping, no personal data. Every row carries source, source_url (the page
actually read), vintage, basis, unit and note. Empty cell = not published in
the source read, never zero. **No source publishes transaction (contract)
price levels** — all price levels/growth here are asking-price based, except
CERR averages whose price basis is not stated in the sources read (labelled
`official_stat`, never assumed to be transaction prices).

## Per series

### nsc_index.csv — PRIMARY-VERIFIED
- NSC SIAT tables 4724 (level, 2024=100), 4726 (YoY), 4725 (QoQ) read
  directly 2026-12-28; tables updated 2026-10-28. SIAT 4725 identity
  confirmed: "to the previous quarter" (audit had it unverified).
- 13 segments × 2024Q1–2026Q3 = 143 rows. `yoy_pct`/`qoq_pct` = published
  index minus 100. Cross-check: YoY implied by rounded levels matches
  published YoY within 0.25 pp for all cells.
- Hedonic index of asking prices (OLX listings; public Telegram channels
  where coverage insufficient), rolling 4-quarter window, method introduced
  2026Q2 and back-revised to 2024. No price-per-m² level, no region split
  beyond Tashkent vs rest. Latest: national 108.3 in 2026Q3, +4.8% YoY;
  all apartments +6.2% YoY.
- Licence: stat.uz reported CC BY 4.0 in Phase 0 audit, not re-confirmed on
  a primary licence page in this pass — confirm before launch, attribute NSC.

### narxstat_regions.csv — SECONDARY REPUBLICATION
- narx.stat.uz/housing was unreachable on 2026-12-28 (fetch failed); figures
  taken from UzObmen republication citing NSC NarxStat "Uy-joy narxlari",
  platform calculation 2026-10-10. Only 2026Q3 is tabulated there (earlier
  quarters appear only as a chart, not extracted — do not backfill).
- 15 rows: national + 14 regions. Exact medians republished for Uzbekistan
  (14,343,382 UZS/m²), Tashkent city (18,786,417), Samarkand region
  (12,842,672), Karakalpakstan (6,244,796), Syrdarya (5,921,264); other
  regions rounded to 0.1 mln UZS in the republication and flagged in `note`.
  House medians per sotka rounded to 0.1 mln; house YoY/QoQ in `note`
  (columns carry apartment changes).
- Median asking price, not a valuation of a specific flat (NSC warning).
  Median growth (+8.2% YoY national) ≠ hedonic index growth (+6.2%).

### areas35.csv — SECONDARY REPUBLICATION (press release)
- Cadastre Agency mass-valuation centre / National Committee monitoring as
  of 2026-09-01, published 2026-09-17 via UzDaily; Tashkent district
  apartment values for Yunusabad/Chilanzar/Almazar/Yashnabad/Uchtepa from
  HBR's table of the same monitoring (via Anhor.uz). All 35 areas recovered:
  12 Tashkent districts + 23 cities/towns. Plus one earlier vintage row:
  Tashkent citywide average 16.5 mln UZS/m² as of 2026-07-01 (HBR citing
  Spot.uz).
- Mean (not median) asking prices from electronic-platform listings,
  rounded to 0.1 mln UZS. House/non-residential values included only where
  published (house: 17 areas; non-residential: 8 areas); empty elsewhere.
  Agglomeration named only where the republication names it.
- Spelling flag: UzDaily writes "Kasansay" once and "Kasan" in its summary;
  Kashkadarya context indicates Kasan — noted in the row.
- No primary table/API/licence located (Phase 0 finding stands).

### cerr_levels.csv — PRIMARY article (end-2025) + SECONDARY summary (2026)
- End-2025 regional secondary USD/m² and Tashkent district growth read
  directly from CERR's 2025 review on review.uz (primary). Only 6 regional
  levels are stated in text (Tashkent city >1,100 — stored as lower bound
  1100 and flagged; Samarkand 834; Tashkent region 682; Karakalpakstan 378;
  Syrdarya/Kashkadarya ≈454). Remaining regions appear only in chart images,
  not extracted. District primary/secondary figures are growth-only.
- Jan/Apr 2026 Tashkent resale ($1,120 / $1,150 per m²) via Ayvon secondary
  summary of CERR monthly reviews. Provenance upgrade 2026-12-28 refresh
  check: the April 2026 growth figures (secondary +6.1%, primary +8.8%,
  Yunusabad primary +17.3%, Mirzo Ulugbek primary +16.8%) are now
  primary-confirmed at review.uz; the $1,150 level stays secondary.
  Values unchanged; row notes updated. Undated review.uz Oct/Nov pages
  found in the same check are older vintages and were NOT ingested.
- CERR price basis/methodology not stated in sources read; basis recorded as
  `official_stat` with that caveat on every row. No licence found.

### rents.csv — PRIMARY (CBU) + CERR
- CBU Q2 2026 PDF read directly: Tashkent average asking rent ≈$9.5/m²/month
  June 2026 (+5.8% YoY UZS, +11.6% USD); national growth +7.1% UZS (no level).
  Q1 2026 PDF: March growth national +3.1% UZS, Tashkent +0.6% UZS.
- CERR: Tashkent ≈$8.8/m² end-2025 (+7%), central districts ≈$11, April 2026
  $9.20 (+9.1% YoY, via Ayvon). Basis caveat as above. The April 2026 rent
  rows are primary-confirmed at review.uz as of the 2026-12-28 refresh
  check (values unchanged; row notes updated).

### market_context.csv — PRIMARY (CBU PDFs) + CERR counts
- CBU Real Estate Market Analysis Q1 and Q2 2026 PDFs read directly
  (primary): transactions (Q1 exact 110,051 with full 14-region table —
  regional rows sum exactly to the national total; March 47,313; Q2 74.4k
  rounded), mortgage volumes (Q1 5.7, Q2 7.4, H1 13.1 trn UZS), completions
  (Q1 3.3, H1 7.7 mln m²), listings estimate (118k end-Q1; Q2 segment QoQ
  changes in note — levels are chart-only), June/March apartment YoY price
  changes in UZS and USD (asking, houses excluded), Tashkent land asking
  price per sotka (301 mln Mar, 292 mln Jun 2026).
- Secondary rows flagged in `source`: H1 mortgage borrowers 42,575 (Ayvon/
  Gazeta), Jan–Oct 2026 mortgage volume/count (HBR/UzDaily).
- CERR transaction counts kept in separate `transactions_cerr*` indicators:
  2025 ≈295k, Jan–Aug 2026 222.5k (Ayvon), Oct 2026 27.9k and Jan–Oct 277.3k
  with Tashkent split (Kun.uz republication of CERR Oct review, press
  release 2026-12-09). **CERR and CBU counts are different universes**
  (e.g. March 2026: CERR 43.6k vs CBU/Ministry of Justice 47,313) — never
  splice the two series.
- No CBU Q3 2026 review was used; Phase 0 found none as of 2026-12-28.

### wages.csv — SECONDARY REPUBLICATION of NSC release
- NSC press release 2026-10-27 via HBR: mean nominal gross wage Jan–Sep 2026
  national 7,274,100 UZS (+18.0% YoY), Tashkent city 12,300,800, and all 14
  regions; experimental median Jan–Aug 2026 national 4,166,300, Tashkent
  6,791,200, all regions. Mean and median reference periods differ — flagged
  on every row. Preliminary; excludes agricultural enterprises and small
  businesses; gross before 12% PIT. Regional values to nearest 100 UZS.
- National Jan–Sep mean history 2020–2025 from the same republication
  (NSC releases); no medians for those years.
- A primary SIAT wage-by-region table was not separately verified in this
  pass; figures are republication-grade until checked against stat.uz/SIAT.
  Provenance upgrade 2026-12-28 refresh check: the national mean wage
  Jan–Sep 2026 is primary-confirmed in SIAT table 522 (7,274,102 UZS);
  the stored rounded republication value (7,274,100) is unchanged and the
  national row note records the confirmation. Regional/median figures
  remain republication-grade.

### mortgage_rates.csv — SECONDARY REPUBLICATION
- Jan–Aug 2026 average rates by funding source (CBU data via HBR citing
  Spot.uz): state budget 16.9%, banks' own funds 20.7%, Mortgage Refinancing
  Company 21.6%. H1 2026: 16.8% / 20.1% (Ayvon/Gazeta; refinancing rate not
  given). Policy rate 14% (2026-11-04) included as context, labelled as not
  a mortgage rate. Primary CBU mortgage table not opened.

### regions.geojson — DERIVED, clean
- 14 region MultiPolygons built by grouping the 205 district polygons in
  `~/workspace/ochiq-ecoatlas/data/boundaries.geojson` by SOATO prefix
  (first 4 digits of `map_group`), region names from
  `~/workspace/ochiq-tuman/data/district_names.json` (SIAT classifier).
  Coordinates rounded to 4 decimals; file 167 KB.
- Polygons are concatenated, **not dissolved** (no shapely available):
  render fill with no stroke, or internal district borders will show.
  District polygons are `candidate_not_official` in the source asset.
- Attribution: © OpenStreetMap contributors, ODbL (source asset also notes
  HDX COD-AB CC BY-IGO inserts in the tuman boundary source). Keep the
  `attribution` member / Methodology credit. `region_code` values match
  narxstat_regions.csv (national `uz` has no polygon, by design).

### uyscan_districts.csv — OPEN AGGREGATES (CC BY 4.0), v0.2.0
- UyScan (uyscan.uz) open-data file `uyscan-districts-latest.csv`, harvested
  2026-12-28 with a single polite GET. Licence verified on
  https://uyscan.uz/en/data/ : CC BY 4.0, attribution "UyScan, uyscan.uz"
  plus the data date; asking prices, not transaction prices. Terms:
  aggregates only, no excessive automated load, use the open files.
- 180 rows × 16 columns, one slice date: **2026-12-06** — 22 days old at
  harvest despite a daily-update claim. The UI therefore shows the
  data-as-of date prominently with a stale warning (shown whenever the
  slice is >14 days old) and never presents it as current.
- Cube: 12 scopes (city + 11 Tashkent districts) × rooms (all/1/2/3/4+) ×
  market (all/new/secondary). **Yangihayot is absent** — listings do not
  separate it; noted in the UI, never estimated. City (all/all): 29,968
  listings, median $92,000, $1,458/m², p25–p75 $1,178–1,893. District
  listing counts sum exactly to the city total.
- Anomaly kept, not forced: 7 listings have no room count (in rooms=all,
  absent from room slices; per district: Mirzo Ulugbek 2, Yakkasaray 2,
  Yunusabad 1, Mirabad 1, Almazar 1). Footnoted in the UI from the data.
- Small slices: 8 of 180 have n<50 (min n=8, Bektemir 4+ new-build). UI
  always shows n, flags n<50 with *, greys n<30. Wide bands are shown as
  published, e.g. Shaykhantakhur new-build median $3,388/m² with
  p25–p75 $1,761–4,512 — the band is the story, not just the median.
- District names in the file use old Uzbek Latin; the UI displays latest
  orthography (Ö Ğ Ş Ç) for uz, proper Cyrillic for uz-Cyrl, Russian and
  English names; `scope` slugs are the keys. `new_listings`/`price_drops`
  are kept in the CSV for provenance, not displayed.
- Archive decision: dated snapshots live in the repo at
  `data/archive/uyscan-districts-<date>.csv` (immutable), with
  `data/uyscan_districts.csv` the current slice (identical content).
  ~24 KB per snapshot, weekly cadence — repo archive is fine; no external
  storage needed. `scripts/check.py` enforces cube completeness,
  p25≤median≤p75, district-sum=city, and archive=current identity.
- This is listing-aggregate data, not official statistics and not
  listing-level data: it powers the Tashkent range estimator (v0.3.0,
  area × slice p25/median/p75 per m², confidence from n, wider-slice
  fallback below n=30 labelled in the UI) but does not unlock
  mahalla/property-level estimation (see Estimator page). No OLX/Uybor/Domtut/Realt24/Telegram scraping — see
  `docs/HARVEST.md` for the boundary and routine.

### dictionary.csv
- One row per file/column with definition, unit and source family.

## Gaps (not filled, by design)
- NarxStat quarters before 2026Q3; NarxStat segment/district splits; primary
  NarxStat access and licence.
- CERR regional levels for 8 regions (chart-only), Tashkent district price
  levels (growth-only in text), CERR methodology/licence, monthly archive.
- Areas35 house/non-residential values for most areas; primary table/licence;
  agglomeration names for 11 areas.
- CBU Q3 2026 review; listing-count levels by segment (chart-only);
  transaction price levels (published nowhere).
- Wages (regional/median) and mortgage primary tables not yet read directly;
  national mean wage primary-confirmed in SIAT 522 (see wages section).
- UyScan slice is stale at harvest (2026-12-06); Yangihayot absent;
  no UyScan history yet — archive builds from v0.2.0 onward.
- USD conversions in republications were not carried into CSVs (UZS values
  only, except CERR/CBU rent and CERR levels published in USD).

## Validation
- All CSVs parsed with Python `csv`; every numeric cell parses as float; no
  placeholder text; row counts and period ranges printed in the build log.
- Q1 2026 regional transactions sum exactly to the CBU national total
  (110,051). NSC YoY vs level-implied YoY consistent within rounding.
  Region bounding boxes sanity-checked; geojson codes match narxstat codes.
- 2026-12-28 official refresh check: NO newer vintage anywhere (SIAT still
  2026Q3, NarxStat primary unreachable/same Q3, CBU Q3 review not found,
  CERR/Cadastre same). Only the two provenance upgrades above were applied.
- UyScan cube validated by `scripts/check.py`: 180 rows, complete
  12×5×3 cube, single date, p25≤median≤p75 everywhere, district listings
  sum to city (29,968), unknown-rooms = 7, small-n slices = 8.

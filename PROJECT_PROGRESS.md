# Ochiq Uy — project progress

Nationwide housing-price observatory for Uzbekistan (Track A: official/public
aggregate sources only; no scraping; Tashkent range estimator from
aggregates, mahalla/property-level only after lawful listing data).

- 2026-12-28: Phase 0 audit delivered (conditional GO, hybrid route).
  Sobir approved: "Go: build Track A + prepare letters to send".
- 2026-12-28: Track A local build started (coordinator + data / site /
  letters subagents). Local only, NOT live. No GitHub repo yet (needs Sobir).
- 2026-12-28: Track A v0.1.0 built locally: 7 sections, 4 languages +
  Karakalpak pending-review notice, 9 CSVs + regions.geojson, checker PASS,
  headless-Chromium screenshots in qa/. Headlines: NSC index +4.8% YoY
  2026Q3; NarxStat median 14.3 mln UZS/m² national, 18.8 Tashkent city
  (2026Q3, via UzObmen republication); 35-area range 25.3 (Shaykhantahur)
  to 4.5 (Kuvasay) mln UZS/m² at 2026-09-01. Estimator page is
  in-preparation only, no fake calculator.
- Permission letters to OLX.uz / Uybor.uz: ready-to-send UZ+RU PDFs in
  goal files/letters-ready/ with verified contacts (info@uybor.uz,
  info@olx.uz), NOT sent. Uybor postal address to confirm before paper copy.
- Next: Sobir reviews site + letters; owner shipping steps in README;
  send letters; await replies (decision point ~8 weeks).
- 2026-12-28: v0.1.0 live at sobirbe.github.io/ochiq-uy.
- 2026-12-28: v0.2.0 built LOCALLY, NOT live (stops before push for
  Sobir's approval): UyScan Tashkent district aggregates integrated into
  Prices (11 districts + city, rooms × market selectors, p25–p75 bands,
  n always shown, n<50 flagged / n<30 greyed, Yangihayot-absent and
  7-unknown-rooms footnotes). Licence CC BY 4.0 verified on
  uyscan.uz/en/data/; attribution + data-as-of shown prominently — slice
  is dated 2026-12-06 (22 days old at harvest), stale warning in UI.
  Snapshot archived data/archive/uyscan-districts-2026-12-06.csv;
  docs/HARVEST.md added (weekly UyScan, monthly CBU/CERR, quarterly
  SIAT/NarxStat/Cadastre, next expected Jan 2027; no-scraping boundary).
  Official refresh check: no newer vintage anywhere; two provenance
  upgrades applied, values unchanged (national mean wage SIAT 522
  primary-confirmed; CERR April 2026 growth/rent primary-confirmed at
  review.uz, $1,150 level stays secondary).

- 2026-12-28: v0.3.0 built LOCALLY, NOT live (stops before push for
  Sobir's approval): Tashkent range estimator replaces the
  in-preparation page — district (11 + citywide) × rooms × market ×
  area (20–200 m² slider + number) over UyScan aggregates; output is
  area × p25–p75 per m² with median point, n, typical slice area,
  data-as-of + >14-day stale warning, confidence from n
  (>=500 high / 100–499 medium / 30–99 low / <30 caution-greyed);
  exact slice n<30 widens rooms and/or market (single dimension
  preferred, largest n) and is labelled — only Bektemir 4+ slices
  trigger it in the 2026-12-06 slice. Asking-price/Tashkent-only/
  Yangihayot-absent limits and OLX/Uybor permission-pending note on
  page; CC BY attribution kept. 251 i18n keys x 4 languages, checker
  extended (estimator maths/fallback/tiers/wiring) PASS, screenshots
  qa/est-*.png desktop+mobile all languages + fallback + kaa.
  scripts/harvest.py (standalone UyScan downloader) added to repo.

## Rules
- Every figure: source, period, unit, asking-vs-transaction label.
- Missing = shown missing, never zero. No fake district/mahalla precision.
- No author credit on site. Citations once in Methodology/About.
- Languages: uz (latest Latin Ö Ğ Ş Ç), uz-Cyrl, ru, en; kaa pending native
  review (labelled fallback, no invented translations).

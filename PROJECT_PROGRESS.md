# Ochiq Uy — project progress

Nationwide housing-price observatory for Uzbekistan (Track A: official/public
aggregate sources only; no scraping; estimator only after lawful listing data).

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

## Rules
- Every figure: source, period, unit, asking-vs-transaction label.
- Missing = shown missing, never zero. No fake district/mahalla precision.
- No author credit on site. Citations once in Methodology/About.
- Languages: uz (latest Latin Ö Ğ Ş Ç), uz-Cyrl, ru, en; kaa pending native
  review (labelled fallback, no invented translations).

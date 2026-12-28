# Data contract (coordinator, 2026-12-28)

Site JS reads ONLY these files under data/. Data subagent produces them;
site subagent must not invent figures — render whatever rows exist,
show missing as "—" / "not published" label.

Common columns where applicable: source, source_url, vintage (date pulled/
published), basis (asking|transaction|count|official_stat), unit, note.

1. data/nsc_index.csv
   period (2024Q1..), segment_code, segment_en, index_level_2024eq100,
   yoy_pct, qoq_pct, source, source_url, vintage, basis, unit, note
   Segments: national, apartments_all, apartments_primary, primary_tashkent,
   primary_rest, apartments_secondary, secondary_tashkent, secondary_rest,
   houses_all, houses_tashkent, houses_rest, apartments_tashkent,
   apartments_rest (only those actually published).
2. data/narxstat_regions.csv
   period, region_code, region_en, region_uz, median_uzs_per_m2,
   yoy_pct, qoq_pct, median_uzs_per_sotka_houses, source, source_url,
   vintage, basis, unit, note
   region_code: uz, karakalpakstan, andijan, bukhara, jizzakh, kashkadarya,
   navoi, namangan, samarkand, surkhandarya, syrdarya, tashkent_region,
   fergana, khorezm, tashkent_city
3. data/areas35.csv
   as_of, area_en, area_uz, agglomeration_en, apt_mean_uzs_per_m2,
   house_mean_uzs_per_sotka, nonres_mean_uzs_per_m2, source, source_url,
   vintage, basis, unit, note  (only areas/values actually published)
4. data/cerr_levels.csv
   period, geography_en, segment, value, unit, yoy_pct, source, source_url,
   vintage, basis, note  (regional secondary USD/m2, Tashkent district
   primary/secondary/rent where verifiable)
5. data/rents.csv
   period, geography_en, rent_value, unit, yoy_pct, source, source_url,
   vintage, basis, note
6. data/market_context.csv
   period, indicator_code, indicator_en, value, unit, yoy_pct, source,
   source_url, vintage, basis, note
   (transactions, mortgage volume/count, completions, listings counts)
7. data/wages.csv
   period, geography_en, mean_wage_uzs, median_wage_uzs, source,
   source_url, vintage, basis, unit, note
8. data/mortgage_rates.csv
   period, funding_source_en, rate_pct, source, source_url, vintage,
   basis, unit, note
9. data/regions.geojson — 14 region polygons derived from Sobir's existing
   local boundary assets (ODbL, attribution in Methodology), properties:
   region_code, name_en, name_uz. Simplified for web. If derivation is not
   clean, omit and site falls back to bar ranking (note in data-notes).
10. data/dictionary.csv — file,column,definition,unit,source
11. docs/data-notes.md — per-series provenance, what was verified from
    primary source vs secondary republication, gaps, licence notes.
12. data/uyscan_districts.csv (v0.2.0) — UyScan open aggregates, CC BY 4.0,
    published file kept verbatim (no source/vintage/basis columns; the
    `date` column is the vintage and attribution is in the UI/Method):
    date, updated_at, scope (city + district slugs), district_ru/uz/en,
    rooms (all/1/2/3/4+), market (all/new/secondary), listings,
    median_price_usd, median_usd_per_m2, p25_usd_per_m2, p75_usd_per_m2,
    median_area_m2, new_listings, price_drops. Dated immutable snapshots
    in data/archive/uyscan-districts-<date>.csv. See docs/HARVEST.md.

Empty cells = not published. Never zero-fill. Numbers plain (dot decimal).

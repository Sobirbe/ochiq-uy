# Ochiq Uy — harvest routine

How each source is refreshed, how often, and what must be validated before
new data is published. Provenance detail per series lives in
`docs/data-notes.md`; column definitions in `data/dictionary.csv`.

## Hard boundary (no exceptions without written permission)

- **No scraping** of OLX.uz, Uybor.uz, Domtut, Realt24, or Telegram
  channels — their terms prohibit automated collection, and the estimator
  ships only with a lawful listing-level source (permission or an agreed
  data feed; letters to OLX/Uybor drafted, not yet sent as of 2026-12-28).
- Aggregates only, from official publications or open files published for
  reuse. No personal data, no listing-level records.
- Missing = shown missing, never zero-filled or interpolated silently.
  Asking prices are never presented as transaction prices, and a stale
  slice is never presented as current.

## UyScan district aggregates (weekly)

- Source: https://uyscan.uz/open-data/uyscan-districts-latest.csv
  (licence page: https://uyscan.uz/en/data/ — CC BY 4.0; attribution
  "UyScan, uyscan.uz" + data date; aggregates only, no excessive
  automated load, use the open files).
- Cadence: **weekly, one polite GET** of the file above. No crawling, no
  retries in a loop; if the fetch fails, note it and try next week.
- Steps:
  1. Download to a scratch file; compute its SHA-256 and read the `date`
     column (the slice date inside the file, not the download date).
  2. **Skip if unchanged**: if the hash matches the current
     `data/uyscan_districts.csv`, or the slice date equals the current
     slice date, do nothing (no commit, no version bump).
  3. **Stale warning**: if the slice date is more than **14 days** old,
     flag it in the harvest report. The site already shows the data-as-of
     date prominently and adds a stale warning automatically when the
     slice is >14 days old — never remove that. (First slice, harvested
     2026-12-28, was dated 2026-12-06: 22 days old despite a daily-update
     claim. Treat the claim as unverified.)
  4. Archive the new file immutably as
     `data/archive/uyscan-districts-<date>.csv` (date from inside the
     file; never overwrite an existing archive file — if one exists with
     different content, stop and investigate). Copy the same content to
     `data/uyscan_districts.csv` (the current slice the site reads).
     ~24 KB per snapshot: the repo archive is the archive.
  5. Validate (below), run `python3 scripts/check.py`, serve locally and
     check the Tashkent districts block in uz / uz-Cyrl / ru / en,
     desktop + mobile, including one small-n slice (e.g. rooms 4+,
     new-build) and the attribution/data-as-of line.
  6. Bump `version.json` (patch) and the `?v=` strings in `index.html`
     only if site code changed; a pure data refresh needs no version bump
     but does need a commit naming the slice date.
- Validation checks (all enforced by `scripts/check.py`; a failure stops
  the refresh — publish nothing until understood):
  - Row count = scopes × 5 room slices × 3 market slices (180 for the
    current 12 scopes); cube complete, no duplicate/missing combos.
  - Exactly one slice `date` in the file.
  - `p25_usd_per_m2 ≤ median_usd_per_m2 ≤ p75_usd_per_m2` on every row;
    all numeric cells parse.
  - District `listings` (rooms=all, market=all) sum exactly to the city
    total. Room slices may sum to slightly less than rooms=all (listings
    with no stated room count — 7 in the 2026-12-06 slice); report the
    gap, never force it. Market slices (new + secondary) should sum to
    market=all per scope; report any gap.
  - Small-n flags: count slices with n<50 (flagged * in the UI) and n<30
    (greyed); report the minimum n. A sudden change in small-n count or
    in scope list (e.g. Yangihayot appearing, a district vanishing) is a
    methodology change — note it in `docs/data-notes.md` before shipping.
  - Archive file for the slice date exists and is byte-identical to
    `data/uyscan_districts.csv`.

## Official sources

Next expected releases: **January 2027** (2026Q4 / December 2026 vintages).
The 2026-12-28 refresh check found no newer vintage anywhere (SIAT still
2026Q3, NarxStat primary unreachable/same Q3, no CBU Q3 review,
CERR/Cadastre unchanged) — do not re-ingest older vintages dressed as new
(e.g. undated review.uz Oct/Nov pages).

- **Monthly check**: CBU real-estate market review (quarterly PDF, check
  monthly for a new one) and CERR monthly review (review.uz). Update
  `market_context.csv`, `rents.csv`, `cerr_levels.csv`,
  `mortgage_rates.csv` when a new vintage appears; keep CBU and CERR
  transaction universes separate, never spliced.
- **Quarterly check**: NSC SIAT hedonic index (tables 4724/4725/4726) and
  wages (table 522 and the median-wage release), NarxStat regional
  medians (narx.stat.uz), Cadastre/Urbanization 35-area monitoring.
  Update `nsc_index.csv`, `narxstat_regions.csv`, `areas35.csv`,
  `wages.csv`.
- Every refreshed row keeps `source`, `source_url` (page actually read),
  `vintage`, `basis`, `unit`, `note`. Primary vs secondary republication
  is stated in the note; when a figure later gets primary-confirmed,
  update the note and say values are unchanged (precedent: SIAT 522 wage
  and CERR April 2026 growth/rent confirmations, 2026-12-28).
- After any official refresh: `python3 scripts/check.py`, local serve,
  check affected pages in all four languages + Karakalpak notice,
  desktop + mobile, then commit naming the vintage.

## Publishing a refresh

Data changes never merge/publish without the owner's approval. A harvest
run ends with: what changed (source, vintage/slice date, row counts),
validation results, anything stale or anomalous, and a local commit —
then stop for approval before pushing.

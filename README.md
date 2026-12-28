# Ochiq Uy

A nationwide housing-price observatory for Uzbekistan, built only from
official/open sources (Track A): NSC hedonic price index, NarxStat regional
median asking prices, Cadastre/Urbanization 35-area mean prices, Tashkent
district aggregates from UyScan open data (CC BY 4.0, data-as-of date shown
on the page), CERR price levels, Central Bank market context, wages and
mortgage rates — with affordability and rent-yield analysis. Asking prices throughout; transaction
prices are not published in Uzbekistan. The Estimator page gives a Tashkent
range estimate from the UyScan aggregates (district × rooms × market,
area × p25–p75 per m², confidence from listing count); mahalla-level and
property-specific estimates ship only when a lawful listing-level data
source exists.

Static site: plain HTML/CSS/JS, no build step, no external requests, no map
tiles. Languages: Uzbek (Latin, latest orthography), Uzbek (Cyrillic),
Russian, English; Karakalpak is shown as pending native review (Uzbek Latin
with a notice) until reviewed.

## Run locally

```sh
cd ochiq-uy
python3 -m http.server 8000
# open http://localhost:8000/?lang=uz
```

A server is needed because the page fetches `data/*.csv`; opening
`index.html` as a file will show "not published" sections.

Routes are hash-based: `#/home`, `#/prices`, `#/afford`, `#/rent`,
`#/context`, `#/estimator`, `#/about`, combined with `?lang=uz|uz-Cyrl|kaa|ru|en`.

## Data

The site reads only the files listed in `docs/DATA_CONTRACT.md` under
`data/`. Missing files or empty cells render as "not published" / "—",
never zero. `data/regions.geojson` drives the choropleth; without it the
home page falls back to a bar ranking.

### Updating data

Harvest routine, cadences, validation checks and the no-scraping boundary:
`docs/HARVEST.md`. UyScan snapshots are archived dated under
`data/archive/`; `data/uyscan_districts.csv` is the current slice.

1. Replace/add rows in the relevant `data/*.csv`, keeping the contract
   columns, `source`, `source_url`, `vintage` and `basis` filled in.
   Never zero-fill an unpublished value; leave the cell empty.
2. Run `python3 scripts/check.py` (CSV contract, i18n key parity,
   internal links, placeholder/author-name scan).
3. Serve locally and check each affected page in every language,
   desktop and mobile widths.
4. Bump `version.json` and the `?v=` query strings in `index.html`.

## Shipping (owner steps)

Not yet published — local only. To ship, the owner:
1. Create a public GitHub repository named `ochiq-uy` (no README/.gitignore
   initialisation — this local repo already has history).
2. Add `ochiq-uy` to the Muse GitHub App repository selection
   (github.com/apps/meta-muse-ai/install → configure → select repository),
   or push this folder himself:
   `git remote add origin https://github.com/<owner>/ochiq-uy.git && git push -u origin master`
   (check current branch name first with `git branch`).
3. In the repo: Settings → Pages → Source: "Deploy from a branch",
   branch `master` (current local branch; rename to `main` first if preferred), folder `/ (root)`. Site will serve at
   https://<owner>.github.io/ochiq-uy/ after the first Pages build.
4. Replace the placeholder domain in `sitemap.xml` (and canonical/OG URLs
   if added) with the final URL; re-run `python3 scripts/check.py`.
5. Verify the live site in every language (uz, uz-Cyrl, ru, en, kaa notice)
   on desktop + mobile before announcing. Merged/pushed ≠ live until the
   Pages deploy succeeds and pages render with data.

## Licences

Code: MIT (`LICENSE`). Data: see `LICENSE-DATA.md` (project aggregates
CC BY 4.0; source data under their publishers' terms; OpenStreetMap-derived
boundaries under ODbL).

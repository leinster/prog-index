# Prog index

A searchable, prog-by-prog index of 2000 AD, the Judge Dredd Megazine, specials and annuals: find where a run starts, everything a creator worked on, or what's in any issue. An unofficial fan project, not connected with Rebellion.

## Something wrong or missing?

Please fix it at the [Grand Comics Database](https://www.comics.org/) (GCD), not here. Every credit comes from there, and corrections reach this site through its weekly update. The site's **Help out** page lists the issues that still need stories.

Use this repository's issues for problems with the site itself, such as episodes grouped into the wrong run.

## How it works

- `site/` is the whole website: plain HTML, JavaScript and JSON, with no build tools. To try it, run `python3 -m http.server` in that folder and open http://localhost:8000
- `data/2000ad-gcd-2026-12-29.sqlite` is the starting point, taken from the GCD's full download.
- `data/updates.jsonl` holds issues fetched since then, one per line. `data/checked.json` says when each was last checked.
- `tools/update.py` fetches new and changed issues.
- `tools/build.py` groups episodes into runs and writes `site/data/`.
- `tools/extract.py` and `tools/gap_report.py` are only needed to start again from a new full GCD download.
- `.github/workflows/update.yml` runs the update every Thursday and publishes the site.

## Running your own copy

1. Fork or copy this repository and make it public.
2. Under **Settings > Pages**, set the source to **GitHub Actions**.
3. Under **Settings > Secrets and variables > Actions**, add `GCD_USER` and `GCD_PASSWORD` for a GCD account. The GCD allows 30 requests an hour without a login and 4,000 a day with one; each update uses up to 1,000.
4. Under **Actions**, open **Update and publish** and choose **Run workflow**.

New specials and annuals are found automatically and listed in `data/series.json`. If something else is missing, add it there.

If an update fails, the site stays up with the data it had, and the run is marked as failed so that GitHub can notify you. The usual cause is a changed GCD password: update the `GCD_PASSWORD` secret.

## Data licence

Data courtesy of the [Grand Comics Database™](https://www.comics.org/) under a [Creative Commons Attribution-ShareAlike 4.0 International license](https://creativecommons.org/licenses/by-sa/4.0/). It has been changed: episodes are grouped into runs automatically, some strip names are merged, and missing dates are estimated. The data here, including those changes, is under the same licence.

2000 AD, Judge Dredd and related characters belong to Rebellion.

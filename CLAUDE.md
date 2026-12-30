# Prog index

An unofficial, searchable index of 2000 AD, the Judge Dredd Megazine, specials and annuals. Live at https://leinster.github.io/prog-index/. README.md explains the files, the weekly update and the data licence; read it first.

## Working on it

- Preview: `python3 -m http.server` in `site/`, then http://localhost:8000. The page fetches JSON, so opening the file directly won't work.
- Rebuild the data: `python3 tools/build.py data/2000ad-gcd-2026-12-29.sqlite site data/updates.jsonl`. Add `-v` to list the runs found for some well-known strips.
- Check the JavaScript: `node --check site/app.js`
- `git pull --rebase` before starting. The weekly job commits to main.
- Pushing to main rebuilds and publishes the site without contacting the GCD. `gh workflow run update.yml` does the full update, which takes about half an hour.

## How the site is put together

- Plain HTML and JavaScript with no framework, bundler or dependencies. Keep it that way, and don't minify.
- `site/app.js` draws every view into `#view` from the URL hash. Views are the methods of `V`: `#home`, `#strips`, `#creators`, `#collection`, `#help`, `#strip-…`, `#by-…` (creators), `#run-…`, and issues such as `#prog-2472`, `#xmas-2004`, `#meg-400`, `#meg-2-15`, `#issue-<GCD id>`. People may have linked to these, so don't change their form.
- `site/data/*.json` holds compact arrays written by `build.py` and unpacked in `boot()` in `app.js`. Change both together. Never edit the JSON by hand.
- The grid at the top is a canvas (`draw`, `setMark`) with a tab each for progs, Megazine and specials.
- A visitor's collection is stored in their browser under the localStorage key `prog-index`, as number ranges plus GCD ids for specials. Existing saved lists must keep loading. `store()` also has a branch for `window.claude`, used only by an earlier copy hosted on Claude.
- Text from the data is always passed through `esc()` before it goes into HTML.

## How runs are worked out

The GCD lists single episodes. `build.py` reads the part number out of each title (`split`) and joins episodes of the same strip into runs. It also:
- slots the year-numbered Christmas progs (Prog 2000 to Prog 2015) into order using the `XMAS` table
- estimates years for undated issues from their neighbours
- marks runs that seem to start or end inside unindexed issues (`cut`)
- carries a story name through episodes listed only as "Part Two"

After changing it, compare the runs before and after: a small rule can split or merge hundreds.

## The GCD

- Credits are corrected at comics.org, never here.
- The API allows 30 requests an hour without a login and 4,000 a day with one. Keep the pauses in `update.py`.
- An empty answer must never wipe credits we already have.
- Every page needs the GCD credit and licence link, and every issue links to its GCD page.

## Rights

No cover images, artwork or logos without Rebellion's permission. The GCD's licence covers its data, not its cover scans.

## Design choices to keep

- Page counts never sit beside a title. They go on their own line or in their own column.
- On an issue page: buttons, then the cover, then the page bars, then the stories.
- No invented artwork.
- Check changes at phone width (375px) as well as desktop, in light and dark.

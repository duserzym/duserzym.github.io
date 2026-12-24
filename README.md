# Yiming Zhang's personal website

This website is based on al-folio.

## Photos

Add full-size photos under `assets/img/` and use `figure.html` (or `image_source.html` inside an
`<img>` tag). The build makes resized WebP copies and visitors download the one that fits their
screen. For a photo in a narrower column, pass its width in twelfths, for example `cols=6`.

Building needs `vipsthumbnail`: `sudo apt install libvips-tools` or `brew install vips`. To preview
without it, run `bundle exec jekyll serve --config _config.yml,_config_preview.yml`.

## Activity updates

Connect COROS in intervals.icu **Settings**, then add the intervals.icu API key
as the repository's **Actions secret** named `INTERVALS_API_KEY`.
Strava-only stubs and unsupported sports are skipped; a
supported activity without a readable FIT stops publication safely.

The **Sync activities** workflow runs on the 11th of each month at 07:17 UTC.
For a manual refresh, choose **Actions → Sync activities → Run workflow** on
the default branch. Without the secret it finishes successfully with a notice.
Only the public JSON is committed; a successful push dispatches **deploy**.
If the branch advances and rejects a push, rerun the sync. If deployment
dispatch fails after a push, run **deploy** manually on the default branch.
Repository rules must allow the workflow's bot push to the default branch.

`bin/activities_baseline.json` was rebuilt from a full COROS export and freezes
the UTC-dated summary through **December 20, 2026**, inclusive. Jekyll excludes
`bin`, so it is not served with the site (it is still part of this public
repository). Ownership depends only on the FIT's UTC start date: dates on or
before the cutoff belong to the baseline; later dates belong to the sync.
Every sync rebuilds from the baseline plus all eligible later activities,
allowing late uploads without double counting. Late uploads whose UTC start
date is on or before the cutoff do not change frozen history. The baseline's
routes have already been trimmed; do not trim them again or advance the cutoff
without rebuilding the baseline deliberately.

Publication ends three days before today in America/Chicago, using each
activity's local calendar date. Sync activities are labelled with their local
day, while baseline rows retain UTC dates. A sync activity can therefore add to
an existing cutoff-day row when its UTC start date is later. Queries and local
pre-selection start one day before the cutoff; parsing the FIT then determines
ownership. This also excludes baseline activities whose local day is later
than the cutoff. Local runs use Python 3.10+
with `requirements-activity.txt` installed in a virtualenv, then
`python bin/sync_activities.py`; set the key only in the environment, never in
command arguments. `--delay-days` changes the delay. Decreased published
activity counts stop the update unless explicitly overridden with
`--allow-decrease`. Raw downloads are temporary and never cached or uploaded.
For offline tests, install `requirements-activity-test.txt` in a virtualenv and
run `python -m pytest tests/test_activity_sync.py -q` (the tests make no network calls).

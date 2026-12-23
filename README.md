# VIBE: Vector Index Benchmark for Embeddings Website

This repository hosts the code for the interactive website reporting the results of the [VIBE benchmark](https://github.com/vector-index-bench/vibe).

## Software requirements

Use [Quarto](https://quarto.org/), Make and Python 3.9 or newer. Publishing a new
results archive also requires an authenticated [GitHub CLI](https://cli.github.com/).

If you have [Nix](https://nixos.org/) with flakes enabled, `flake.nix` provides a
shell with a working Quarto, so you can skip installing anything else:

```bash
nix develop
```

> The flake exists because Quarto is picky about its Pandoc version, and the one
> `nixpkgs` pairs it with is too old: every render fails with
> `Aeson exception: Error in $: Unknown option "syntax-highlighting"`. The flake
> overrides Quarto's Pandoc with the release binary it expects.

## Viewing the website locally

Each [results release](https://github.com/vector-index-bench/vector-index-bench.github.io/releases)
contains one complete `results.zip`. After cloning or pulling a change to
[`results-version.txt`](results-version.txt), download the pinned release and start Quarto.

```bash
make fetch-results
make preview
```

Fetching replaces the Parquet files under `results/` and removes any missing
from the new snapshot. Save any local edits first. Preview and `make render`
use the files already on disk.

## Updating the results

Run [`export_results.py`](https://github.com/vector-index-bench/vibe/blob/main/export_results.py)
on the full set of raw results, even if you reran only one algorithm. Export
to a clean directory and put the [Parquet files](results/README.md) at the root
of a fresh `results/results.zip`. Keep the ZIP and extracted files out of Git.

Add new entries to `algorithms_basics.csv` and `dataset_basics.csv` as needed.
For each algorithm, copy the tags from its VIBE `config.yml` into the `tags`
column, separated by spaces (for example, `graph quantization`). Use the
float configuration for Overview when tags differ by data type. Append `ood`
when the configuration sets `ood: true`, meaning the algorithm uses learning
queries from out-of-distribution datasets when available.
Check the archive locally before publishing.

```bash
make fetch-results ARCHIVE=results/results.zip
make preview
```

Choose a new date or add a suffix such as `-2` for another release on the same day.
The publish command uploads the ZIP to GitHub Releases and updates the local pin
after the upload succeeds. It leaves committing and pushing to you.

```bash
make publish-results VERSION=2026-12-21
git add results-version.txt algorithms_basics.csv dataset_basics.csv
git commit -m "Update benchmark results"
git push
```

## Deployment

On each push to `main`, [GitHub Actions](.github/workflows/deploy.yml) downloads
the pinned archive, renders the site and deploys `_site/` to GitHub Pages.
Quarto copies the Parquet files to `_site/results/`. The ZIP stays out of the site.
The Pages source under **Settings → Pages** must be **GitHub Actions**.

To roll back, restore the previous release tag in `results-version.txt` and any
corresponding CSV changes, then commit and push. To redeploy the same version,
run **Deploy VIBE to GitHub Pages** on `main` from the Actions tab.

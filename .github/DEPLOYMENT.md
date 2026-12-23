# Updating the VIBE website

To publish results, install [Quarto](https://quarto.org/), Make and Python 3.9
or newer. Sign in to the [GitHub CLI](https://cli.github.com/) with an account
that can create releases. If you use Nix with flakes enabled, `nix develop`
provides all four tools.

## Prepare the results

Run [`export_results.py`](https://github.com/vector-index-bench/vibe/blob/main/export_results.py)
on the full set of raw results, even if you reran only one algorithm. Export
to a clean directory and put the [Parquet files](../results/README.md) at the root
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

## Publish a release

Choose a new date or add a suffix such as `-2` for another release on the same day.
The publish command uploads the ZIP to GitHub Releases. After the upload
succeeds, it updates [`results-version.txt`](../results-version.txt). Commit and
push the version file and any CSV changes to deploy the new results.

```bash
make publish-results VERSION=2026-12-21
git add results-version.txt algorithms_basics.csv dataset_basics.csv
git commit -m "Update benchmark results"
git push
```

## Deploy the site

On each push to `main`, [GitHub Actions](workflows/deploy.yml) downloads
the selected results archive and renders the site. It then deploys `_site/` to
GitHub Pages.
Quarto copies the Parquet files to `_site/results/`. The ZIP stays out of the site.
In the repository settings, open **Pages** and set the source to **GitHub Actions**.

## Roll back or redeploy

To roll back, restore the previous release tag in `results-version.txt` and any
corresponding CSV changes, then commit and push. To redeploy the same version,
run **Deploy VIBE to GitHub Pages** on `main` from the Actions tab.

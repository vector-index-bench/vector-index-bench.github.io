# VIBE results website

You can [view the published results](https://vector-index-bench.github.io/)
or explore your own [VIBE](https://github.com/vector-index-bench/vibe) results locally.

## View your own results

Install Git, [uv](https://docs.astral.sh/uv/) and [Quarto](https://quarto.org/).
After running the benchmarks, start in the VIBE repository with your datasets
in `data/` and your runs in `results/`.

```bash
git clone https://github.com/vector-index-bench/vector-index-bench.github.io.git ../vibe-site
uv run export_results.py --output ../vibe-site/results
cd ../vibe-site
quarto preview
```

Open the URL Quarto prints in your terminal. Press `Ctrl+C` to stop the server.

If you already have [Parquet files](results/README.md) in `results/`, replace
the `uv run` line with `cp results/*.parquet ../vibe-site/results/`.

For custom algorithms or datasets, add an entry to [`algorithms_basics.csv`](algorithms_basics.csv)
or [`dataset_basics.csv`](dataset_basics.csv) before starting the preview.

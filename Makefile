.PHONY: render preview fetch-results publish-results

render: results/summary.parquet
	quarto render

preview: results/summary.parquet
	quarto preview

results/summary.parquet:
	@echo "Run 'make fetch-results' to download the pinned benchmark results." >&2
	@exit 1

fetch-results:
	python3 scripts/results.py fetch "$(ARCHIVE)"

publish-results:
	python3 scripts/results.py publish "$(VERSION)"

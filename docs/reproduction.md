# Pipeline setup, reproducibility checks and validation

[The Forest Before the Fire](../README.md)

## Reproduction

Use Python 3.11 or 3.12 on an Intel Mac or similar CPU. The only direct Python dependencies are NumPy, Rasterio and openpyxl. Public access uses HTTPS and raster byte ranges. The workbook, query responses and intermediate rasters/statistics stay under the ignored `.forest-cache` directory or an external directory supplied with `--cache`.

```sh
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r pipeline/requirements.txt
python -m unittest discover -s tests -v
python -m pipeline verify
python -m pipeline build --lock public/data/provenance.json --out /tmp/forest-reproduced
diff -r -x model public/data /tmp/forest-reproduced
pnpm install --frozen-lockfile
pnpm build
```

Run `python -m pipeline build --include-chirps` for a fresh catalog selection with CHIRPS. The released manifest pins scene assets and records accepted and rejected candidates, the period, exact request URLs, field workbook checksum, export sizes and checksums, units and evidence types. A clean rebuild needs internet and can take several minutes. A warm cache avoids downloading the workbook and raster windows again. Reprocessed or retired upstream assets can change clean rebuilds, and locked export checks flag drift. `python -m pipeline verify` works offline on the shipped files.

The Phase 2 checks run on the committed snapshots without network access after dependency installation.

```sh
python -m pipeline.exploratory --check
node pipeline/benchmark.mjs --check
pnpm test:model
```

To rerun the focused historical acquisition against current catalogues, use `python -m pipeline.historical --out /tmp/forest-historical-match.json`. Its cached source requests may be reused. Passing that output as `--match` to `python -m pipeline.exploratory` runs the same evaluation on the refreshed data. Pass `--out` to preserve the released comparison.

## Reproduce a sensor research trial

Open **Place the Sensors → Explore experiments** and load a guide, a full shared link or a configuration JSON. [Protocol, schemas and tolerances](experiments.md) · [Exports](export-schema.md)

`pnpm test:model` runs the original model and sensor regression tests plus versioned configuration, failure, budget, calibration, sensitivity, export and notebook tests. With Playwright available, serve the built site and run `node tests/research-browser.cjs <site URL>`. The original `pipeline.exploratory --check` and `pipeline/benchmark.mjs --check` remain independent regression checks on the historical regression and earlier synthetic benchmark.

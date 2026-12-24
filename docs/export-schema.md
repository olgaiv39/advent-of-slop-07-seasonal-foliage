# Research export schema

[Reproduce a trial](experiments.md) · [Data provenance](data.md)

Configuration schema 1 identifies model jonkershoek-sensor-research-1 and dataset jonkershoek-2021-2025-a43d211f. The latter identifies the pinned export manifest. The configuration carries the UTC date, scenario, released daily forcing, viewing layer, budget, strategy, method, unsigned seed, zero-based WGS84 cell centres, explicit sorted holdout and bounded failure fields. A configuration JSON or an exported results JSON can be imported. A fragment encodes the same configuration in URL-safe base64, using cell IDs instead of repeated coordinate pairs. Import limits apply to encoded length, file size, numeric fields and model/dataset identity.

Results schema 1 includes the draft and baseline configurations, provenance, method, paired results, optional completed studies and limitations. A missing reading is null with a failure reason. A zero-observation arm has a null estimate and null metrics, except zero counts. The held-out cell list remains available. IDW omits probabilistic spread and coverage. Residuals are prediction minus synthetic reference. Neither the cell values nor errors use physical moisture percentage units.

CSV is UTF-8 with a header. Arm and record distinguish sensor observations, grid predictions, withheld residuals and summary metrics. The file includes dates, scenario, seed, cell centres, status, measurement age, method-derived spread where available and paired error summaries. Blank values are unavailable. User-provided text is quoted and spreadsheet formula prefixes are neutralised. Numeric signed residuals and bias remain numeric.

The self-contained HTML includes a sensor map, a stable map scale, paired metrics, available study summaries, both configurations, interpretation and a versioned reproduction link. Open the downloaded file locally and use **Print / save as PDF**. The existing 1600 × 1100 PNG report is available from the standard placement view.

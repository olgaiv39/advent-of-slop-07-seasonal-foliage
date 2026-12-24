# Reproducible sensor experiments

[The Forest Before the Fire](../README.md) · [Research workspace](https://olgaiv39.github.io/advent-of-slop-07-seasonal-foliage/#experiments)

Open **Place the Sensors → Explore experiments**. The researcher works in a draft separate from landscape and placement settings. **Experiment configuration** sets the date, scenario, viewing layer, layout, budget, algorithm and seed. Manual layouts use zero-based row-major cell IDs. Leave held-out IDs blank to use all cells outside the installed layout. An explicit cohort must be disjoint from installed sensors.

| Guided demonstration | Starting comparison |
| --- | --- |
| Green Does Not Mean Wet | On 5–26 January 2024 available NDVI stays at 0.5229 while simulated moisture goes from 0.2137 to 0.1482. The optical series does not supply independent daily values. |
| When Sensors Go Silent | On 26 January 2024, 15 distributed sites and a 6 km failure circle centred at cell 39. Restore sites or change outage, delay or error settings. |
| How Many Sensors Are Enough? | Eight seeds at the January date, four placement strategies and six budgets. Try a target RMSE of 0.075. |
| Can We Trust the Uncertainty? | Separate 2023 calibration trials and 2024–2025 evaluation trials. Compare original and scaled GP intervals and inspect the residuals. |

**Copy experiment link** embeds the configuration plus the open guide and view. JSON configuration and URL imports are validated against the released grid, model and forcing. Cell coordinates are WGS84 cell centres, encoded by cell ID in a URL and reconstructed from the pinned grid. Compare results with an absolute tolerance of 2 × 10⁻⁶ proxy units across supported browser engines. Identical runs in the same engine produce identical serialised results.

**Restore original configuration** returns to the starting configuration for the current import, saved entry or guide. **Reset experiment** restores the workspace’s opening layout. **Duplicate experiment** creates a separate draft. The local notebook stores up to 40 named configurations. Saving a loaded notebook entry is explicit. Shared links, imports and duplicates remain separate drafts until saved. The older landscape field notes are unaffected. Invalid or unsupported records are skipped without rewriting storage, and a blocked storage provider limits the notebook to the open tab. Comparing two saved experiments reports whether the date, scenario, seed and cohort match. Results from unmatched cohorts are descriptive.

See [reliability](sensor-reliability.md), [uncertainty](uncertainty.md), [sensitivity](sensitivity.md) and [export format](export-schema.md). Evidence distinctions and source permissions remain in the [data documentation](data.md).

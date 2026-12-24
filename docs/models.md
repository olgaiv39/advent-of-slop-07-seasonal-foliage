# Field matching, moisture model and sensor experiments

[The Forest Before the Fire](../README.md)

## Historical field matching

The December 2026 historical extraction used the 51 published gravimetric means at 18.919306° E, 33.965472° S. They span 14 sampling dates from December 2016 to March 2018. ERA5, ERA5-Land and CHIRPS matched all 51 means using earlier calendar days only. Four source isolation flags remain attached, leaving 47 non-isolated means across the same 14 dates.

ERA5-Land supplies mean air temperature, relative humidity and derived hourly-pair VPD for the previous UTC day and seven-day mean VPD. ERA5 and the native CHIRPS cell supply 7-, 14- and 30-day rainfall sums and elapsed days since a 2 mm event, censored at 30 days or a gap. The ERA5 and ERA5-Land grid centres are 19.000° E and 18.90001° E respectively, both at 34.000° S. One ERA5 event has no uncensored elapsed-rain count. CHIRPS uses the provider’s day convention and a single 0.05° cell. Only complete earlier dates were used because individual collection times are unavailable.

The optical search used a 300 m square, the nearest usable earlier acquisition within 10 days, and a 60% minimum clear fraction. Sentinel-2 uses the Phase 1 surface reflectance and SCL rules. Landsat 8 uses Collection 2 Level-2 calibrated 30 m reflectance and masks cloud, cirrus, shadow, water, snow and saturation. There were no usable Sentinel-2 matches and two usable Landsat matches, acquired on 10 December 2016 and 3 March 2018, respectively 3 and 2 days before sampling. Those two dates cover seven non-isolated sample means. A pixel aggregate represents the surrounding landscape and can differ from the sampled plants. Source URLs and candidate outcomes are in the export. [Historical match](../public/data/model/historical-match.json) · [Landsat 8–9 Level-2, public domain](https://doi.org/10.5066/P9OGBGM6) · [Landsat quality bands](https://www.usgs.gov/landsat-missions/landsat-collection-2-quality-assessment-bands)

### Exploratory validation

The optically matched series is too short to fit a model. A fixed, weather-only test uses the most complete consistent plant group, the combined *Leucadendron* / *Protea* means. The screened series has 13 dates. Its six held-out dates start in August 2017, with expansion using earlier dates only. The seasonal baseline uses the same austral season when at least two training dates are available. Ridge uses log-transformed 14-day CHIRPS rain and seven-day mean VPD with training-only standardisation and a fixed penalty of 4. Errors are **percentage points of measured LFMC**, unlike the unitless simulation values below.

| Model | MAE | RMSE |
| --- | ---: | ---: |
| Training mean | 5.190 | 5.532 |
| Seasonal mean | 4.325 | 4.810 |
| Ridge | 3.497 | 3.965 |

Including the single flagged date for this guild raised ridge RMSE to 4.120 over the same six evaluation dates and 5.189 with the flagged date also scored. The other three flags remain in the archive and belong to different plant groups. One site, mixed taxa within the guild, six sequential test dates and no independent period or site limit interpretation. These results are an exploratory comparison. The fit is excluded from the landscape and sensor engines. [Fold-level evaluation](../public/data/model/exploratory-ml.json)

## Daily and spatial simulation

The simulator advances a bounded, dimensionless vegetation moisture proxy (0.04–1) at daily UTC resolution across the 12 × 12 optical grid for 2021–2025. Nonlinear rainfall replenishment, shallow soil-water relaxation and VPD-driven loss operate alongside gradual drying. Winter response and cover-dependent time constants are synthetic. Area-weighted slope and elevation, north-facing solar exposure in the Southern Hemisphere, and seeded spatial variation modulate each cell. The native ERA5 and ERA5-Land cells supply shared regional forcing. Spatial detail comes from terrain, cover, optics and synthetic variability.

Monthly NDMI constrains the state once the composite month has ended, with weights for clear fraction and acquisition count. The engine does not look ahead to future optical values or use the retrospective anomaly series. It shows the most recently available NDVI separately and reports the age of the composite. The 2021 WorldCover map enters from January 2023, after its release, and earlier states use a documented cover assumption. The uncertainty index grows with gaps and missing forcing and contracts with stronger observations. It has no probabilistic calibration. From 5 to 26 January 2024, mean available NDVI held at 0.523 while simulated moisture fell from 0.214 to 0.148.

Four illustrative scenarios branch off historical replay in 2023. Extended dryness, delayed rainfall, increased rainfall and stronger VPD changed area-mean moisture by −0.139, −0.085, +0.025 and −0.041 respectively on the inspection dates recorded in the benchmark. Each scenario modifies a copy of the forcing and withholds later historical optical updates after the branch. Historical soil water remains a coarse common forcing, so these are controlled comparisons rather than coupled climate projections. [Synthetic coefficients](../public/data/model/coefficients.json) · [Scenario inspection dates](../public/data/model/benchmark.json) · [WorldCover release](https://esa-worldcover.org/en/release-worldcover-map-2021)

## Synthetic sensor experiment

A reproducible, spatially correlated reference varies around the simulated moisture field. Sensors return stable noisy readings at sampled cells. Closures hold the reference apart from placement and reconstruction. Random, maximin-distance and prior-variance plans use geometry and public priors. A fourth, fixed manual example illustrates custom placement. IDW and a small Gaussian process both reconstruct deviations from the same public prior.

The benchmark pairs 12 seeds and three dates at each budget of 1, 3, 5, 10 and 20. Each trial compares all strategies and budgets on common withheld cells outside every full placement plan, yielding 2,979 cell trials per comparison. Values below are pooled dimensionless RMSE.

| Placement | IDW, 5 | GP, 5 | IDW, 20 | GP, 20 |
| --- | ---: | ---: | ---: | ---: |
| Random | 0.0860 | 0.0771 | 0.0678 | 0.0617 |
| Distributed | 0.0908 | 0.0869 | 0.0619 | 0.0553 |
| Uncertainty-driven | 0.0873 | 0.0814 | 0.0626 | 0.0562 |
| Manual example | 0.0928 | 0.0863 | 0.0652 | 0.0574 |

At 20 sensors, the distributed plan covered 88.8% of withheld cells within 3 km. GP nominal 95% intervals covered 80–83% of withheld reference values at that budget, showing overconfidence on this synthetic field. At five sensors, four strategies won at least one of the 36 GP trials. The full export includes MAE, uncertainty, empirical coverage, and RMSE improvement per added sensor. Trial cells and dates share field structure, so these benchmarks are descriptive and give no evidence about physical sensor accuracy. [Benchmark export](../public/data/model/benchmark.json)

### Reliability and recalibration

The [reliability workspace](sensor-reliability.md) pairs baseline and failed readings on an explicit unchanged cohort and reports no reconstruction from zero observations. Its budget trials are separate from the original benchmark above. [Calibration](uncertainty.md) preserves the raw GP intervals and tests a scalar correction on different dates and seeds. [Sensitivity studies](sensitivity.md) perturb existing coefficients without changing historical observations or using LFMC to drive the model.

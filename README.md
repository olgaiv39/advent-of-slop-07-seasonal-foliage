# The Forest Before the Fire

An interactive mountain fynbos landscape for [Day 7 of Advent of AI Slop](https://advent-of-slop.quesma.com/day/7/). It follows the seasons in Jonkershoek, South Africa, using environmental data from 2021–2025. [Open the landscape](https://olgaiv39.github.io/advent-of-slop-07-seasonal-foliage/) · [Scientific browser API](docs/simulation-api.md)

## The living landscape

**Observe** opens onto a growing, evergreen mountain fynbos landscape. The calendar follows Southern Hemisphere seasons. The timeline can run, pause or jump to any day from 2021 through 2025. Individual plants grow from fixed points on the illustrated terrain, with textured flower heads, foliage and seasonal seed heads. The field lens presents a single portrait of common sugarbush, Plukenet’s heath or horsetail restio while keeping the surrounding landscape visible. Settings offer an opt-in wind and rain soundscape, volume, and a reduced-effects option. The scene can be photographed as a 2400 × 1500 PNG postcard.

**Beneath the Green** displays eight environmental layers on the study grid. Weather layers show one shared regional value and identify each source’s spatial support. The January 2024 example pairs a daily simulated moisture decline with stable available monthly greenness. Side-by-side views use the same date, grid and scale for the historical replay and selected counterfactual. Cell history plots daily simulated moisture and separate monthly NDVI and NDMI observations, including gaps. It supports pointer, touch and keyboard inspection and an expanded view. A terrain toggle reveals labelled contours at 200 m intervals, interpolated from the 32 × 32 elevation context grid.

**Place the Sensors** lets visitors place, remove and move virtual instruments. Manual and automatic layouts compare on common withheld cells at equal sensor counts, using the same date, scenario, budget, reconstruction method and synthetic seed. The current trial shows RMSE, MAE, coverage and GP spread. A separate chart presents the existing aggregate trials across all sensor budgets. It supports budgets of 1, 3, 5, 10 and 20, both GP and IDW reconstruction, and a downloadable 1600 × 1100 PNG report. Date, scenario, sensors and preferences stay in local browser storage.

### Artwork and interpretation

The valley plate, transparent plant specimens and botanical parts atlas were generated with the built-in ImageGen tool and are served locally from `public/art/`. The atlas supplies individual bracts, foliage and seed heads for the procedural plants. The existing specimen portraits remain in Field Lens. Canvas 2D layers add the moving atmosphere and seeded plant forms. Daily growth potential, vegetation response days, season, cover, available NDVI and atmospheric demand drive the animation. Plant positions stay fixed. Branches, shoots, leaves, buds, flowers and seed heads develop as a botanical illustration. The panoramic view represents the region at an artistic vantage point. Weather imagery, flowering dates and local plant positions are illustrative. The terrain panels use the analysis grid and interpolated relief. [CapeNature, Jonkershoek Nature Reserve](https://www.capenature.co.za/reserves/jonkershoek-nature-reserve) · [SANBI, sugarbush](https://pza.sanbi.org/protea-repens) · [SANBI, Plukenet’s heath](https://pza.sanbi.org/erica-plukenetii) · [SANBI, horsetail restio](https://pza.sanbi.org/elegia-capensis)

<details>
<summary>ImageGen prompts</summary>

**Valley**

Original environmental plate for The Forest Before the Fire, a premium interactive natural history exhibit. Landscape wide panoramic 3:2 intended for an immersive full viewport and cover cropping. A real-place-inspired view through the steep Jonkershoek valley near Stellenbosch, Western Cape, South Africa. Research-informed Cape Fold mountain form: massive asymmetric buttressed rugged quartzitic sandstone ridges with horizontal tilted striations and vertical incisions, steep crags right at midheight, farther blue grey successive folded ridges through a V-shaped valley opening center, low thin white mist along valley floor, an irregular patch of low indigenous forest in sheltered folds only, predominantly naturally muted short mountain fynbos. Image camera at a rocky shoulder looking into the valley at first low sunlight. Detailed lithographic painterly realism like fine environmental portraiture: believable geological detail, atmospheric depth, subtle matte film grain, light coming obliquely from upper right catching sandstone and far billows, pale muted blue-green sky area first 18% with flat stratocumulus, no visible sun, dark charcoal olive shoulder in lower left, richer moss and dark ochre vegetation in lower third. Bottom approximate 20% can have some grasses rock and low bushes but leave open rocky gaps especially lower right for real-time plants. The main subject is the sculptural mountain wall and valleys, no individual giant plants, no trails or houses. Grand mountain form located near center-right and readable on central crop; left side of valley in deeper shadow for overlaid type later. Wide photographic natural lighting, restrained analog color grading and very rich detail, no glowing fantasy look. No pine forest, savanna, Acacias, wildlife, pine trees, alpine snow, big fjord, lake, roads, people, letters, borders, captions, logos. Illustration only.

**Botanical specimens**

Transparent PNG original natural history botanical cutouts for a fynbos simulation, three separate upright whole plants with roots omitted arranged left/middle/right in three distinct equal columns on actual transparent background, clear empty gutters vertically, no shadows or ground. Left: a single Protea repens (common sugarbush), woody branching shrub with narrow hard leathery lanceolate olive foliage and 3 cup-shaped flowers, pointed dusty-rose involucral bracts on the outside changing to warm ivory around a dense cream central boss, a closed pointed bud on its own branch, true Cape form. Middle: Erica plukenetii, wiry upright heather with upward needles and many small elongated rose and salmon tapered tubular flowers, slender stippled branches distinct. Right: Elegia capensis, pale soft olive horsetail-like restio, upright thin branching culms with genuine tiers of feathery whorls, fine threadlike details and little brown sedge-like seed heads. Entire separate plant silhouettes with space all around. Detailed hand-painted botanical watercolour with restrained natural-history colour, rich photo-level observation, diffuse early morning daylight, olive and warm green, very strong silhouette and beautiful leaf detail. For natural environmental compositing, not a greeting card. True alpha, no opaque fill, no soil, no decorative border, no text, no labels, no specimen mounts, no extra plant species, no overlapping parts across columns.

**Botanical parts atlas** · `public/art/botanical-parts.webp`

Transparent PNG texture atlas for a cinematic South African mountain fynbos simulation. Detailed natural-history painting with fine surface texture and believable directional morning light from upper right, restrained dusty ochre-olive greens. Exactly six isolated landscape-oriented cutouts on actual alpha, 3 columns × 2 rows, each object strictly inside its own equal cell with clear empty margins on all sides. Top LEFT: a single, fully open Protea repens (sugarbush) flower head, viewed from slightly above at three-quarter side angle, dusty-rose outer involucral bracts overlapping in many organically staggered layers, cream-tipped fine flowers in dense cream centre, a short stem base pointing DOWN. Top MIDDLE: one closed tapered dusty rose sugarbush bud viewed from three-quarter side, stem base DOWN. Top RIGHT: old brown woody closed Protea repens seed head, wrinkled tan bracts and dark velvety fibre, pointed side profile with attachment DOWN. Bottom LEFT: one narrow, curved waxy olive Protea repens leaf, subtle curl, golden red central vein, small shaded blemishes, the petiole pointing DOWN and the tip pointing up and slightly left. Bottom MIDDLE: several small upward-curving needle leaves and pink tubular Erica plukenetii flowers along a small one-sided heather sprig oriented vertically, cut woody end pointing DOWN. Bottom RIGHT: an individual natural olive feathery branchlet whorl of Elegia capensis restio, tapering filiform branchlets that arise from a narrow joint, one short base points DOWN. High fidelity watercolor and fine drybrush, controlled realistic pigment, match air-lit outdoor landscape, almost photographic plant detail. No mockup, no text, no labels, no border, no cast shadows, no gray background, no overlap between cells. Subject edges clean enough for compositing against dark terrain.

</details>

The browser regression suites live in `tests/experience-browser.cjs` and `tests/refinement-browser.cjs`. Build the site, serve it over HTTP and pass its URL to `node tests/experience-browser.cjs <site URL>` with Playwright available. `FOREST_CAPTURE=1` saves browser captures and tests the image exports.

## Historical field matching

The December 2026 historical extraction used the 51 published gravimetric means at 18.919306° E, 33.965472° S. They span 14 sampling dates from December 2016 to March 2018. ERA5, ERA5-Land and CHIRPS matched all 51 means using earlier calendar days only. Four source isolation flags remain attached, leaving 47 non-isolated means across the same 14 dates.

ERA5-Land supplies mean air temperature, relative humidity and derived hourly-pair VPD for the previous UTC day and seven-day mean VPD. ERA5 and the native CHIRPS cell supply 7-, 14- and 30-day rainfall sums and elapsed days since a 2 mm event, censored at 30 days or a gap. The ERA5 and ERA5-Land grid centres are 19.000° E and 18.90001° E respectively, both at 34.000° S. One ERA5 event has no uncensored elapsed-rain count. CHIRPS uses the provider’s day convention and a single 0.05° cell. Only complete earlier dates were used because individual collection times are unavailable.

The optical search used a 300 m square, the nearest usable earlier acquisition within 10 days, and a 60% minimum clear fraction. Sentinel-2 uses the Phase 1 surface reflectance and SCL rules. Landsat 8 uses Collection 2 Level-2 calibrated 30 m reflectance and masks cloud, cirrus, shadow, water, snow and saturation. There were no usable Sentinel-2 matches and two usable Landsat matches, acquired on 10 December 2016 and 3 March 2018, respectively 3 and 2 days before sampling. Those two dates cover seven non-isolated sample means. A pixel aggregate represents the surrounding landscape and can differ from the sampled plants. Source URLs and candidate outcomes are in the export. [Historical match](public/data/model/historical-match.json) · [Landsat 8–9 Level-2, public domain](https://doi.org/10.5066/P9OGBGM6) · [Landsat quality bands](https://www.usgs.gov/landsat-missions/landsat-collection-2-quality-assessment-bands)

### Exploratory validation

The optically matched series is too short to fit a model. A fixed, weather-only test uses the most complete consistent plant group, the combined *Leucadendron* / *Protea* means. The screened series has 13 dates. Its six held-out dates start in August 2017, with expansion using earlier dates only. The seasonal baseline uses the same austral season when at least two training dates are available. Ridge uses log-transformed 14-day CHIRPS rain and seven-day mean VPD with training-only standardisation and a fixed penalty of 4. Errors are **percentage points of measured LFMC**, unlike the unitless simulation values below.

| Model | MAE | RMSE |
| --- | ---: | ---: |
| Training mean | 5.190 | 5.532 |
| Seasonal mean | 4.325 | 4.810 |
| Ridge | 3.497 | 3.965 |

Including the single flagged date for this guild raised ridge RMSE to 4.120 over the same six evaluation dates and 5.189 with the flagged date also scored. The other three flags remain in the archive and belong to different plant groups. One site, mixed taxa within the guild, six sequential test dates and no independent period or site limit interpretation. These results are an exploratory comparison. The fit is excluded from the landscape and sensor engines. [Fold-level evaluation](public/data/model/exploratory-ml.json)

## Daily and spatial simulation

The simulator advances a bounded, dimensionless vegetation moisture proxy (0.04–1) at daily UTC resolution across the 12 × 12 optical grid for 2021–2025. Nonlinear rainfall replenishment, shallow soil-water relaxation and VPD-driven loss operate alongside gradual drying. Winter response and cover-dependent time constants are synthetic. Area-weighted slope and elevation, north-facing solar exposure in the Southern Hemisphere, and seeded spatial variation modulate each cell. The native ERA5 and ERA5-Land cells supply shared regional forcing. Spatial detail comes from terrain, cover, optics and synthetic variability.

Monthly NDMI constrains the state once the composite month has ended, with weights for clear fraction and acquisition count. The engine does not look ahead to future optical values or use the retrospective anomaly series. It shows the most recently available NDVI separately and reports the age of the composite. The 2021 WorldCover map enters from January 2023, after its release, and earlier states use a documented cover assumption. The uncertainty index grows with gaps and missing forcing and contracts with stronger observations. It has no probabilistic calibration. From 5 to 26 January 2024, mean available NDVI held at 0.523 while simulated moisture fell from 0.214 to 0.148.

Four illustrative scenarios branch off historical replay in 2023. Extended dryness, delayed rainfall, increased rainfall and stronger VPD changed area-mean moisture by −0.139, −0.085, +0.025 and −0.041 respectively on the inspection dates recorded in the benchmark. Each scenario modifies a copy of the forcing and withholds later historical optical updates after the branch. Historical soil water remains a coarse common forcing, so these are controlled comparisons rather than coupled climate projections. [Synthetic coefficients](public/data/model/coefficients.json) · [Scenario inspection dates](public/data/model/benchmark.json) · [WorldCover release](https://esa-worldcover.org/en/release-worldcover-map-2021)

## Synthetic sensor experiment

A reproducible, spatially correlated reference varies around the simulated moisture field. Sensors return stable noisy readings at sampled cells. Closures hold the reference apart from placement and reconstruction. Random, maximin-distance and prior-variance plans use geometry and public priors. A fourth, fixed manual example illustrates custom placement. IDW and a small Gaussian process both reconstruct deviations from the same public prior.

The benchmark pairs 12 seeds and three dates at each budget of 1, 3, 5, 10 and 20. Each trial compares all strategies and budgets on common withheld cells outside every full placement plan, yielding 2,979 cell trials per comparison. Values below are pooled dimensionless RMSE.

| Placement | IDW, 5 | GP, 5 | IDW, 20 | GP, 20 |
| --- | ---: | ---: | ---: | ---: |
| Random | 0.0860 | 0.0771 | 0.0678 | 0.0617 |
| Distributed | 0.0908 | 0.0869 | 0.0619 | 0.0553 |
| Uncertainty-driven | 0.0873 | 0.0814 | 0.0626 | 0.0562 |
| Manual example | 0.0928 | 0.0863 | 0.0652 | 0.0574 |

At 20 sensors, the distributed plan covered 88.8% of withheld cells within 3 km. GP nominal 95% intervals covered 80–83% of withheld reference values at that budget, showing overconfidence on this synthetic field. At five sensors, four strategies won at least one of the 36 GP trials. The full export includes MAE, uncertainty, empirical coverage, and RMSE improvement per added sensor. Trial cells and dates share field structure, so these benchmarks are descriptive and give no evidence about physical sensor accuracy. [Benchmark export](public/data/model/benchmark.json)

## Browser performance

Chromium 158 on Ubuntu CI loaded approximately 697 kB of uncompressed inputs and 28 kB of JavaScript. These are medians across five fresh browser contexts per profile, measured against the production build on loopback. The mobile viewport used 4× CPU throttling. Real device and network times will vary.

| Operation | Desktop, 1440 × 900 | Mobile emulation, 390 × 844 |
| --- | ---: | ---: |
| Import and parse model assets | 40.0 ms | 57.7 ms |
| Initialise and compute the 1,826-day replay | 55.2 ms | 114.3 ms |
| Compute a new counterfactual trajectory | 9.3 ms | 27.9 ms |
| Read a cached date frame | 0.03 ms | 0.08 ms |
| Select 20 uncertainty-driven sensor sites | 5.67 ms | 18.13 ms |
| Reconstruct the grid using GP and 20 sensors | 0.60 ms | 1.80 ms |

Run `node tests/model-browser.cjs <site URL>` with Playwright available, or set `FOREST_PLAYWRIGHT` to an external installation path. The browser check needs a built site on HTTP, for example `pnpm preview`. [Validation run](https://github.com/olgaiv39/advent-of-slop-07-seasonal-foliage/actions/runs/51439706333)

## Study window

WGS84 bounds in west, south, east, north order are **18.900, −34.100, 19.150, −33.900**. The centre is **19.025° E, 34.000° S** and the window is about **23.1 × 22.2 km**. It covers the lower and upper Jonkershoek valley and surrounding Boland mountains near Stellenbosch, within Sentinel-2 tile `34HCH`. The analysis window includes a mix of protected and unprotected land uses and includes the published Jonkershoek field site in the lower valley.

Jonkershoek Nature Reserve is a mountain catchment dominated by mountain fynbos. The mapped vegetation includes Kogelberg Sandstone Fynbos, Cape Winelands Shale Fynbos and patches of indigenous forest. The landscape also includes plantations, cropland and other non-fynbos cover. Summers are generally hot and dry, and winters cooler and wetter. Evergreen shrubland can retain greenness despite changes in water stress, and species and functional groups respond differently. [CapeNature reserve guide](https://www.capenature.co.za/uploads/files/Reserves/CapeNature-Jonkershoek-2025.pdf) · [Stellenbosch vegetation map](https://stellenbosch.gov.za/wp-content/uploads/library/2021/Agenda.42nd-Council.2016-06-15.Part-1.pdf#page=98) · [SAEON catchment context](https://fynbos.saeon.ac.za/?p=3183)

## Data and methods

| Source | Native support | Export |
| --- | --- | --- |
| [Sentinel-2 L2A, Earth Search](https://github.com/Element84/earth-search/blob/main/docs/collections/sentinel-2-l2a.md) and [Planetary Computer](https://planetarycomputer.microsoft.com/dataset/sentinel-2-l2a) | B04 10 m, B8A/B11/SCL 20 m, scene acquisitions | Monthly NDVI and NDMI, clear fractions, scene counts and anomalies on a 12 × 12 grid (~1.92 × 1.85 km cells) |
| [ERA5-Land](https://doi.org/10.24381/cds.e2161bac) and [ERA5](https://doi.org/10.24381/cds.adbb2d47) via [Open-Meteo](https://open-meteo.com/en/docs/historical-weather-api) | Hourly, 0.1° and 0.25°, one representative native grid location per model | Daily 2 m temperature and RH and 0–7 cm volumetric soil water from ERA5-Land. ERA5 supplies 10 m wind and precipitation. VPD and elapsed days since rain are derived. |
| [CHIRPS](https://chc.ucsb.edu/data/chirps/) via [ClimateSERV](https://github.com/SERVIR/ClimateSERV/blob/master/docs/api.rst) | 0.05°, daily satellite-and-gauge estimates | Polygon-average daily precipitation for comparison with the ERA5 cell |
| [Copernicus DEM GLO-30](https://registry.opendata.aws/copernicus-dem/) | ~30 m digital surface elevation, imagery collected 2011–2015 | Mean elevation, slope and circular mean downslope aspect on a 32 × 32 grid (~0.72 × 0.69 km cells) |
| [ESA WorldCover 2021 v200](https://esa-worldcover.org/en/data-access) | ~10 m categorical map for 2021 | Fractions of pixels mapped as vegetation, shrubland or cropland on the same static grid |
| [Globe-LFMC 2.0](https://doi.org/10.6084/m9.figshare.25413790) | Dated field samples and published site coordinates | Separate field series and audit for South Africa, the study window and a 75 km regional search |

## Snapshot coverage

The 23 December 2026 acquisition covers 2021–2025. All 1,826 days have ERA5, ERA5-Land and CHIRPS values. Both reanalysis centres are at 19.0° E, 34.0° S, at their different native supports. The ERA5 rain-free count is unknown for the first 14 days. The optical snapshot contains **102 acquisitions** from 25 January 2021 to 20 December 2025. It has data in **57 of 60 months**, with January and November 2022 and June 2023 blank after screening. In the 12 × 12 optical grid, **7,895 of 8,640 cell-months** have both indices. The 32 × 32 elevation and cover grids are complete. Aspect is undefined in 30 cells. [Export manifest](public/data/provenance.json)

| Browser asset | Bytes |
| --- | ---: |
| `daily.json` | 127,494 |
| `chirps.json` | 36,253 |
| `vegetation.json` | 339,579 |
| `terrain.json` | 39,924 |
| `field.json` | 21,758 |
| `provenance.json` | 152,349 |
| **Total** | **717,357** |

### Processing

- **Reflectance and quality.** The pipeline reads spatial windows from public COGs. It applies `DN × scale + offset`, averages red to a common approximately 20 m working grid, and uses nearest-neighbour sampling for the other bands and SCL. NDVI uses `(B8A−B04)/(B8A+B04)`, NDMI `(B8A−B11)/(B8A+B11)`. Only SCL vegetation or bare soil classes are eligible. Cloud, cirrus, shadow and snow get a one-pixel exclusion buffer. Implausible or invalid reflectance is masked. Up to two distinct acquisitions per UTC calendar month pass the 40% window and 30% cell thresholds. Cell medians across the retained scene medians form the monthly values, with empty cells exported as `null`.
- **Catalog and anomalies.** The pipeline prefers Earth Search Collection 1. Where it has gaps, especially in 2022, it uses reprocessed Sentinel-2 scenes from Planetary Computer, reading band-specific bottom-of-atmosphere offsets and quantification from the public SAFE XML. Some legacy Earth Search entries report conflicting offset metadata and were excluded. Temporary public data-access URLs are used only during acquisition. Residual radiometric, terrain-illumination, cloud and sampling biases remain possible. A monthly cell anomaly subtracts the median of that calendar month in the other years, with at least three available references. This short baseline measures departure within the five-year snapshot. [Legacy catalog offset documentation](https://github.com/Element84/earth-search/blob/main/docs/collections/sentinel-2-l2a.md) · [Planetary Computer public access](https://planetarycomputer.microsoft.com/docs/concepts/sas/)
- **Weather.** Daily means use UTC hours with at least 18 valid samples. Daily ERA5 rainfall sums all 24 preceding-hour accumulations ending 01:00 UTC through 00:00 UTC the next day. VPD is the mean of hourly paired temperature and RH estimates in kPa. The 2 mm ERA5 rainfall threshold defines elapsed days since the most recent qualifying day. The count is unknown before the first qualifying day or after a missing rainfall day until the next qualifying day. `valid_hours` carries six per-variable counts. Daily weather and soil moisture are coarse forcing across the window. CHIRPS uses the provider’s calendar dates and polygon average without forcing hourly alignment or blending the two rainfall products.
- **Terrain and cover.** Terrain derivatives are calculated on the approximately 40 m working surface grid with metre-scale spacing before aggregation. Aspect is undefined on flat surfaces and omitted where the directional resultant is weak. Copernicus DEM is a surface model. WorldCover vegetation coverage includes mapped trees, shrubs, grass, crops, herbaceous wetland, mangroves and moss/lichen classes over valid mapped area. Shrubland and crop fractions are exposed separately. These categorical area fractions are static land-cover proxies for 2021.
- **Native support and missingness.** The first spatial row is north and cells are ordered west to east. Grids carry explicit bounds, CRS and approximate metre size. Daily climate cells are independent of these display grids. Cloud-related gaps, insufficient reference years and unsupported field variables remain explicit. NDMI is a unitless reflectance index, soil moisture is volume of soil water per volume of soil, and field LFMC is water mass per dry plant mass. These variables have different meanings and units.

## Ground-truth audit

The reproducer screens the Globe-LFMC 2.0 workbook and retains published coordinates, dated sample values, taxa, sampling protocols and flags for the study window and a **75 km** radius from its centre. That radius is a geographic candidate search for nearby Cape Floristic Region landscapes. It does not imply matching vegetation, comparable sites or independent spatial validation. The field export includes counts by scale, date ranges, missing optional fields, rejection reasons and temporal overlap. Ancillary weather columns from the workbook are excluded. LFMC is measured by weighing fresh plant material and reweighing it after drying, as `(fresh − dry) / dry × 100%`. [Globe-LFMC methods](https://doi.org/10.1038/s41597-024-03159-6)

Other sources checked include a well-described [South Outeniqua fynbos field study](https://doi.org/10.1080/0035919X.2025.2593239) already included in Globe-LFMC, [BioSCape foliar traits](https://daac.ornl.gov/BIOSCAPE/guides/BioSCape_foliar_trait_spec_V2.html) from 2010–2014, and [2023 BioSCape vegetation plots](https://daac.ornl.gov/BIOSCAPE/guides/BioSCape_VegPlots_Cover.html) describing live and dead *cover*. The archive supplies 51 historical site-level means from Jonkershoek (13 December 2016 to 5 March 2018), including mixed ericoid and proteoid shrubs, graminoids and some alien woody plants. The published protocol records lab fresh weighing and oven drying for 48 h at 60 °C. Daily sample timestamps are absent. None of the samples overlap 2021–2025, and no suitable in-window dead-fuel-moisture series was verified. The historical observations support context for relative vegetation and moisture proxies. Phase 1 provides no calibrated fuel-moisture inference or wildfire forecast.

The screened workbook has 950 South African records at 57 sites. Its isolation flags identify 28 national records, leaving 922 non-isolated records. The Jonkershoek subset contains four flagged and **47 non-isolated means** at one site, with no additional site found in the 75 km radius. Taxa, protocols and flags accompany each observation. The workbook’s broad IGBP land-cover label is retained as source metadata. [Field audit](public/data/field.json)

[MODIS vegetation indices](https://modis.gsfc.nasa.gov/data/dataprod/mod13.php), [Sentinel-1 GRD](https://documentation.dataspace.copernicus.eu/Data/SentinelMissions/Sentinel1.html), [SMAP enhanced radiometer soil moisture](https://nsidc.org/data/spl3smp_e), and [MCD64A1 burned area](https://ladsweb.modaps.eosdis.nasa.gov/missions-and-measurements/science-domain/burned-area) were checked as candidates. Sentinel-2 provides the optical index pair at finer native support than MODIS. Radar requires separate calibration and terrain handling, SMAP adds coarse coverage, and burned-area context is outside the present variables.

## Licences and attribution

- Contains modified Copernicus Sentinel data (2021–2025), via Earth Search. [Copernicus Sentinel licence](https://cds.climate.copernicus.eu/licences/ec-sentinel)
- Weather exports adapt Copernicus Climate Change Service ERA5 and ERA5-Land via Open-Meteo under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). [Open-Meteo licence](https://open-meteo.com/en/license)
- Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium. [WorldCover CC BY 4.0 terms](https://esa-worldcover.org/en/data-access) · [Zanaga et al., WorldCover 2021 v200](https://doi.org/10.5281/zenodo.7254221)
- Produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved. The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30. [GLO-30 licence](https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf)
- CHIRPS v2 is in the public domain. [Climate Hazards Center data and terms](https://chc.ucsb.edu/data/chirps/) · [Funk et al., 2015](https://doi.org/10.1038/sdata.2015.66)
- Globe-LFMC 2.0 is released under [CC0](https://creativecommons.org/publicdomain/zero/1.0/). [Original workbook and metadata](https://doi.org/10.6084/m9.figshare.25413790)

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

Built with OpenAI Codex (GPT-6) on the official Advent template. Validation uses Python `unittest` and the template’s TypeScript/Vite build. Model token totals were unavailable.

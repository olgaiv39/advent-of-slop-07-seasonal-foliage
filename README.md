# The Forest Before the Fire

Phase 1 is the environmental data foundation for [Day 7 of Advent of AI Slop](https://advent-of-slop.quesma.com/day/7/). The static exports describe vegetation seasonality, terrain and environmental conditions around Jonkershoek, South Africa. [Phase 2 handoff](PHASE-2.md) describes how to use them in a simulation.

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
diff -r public/data /tmp/forest-reproduced
pnpm install --frozen-lockfile
pnpm build
```

Run `python -m pipeline build --include-chirps` for a fresh catalog selection with CHIRPS. The released manifest pins scene assets and records accepted and rejected candidates, the period, exact request URLs, field workbook checksum, export sizes and checksums, units and evidence types. A clean rebuild needs internet and can take several minutes. A warm cache avoids downloading the workbook and raster windows again. Reprocessed or retired upstream assets can change clean rebuilds, and locked export checks flag drift. `python -m pipeline verify` works offline on the shipped files.

Built with OpenAI Codex (GPT-6) on the official Advent template. Validation uses Python `unittest` and the template’s TypeScript/Vite build. Model token totals were unavailable.

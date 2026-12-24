# Plant growth, artwork and interactive controls

[The Forest Before the Fire](../README.md)

## The living landscape

**Observe** opens onto a growing, evergreen mountain fynbos landscape. The calendar follows Southern Hemisphere seasons. The timeline can run, pause or jump to any day from 2021 through 2025. Individual plants grow from fixed points on the illustrated terrain, with textured flower heads, foliage and seasonal seed heads. The field lens presents a single portrait of common sugarbush, Plukenet’s heath or horsetail restio with expandable habitat, seasonal and occurrence notes, while keeping the surrounding landscape visible. Settings offer an opt-in wind and rain soundscape, volume, and a reduced-effects option. The scene can be photographed as a 2400 × 1500 PNG postcard.

**Beneath the Green** displays eight environmental layers on the study grid. Weather layers show one shared regional value and identify each source’s spatial support. The January 2024 example pairs a daily simulated moisture decline with stable available monthly greenness. Side-by-side views use the same date, grid and scale for the historical replay and selected counterfactual. Cell history plots daily simulated moisture and separate monthly NDVI and NDMI observations, including gaps. It supports pointer, touch and keyboard inspection and an expanded view. A terrain toggle reveals labelled contours at 200 m intervals, interpolated from the 32 × 32 elevation context grid.

**Place the Sensors** lets visitors place, remove and move virtual instruments. Manual and automatic layouts compare on common withheld cells at equal sensor counts, using the same date, scenario, budget, reconstruction method and synthetic seed. The current trial shows RMSE, MAE, coverage and GP spread. A separate chart presents the existing aggregate trials across all sensor budgets. It supports budgets of 1, 3, 5, 10 and 20, both GP and IDW reconstruction, and a downloadable 1600 × 1100 PNG report. Date, scenario, sensors and preferences stay in local browser storage.

### Artwork and interpretation

The valley plate uses offline terrain geometry with registered illustrative sandstone, fynbos and sky materials. The Geographic Lens aligns the horizon to the plate and shows the camera and centre-line cross-section. The transparent Field Lens portraits and parts atlas reuse the original ImageGen assets. Canvas layers add articulated growth, haze and weather effects. [Terrain reconstruction](terrain-reconstruction.md) · [Species and habitat evidence](botany.md) · [Visual methodology](visual-methodology.md)

The browser regression suites live in `tests/experience-browser.cjs` and `tests/refinement-browser.cjs`. Build the site, serve it over HTTP and pass its URL to `node tests/experience-browser.cjs <site URL>` with Playwright available. `FOREST_CAPTURE=1` saves browser captures and tests the image exports.

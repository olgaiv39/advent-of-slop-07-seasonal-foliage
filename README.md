# The Forest Before the Fire

An interactive mountain fynbos landscape for [Day 7 of Advent of AI Slop](https://advent-of-slop.quesma.com/day/7/). It follows the seasons in Jonkershoek, South Africa, using environmental data from 2021–2025. [Open the landscape](https://olgaiv39.github.io/advent-of-slop-07-seasonal-foliage/) · [Opening preview](public/preview.png) · [Scientific browser API](docs/simulation-api.md)

## Two-minute demo

Open **Geographic Lens** to compare the illustrated valley with the DEM-derived horizon and see where the camera sits.

**Can vegetation stay green while the model dries out?** Open **Beneath the Green** and select the January 2024 example. From 5 to 26 January the available monthly mean NDVI stays at 0.523 while the daily simulated moisture index drops from 0.214 to 0.148. Expand a cell history to see how often the satellite actually supplied an observation. A flat monthly value cannot establish what happened on each intervening day.

**What happens when sensors go silent?** Open **Place the Sensors → Explore experiments**. Try the outage, budget and uncertainty demonstrations, then copy a versioned link to reproduce your trial. [Guided demonstrations](https://olgaiv39.github.io/advent-of-slop-07-seasonal-foliage/#experiments) · [Experiment guide](docs/experiments.md)

The moisture index is dimensionless. The sensors and withheld values are synthetic. This experiment explores sampling choices and does not provide operational fire forecasts.

## What the data support

The replay covers 2021–2025. The Jonkershoek field samples date from 2016–2018. The exploratory regression uses those earlier observations separately and does not drive the landscape.

## Documentation

- [Jonkershoek geography](docs/geography.md) · [Terrain reconstruction](docs/terrain-reconstruction.md)
- [Botanical evidence](docs/botany.md) · [Visual methodology](docs/visual-methodology.md) · [Interactive controls](docs/landscape.md)
- [Field matching, moisture model and sensor experiments](docs/models.md)
- [Browser benchmarks and test conditions](docs/performance.md)
- [Data sources, spatial coverage, field audit and licences](docs/data.md)
- [Pipeline setup, reproducibility checks and validation](docs/reproduction.md)

## How it was made

Built with OpenAI Codex (GPT-6) on the official Advent template. Validation uses Python `unittest` and the template’s TypeScript/Vite build. Model token totals were unavailable.

## Docker

Run `docker compose up --build` to serve the production build locally. See the [Docker guide](docs/docker.md) for the port, development and validation commands.

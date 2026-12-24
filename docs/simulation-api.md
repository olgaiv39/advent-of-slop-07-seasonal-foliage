# Scientific browser API

The scientific model provides native ES modules and TypeScript declarations at `dist/model/` after `pnpm build`. Vite application code can import `./model/index.js` from within `src/`. A page served from the built site's root can import `./model/index.js` directly. The loader's defaults resolve the data relative to the emitted module. Inside a Vite bundle, pass a base URL explicitly to account for the bundler's asset path.

```ts
import { loadModelAssets, createSimulation, createSensorExperiment } from './model/index.js';

const base = new URL('./data/', document.baseURI);
const { assets, coefficients } = await loadModelAssets(base);
const simulation = createSimulation(assets, coefficients);

const frame = simulation.at('2023-07-15');
const comparison = simulation.compare(frame.date, 'extended-dry');
const experiment = createSensorExperiment(frame, coefficients.sensor, 17011, 5);
experiment.place(72);
const reconstruction = experiment.reconstruct('gp');
const metrics = experiment.evaluate('gp');
```

| Request | API |
| --- | --- |
| Date picker and geography | `simulation.dates`, `simulation.grid`, `simulation.topography()` |
| Forcing and native support | `frame.environment`, `simulation.climateSupport()` |
| Vegetation controls | `growthPotential`, `responseDays`, `seasonFactor`, `vegetationCover`, `coverAvailable`, `ndvi` |
| Moisture and observation gaps | `moisture`, `uncertainty`, `ndmi`, `opticalObservationMonths`, `opticalAgeDays` |
| Counterfactuals | `at(date, scenario)`, `compare(date, scenario)`, `setScenario(scenario)`, `reset()` |
| Sensor editing | `place(cell)`, `remove(cell)`, `setBudget(budget)`, `readings()`, `reset()` |
| Placement suggestions | `suggest(strategy, placementSeed?)`, `autoPlace(strategy, placementSeed?)` |
| Reconstruction and metrics | `reconstruct('idw' or 'gp')`, `evaluate('idw' or 'gp')` |

- Grid arrays are flat, with the first row at the north and columns increasing east. Cell IDs are zero-based, from 0 to 143. `NaN` marks unavailable optical, cover and terrain inputs, `null` marks missing environmental values, and age 65,535 marks an absent optical constraint. The age starts when the monthly composite becomes usable.
- Use `growthPotential` and visible `ndvi` for illustrative growth. Colour moisture separately and label it **simulated moisture state**. Its uncertainty is a heuristic index. Expose coarse native support when displaying weather and shallow soil water. The source field observations in `field.json` are dated percent dry mass and separate from the simulation.
- Scenario IDs are `historical`, `extended-dry`, `delayed-rain`, `wet-season` and `higher-drying`. All frames are simulated, and `frame.counterfactual` indicates that a branch has diverged. The historical weather fields remain available alongside the actual forcing used in the step.
- Sensor budgets are 1, 3, 5, 10 and 20. `autoPlace` replaces the current layout. Create a fresh experiment when its date, scenario or seed changes and persist these inputs plus cell IDs to replay. Highlight that reconstruction uncertainty describes the synthetic exercise, and IDW returns `null` for uncertainty. Live scoring excludes active sensor cells and gives aggregate errors only. The experiment keeps the synthetic reference outside the placement and reconstruction functions. Browser code is inspectable, so this is experimental isolation.
- Load assets once on mode entry. The first request builds the historical trajectory, and the engine caches it plus the most recent counterfactual. Calculate a date frame on date or scenario changes, not on animation ticks. For a live slider, avoid repeated scenario rebuilds while dragging. Reconstruct only when sensor placements change. The full statistical benchmark is precomputed in `data/model/benchmark.json`.

The application computes daily simulation frames when date or scenario changes. Its separate animation clock interpolates the growth response of individually seeded plants. The environment workspace plots historical NDVI and NDMI as discrete monthly compositing records on the date they become available. Missing cell-months remain explicit. Scientific terrain context comes from the 32 × 32 elevation and land-cover grid. The opening and Geographic Lens use a separate [visual reconstruction](terrain-reconstruction.md). All model and sensor interactions use the 12 × 12 grid. The study data manifest describes original support, units, provenance and checksums. [Data manifest](../public/data/provenance.json)

Regional field observations provide ecological context. Independent paired gravimetric measurements and site/year-blocked evaluation would be needed to validate a live-fuel-moisture estimator. Dead-fuel response would require its own observations and state.

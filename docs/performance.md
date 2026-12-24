# Browser benchmarks and test conditions

[The Forest Before the Fire](../README.md)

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

## Research workloads

The research workspace loads on demand. A worker runs repeated budgets, interval calibration and sensitivity studies, with progress and termination on cancellation. Completed results are cached for up to eight exact configurations. Failure inputs use a 160 ms debounce. The ordinary pair uses the existing 144-cell grid and at most 20 observations.

CPU-only Node.js 18.13.0 on Darwin 21.6.0 (Intel Core i7-6820HQ at 2.70 GHz, 8 logical CPUs), using the released assets and a warm simulation instance. Times cover model computation and exclude browser rendering, worker start and data loading.

| Operation | Runs | Median | Range |
| --- | ---: | ---: | ---: |
| Paired reliability including validation | 11 | 5.6 ms | 3.9–31.8 ms |
| 8 seeds × 4 strategies × 6 budgets | 5 | 586 ms | 567–649 ms |
| Calibration and held-out diagnostics | 5 | 348 ms | 288–354 ms |
| 10 one-at-a-time endpoints and 12 joint draws | 5 | 1129 ms | 1007–1316 ms |

## Geographic fidelity

Terrain geometry and material shading run offline. The opening loads a 66,272-byte WebP, replacing the 443,068-byte original panorama. The Geographic Lens optionally loads a 7,434-byte overview and a 4,823-byte terrain profile. Those three assets total 78,529 bytes. The browser reuses the decoded plate, caches individual small-plant drawings, caps canvas pixel density and pauses the animation in background tabs. Geographic Lens uses precomputed geometry and performs only a visual opacity change when the comparison slider moves.

The target is about 30 fps on desktop and a responsive phone-sized view. Chromium 158 on Ubuntu CI measured **30 fps** at 1440 × 900 on the deployed baseline and the Phase 4 build (63 canvas frames in each 2.1 s sample). The refined scene also delivered 105 frames in 3.50 s in the separate cadence test. Physical Intel MacBook browser frame rates and phone measurements remain unverified.

Model browser medians from five fresh contexts on the same runner are below. The deployed baseline loaded over GitHub Pages and the Phase 4 build loaded over loopback HTTP. Initial fetch timings are sensitive to that difference. Model calculations use the same scientific source and data. [Phase 4 comparison run](https://github.com/olgaiv39/advent-of-slop-07-seasonal-foliage/actions/runs/51628468736)

| Operation | Baseline desktop | Phase 4 desktop | Baseline 4× mobile | Phase 4 4× mobile |
| --- | ---: | ---: | ---: | ---: |
| Import and parse model assets | 102.7 ms | 32.8 ms | 165.8 ms | 136.7 ms |
| Initialise replay | 34.5 ms | 35.7 ms | 94.2 ms | 88.4 ms |
| Generate counterfactual | 7.0 ms | 6.3 ms | 27.0 ms | 25.5 ms |
| Plan 20 uncertainty-driven sites | 4.07 ms | 4.13 ms | 15.90 ms | 15.13 ms |
| Reconstruct with GP and 20 sensors | 0.42 ms | 0.42 ms | 1.60 ms | 1.58 ms |

## Phase 4.1 visual delivery

The 1584 × 990 desktop WebP is 581,190 bytes. The 960 × 600 phone WebP is 179,106 bytes. The opening requests one responsive plate. A phone requests the desktop plate on demand for the full-size postcard. The geographic profile and overview retain their Phase 4 byte sizes. The application stores no runtime depth buffer for background artwork. All material registration, relief shading and detail are baked into the two WebPs, with the original Canvas 2D growth animation layered above them.

Chromium CI measured 105 rendered frames in 3.50 seconds at both 1440 × 900 and 390 × 844 during normal playback, or approximately 30 fps. The latter was an unthrottled phone viewport. In the separate model benchmark, median replay initialisation was 47.3 ms on desktop and 116.2 ms with 4× CPU throttling. These are runner measurements. Physical Intel MacBook and phone timings remain unmeasured. [Phase 4.1 validation and visual comparisons](https://github.com/olgaiv39/advent-of-slop-07-seasonal-foliage/actions/runs/51635056482)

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

The target is about 30 fps on desktop and a responsive phone-sized view. The Chrome CI viewport runs use Ubuntu and software-compatible Canvas 2D. Physical Intel MacBook browser frame rates and phone measurements remain unverified.

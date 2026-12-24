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

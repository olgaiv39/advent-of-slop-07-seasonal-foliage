# GP uncertainty and held-out calibration

[Methods](models.md) · [Reproduce a trial](experiments.md)

The original aggregate benchmark found **80–83% empirical coverage** for nominal 95% intervals at 20 sensors. This concerns the spatial GP posterior standard deviation for the synthetic latent proxy. The heuristic model uncertainty in Beneath the Green is a different quantity, and IDW supplies no predictive intervals.

The calibration fits one scalar per budget, using the empirical 95th percentile of |error| / posterior standard deviation divided by 1.96. Raw intervals use GP mean ± z × SD, with no bound clipping. Corrected intervals multiply all normal widths by the fitted scalar. The application preserves original predictions and both interval results. The fit uses 15 February and 10 September 2023 with four synthetic seeds per date. Evaluation uses 26 January 2024 and 15 February 2025 with four distinct seeds per date. No fit errors enter the evaluation summary. Whole dates and seed groups differ, but spatial cells within a trial are correlated and the same simulation assumptions generate both sets.

At 95% nominal coverage the distributed-layout demonstration, with seed 17011, measured:

| Sensors | Raw coverage | Rescaled coverage | Raw mean width | Rescaled width |
| --- | ---: | ---: | ---: | ---: |
| 1 | 96.5% | 91.0% | 0.3735 | 0.3177 |
| 3 | 96.6% | 91.8% | 0.3559 | 0.3050 |
| 5 | 96.0% | 91.8% | 0.3383 | 0.2970 |
| 10 | 94.2% | 96.2% | 0.2543 | 0.2875 |
| 15 | 91.2% | 98.6% | 0.1827 | 0.2719 |
| 20 | 84.0% | 97.2% | 0.1453 | 0.2407 |

The scalar brings 20-sensor coverage closer to nominal in this limited holdout, mostly by widening intervals. It worsens closeness at several other budgets. The test does not show general calibration or any field transfer. The app also shows coverage at 50%, 80% and 90%, a signed-residual histogram and MAE by predicted-spread quartile. These are descriptive curves and comparisons, with no confidence intervals based on independent cells.

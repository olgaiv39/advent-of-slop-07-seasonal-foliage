# Sensor reliability and placement

[Methods](models.md) · [Reproduce a trial](experiments.md)

The original engine constructs a dimensionless, spatially correlated synthetic reference and nominal noisy readings from a seeded weather-driven prior. GP and IDW reconstruct deviations from the same public prior. Reconstruction receives the available readings only. Placement receives geometry, public uncertainty and covariance coefficients. It never receives reference values, residuals or withheld measurements.

Individual outages remove selected readings. A regional outage removes all readings in one quadrant. Cluster dropout applies inside the specified kilometre radius of a chosen cell centre. Random dropout and cluster loss use separate seeded per-cell draws. Available stale observations use the earlier synthetic moisture state with the same seeded spatial texture. The user can exclude them. An earlier date outside the archive produces no reading. Bias and independent additional Gaussian noise act on available readings before clipping to the proxy range [0, 1]. Reconstruction retains its nominal noise assumptions so degraded measurement quality can be studied.

Both arms score the exact same configured cells, excluding *every* installed site, including failed sites. Signed error is prediction minus synthetic reference. RMSE prioritises larger errors, MAE weights all absolute errors equally, and maximum absolute error shows the worst cell. A relative change is (degraded RMSE − baseline RMSE) / baseline RMSE. A completely unavailable arm has zero cells scored and no estimated map, error or coverage. The evaluation cohort itself does not change.

## Cluster guide result

On 26 January 2024 with seed 17011, the cluster removes 2 of 15 distributed observations. The same 129 cells are withheld.

| Metric | Baseline | Cluster outage |
| --- | ---: | ---: |
| Active observations | 15 | 13 |
| RMSE | 0.06764 | 0.06628 |
| MAE | 0.05482 | 0.05294 |
| Mean signed error | −0.01063 | −0.00127 |
| Maximum absolute error | 0.17811 | 0.17926 |
| Mean GP spread | 0.04802 | 0.05768 |
| Nominal 95% empirical coverage | 80.6% | 85.3% |

Removing observations increases mean spread here, while RMSE falls 2.0% in this specific realisation. It also worsens the largest absolute error. Removing noisy readings can improve a particular trial. The trial does not establish a general benefit or harm from an outage.

## Budget study

Eight deterministic seeds run at the selected date and scenario. For a seed, each strategy proposes a nested 20-site plan, then budgets use its prefix. Evaluation excludes the union of **all** proposed locations for that seed, so every strategy and budget is paired on the same cells. Random placement uses a seeded shuffle. Distributed uses existing maximin spacing. Prior variance chooses the highest marginal posterior variance from the public, spatially varying prior. Greedy variance reduction chooses the site that maximises the reduction in the *sum* of posterior variances, then applies a rank-one covariance update. The existing model has a terrain-informed moisture prior. The new comparison does not imply a separately validated terrain siting rule.

Expected error is the mean of per-seed RMSEs, with population SD as the displayed spread. Marginal gain divides the mean RMSE difference by the change in sensor count. Relative reduction uses random placement at the same budget and method. The robustness pass removes each sensor with probability 0.30. Zero-active runs remain in the denominator of supported-run counts and are excluded from dropout RMSE. The January greedy GP comparison measures:

| Installed | Mean RMSE | Seed SD | Dropout mean RMSE | Dropout runs scored |
| --- | ---: | ---: | ---: | ---: |
| 1 | 0.08252 | 0.01278 | 0.08873 | 5 / 8 |
| 3 | 0.07865 | 0.01314 | 0.08319 | 7 / 8 |
| 5 | 0.06891 | 0.01390 | 0.07596 | 8 / 8 |
| 10 | 0.06062 | 0.00908 | 0.06658 | 8 / 8 |
| 15 | 0.05661 | 0.00581 | 0.06380 | 8 / 8 |
| 20 | 0.05585 | 0.00749 | 0.05946 | 8 / 8 |

These synthetic descriptive summaries give no monotonic guarantee or field deployment recommendation. Results depend on date, seed, method and placement. The older aggregate benchmark remains available separately.

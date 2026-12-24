# Sensitivity to model and observation assumptions

[Methods](models.md) · [Reproduce a trial](experiments.md)

One-at-a-time trials change the existing rainfall replenishment gain, VPD-driven loss coefficient and NDMI constraint strength to 0.75× and 1.25× their reference values. The gain multiplies the saturating rain pulse, the loss coefficient multiplies daily VPD, and the optical coefficient controls weight on available composites. These are illustrative perturbations of model coefficients, not shifts in historical rainfall or a controlled field intervention. Additional observation noise spans 0–0.08 proxy SD, and random dropout spans 0–0.50 probability. Other failure settings are cleared so these effects can be compared on the same sites and cohort.

For each endpoint the app recalculates the date's area-mean moisture and the withheld RMSE. The ranked chart uses the absolute difference between the two RMSE endpoints, with separate spans for area-mean moisture. A joint experiment draws all five parameters independently from uniform distributions over the same ranges, using the draft seed and 12 draws. These are stress-test distributions, not fitted physical probabilities or global sensitivity indices.

On 26 January 2024 with the reliability guide’s layout and seed, VPD loss and rainfall replenishment created the largest area-mean moisture spans (0.0326 and 0.0290). Additional observation noise and dropout produced larger RMSE spans (0.0071 and 0.0061) than the coefficient perturbations (below 0.0001 each in this trial). A different date or scenario may change the ranking. The perturbations change the prior and the synthetic target together, so small RMSE effects can coexist with a substantial shift in the simulated state.

The app neither identifies causal environmental drivers nor validates environmental processes using these synthetic results.

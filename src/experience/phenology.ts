// Creative seasonal envelopes, independent of observed phenological timing.
export function seasonalPalette(dayOfYear: number) {
  const winter = .5 + .5*Math.cos((dayOfYear - 201)*2*Math.PI/365.2425);
  const summer = 1 - winter;
  return {winter, summer};
}

export function seasonalGrowth(dayOfYear: number, phase: number) {
  const cycle = (peak: number, spread: number) =>
    .5 + .5*Math.cos((dayOfYear - peak - (phase-.5)*spread)*2*Math.PI/365.2425);
  return {
    sugarbush: cycle(177, 108)**3.4,
    heath: cycle(285, 58)**3.9,
    renewal: cycle(237, 36),
    restioHeads: cycle(57, 55),
  };
}

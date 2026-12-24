import type { Layer } from './copy.js';

const optical = '10 m red and 20 m NIR/SWIR/mask inputs → ~1.9 × 1.85 km cells. Monthly composites. Cloud-screened gaps stay blank in the observation history; the map can show the latest available composite.';
export const layerMetadata: Record<Layer, string> = {
  ndvi: 'Sentinel-2 L2A · derived reflectance index, dimensionless. '+optical+' Scene counts and clear fractions vary.',
  ndmi: 'Sentinel-2 L2A · derived reflectance index, dimensionless. '+optical+' NDMI responds to vegetation and background conditions.',
  optics: 'Days since the latest usable Sentinel-2 composite became available. Updates daily on the 12 × 12 grid. Cells without an available composite are blank.',
  moisture: 'Daily simulation · dimensionless · 12 × 12 cells. The model combines regional weather with optical constraints, static covariates and seeded spatial variation. The model continues through optical gaps. The state is uncalibrated against contemporaneous field observations.',
  rain: 'ERA5 reanalysis · 0.25° · hourly accumulations summed daily in mm. One native cell drives the region. Synthetic rainfall changes apply in counterfactuals. Forcing gaps and substitutions are listed in the data documentation.',
  vpd: 'ERA5-Land reanalysis · 0.1° · kPa. Daily mean of paired hourly temperature and humidity. One native cell drives the region. Counterfactuals can modify the historical forcing.',
  soil: 'ERA5-Land reanalysis · 0.1° · daily volumetric mean for the 0–7 cm layer. One regional value is shared across cells and scenarios. The released daily series is complete.',
  uncertainty: 'Daily heuristic index · dimensionless · 12 × 12 cells. It reflects optical gaps, age and quality. This differs from the GP posterior spread reported in the synthetic sensor experiment.',
};

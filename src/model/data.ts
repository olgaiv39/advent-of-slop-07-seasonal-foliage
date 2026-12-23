export type NullableVector = readonly (number | null)[];
export type Bounds = readonly [west:number, south:number, east:number, north:number];
export type Grid = { bounds:Bounds; crs:string; shape_rows_cols:readonly [number,number] };
export type DailyRow = readonly [date:string, temperature:number|null, relativeHumidity:number|null,
  wind:number|null, precipitation:number|null, soilWater:number|null, vpd:number|null, daysSinceRain:number|null,
  validHours:readonly number[]];
export type OpticalRow = { month:string; scene_ids:readonly string[]; ndvi:NullableVector; ndmi:NullableVector;
  valid_scene_count:readonly number[]; max_clear_fraction:readonly number[] };
export type Terrain = { grid:Grid; elevation_m:NullableVector; slope_deg:NullableVector; aspect_deg:NullableVector;
  vegetation_cover_2021:NullableVector; shrubland_cover_2021:NullableVector };
export type EnvironmentalAssets = {
  daily:{rows:readonly DailyRow[]; time_zone:string; grid_centres_lon_lat:Record<string,readonly number[]>};
  vegetation:{grid:Grid; rows:readonly OpticalRow[]}; terrain:Terrain;
  chirps:{rows:readonly (readonly [string,number|null])[]};
  provenance:{study:{start:string; end:string; bounds:Bounds}; sentinel_scenes:readonly {id:string; date:string}[]};
};
export type ScenarioId = 'historical'|'extended-dry'|'delayed-rain'|'wet-season'|'higher-drying';
export type Scenario = {start:string; end:string; multiplier:number}|{start:string; end:string; delayDays:number};
export type MoistureCoefficients = {
  initial:number; initialUncertainty:number; seed:number; minimum:number; rainScaleMm:number; rainGain:number;
  slopeRunoffPerDegree:number; soilDry:number; soilWet:number; soilCoupling:number; vpdInfluence:number; lossPerDay:number;
  maxLossFraction:number; elevationSensitivity:number; northExposureSensitivity:number; localVariation:number;
  winterPeakDay:number; seasonalResponse:number; responseDaysOpen:number; responseDaysCovered:number;
  defaultCover:number; landCoverAvailableFrom:string; ndmiLow:number; ndmiHigh:number; opticalStrength:number;
  singleSceneWeight:number; gapGrowthPerDay:number; missingForcingPenalty:number; uncertaintyFloor:number; uncertaintyCeiling:number;
};
export type SensorCoefficients = {lengthKm:number; priorStd:number; uncertaintyScale:number; measurementStd:number;
  referenceBroadKm:number; referenceLocalKm:number; referenceBroadStd:number; referenceLocalStd:number;
  coverageDistanceKm:number; idwPower:number; fourierFeatures:number};
export type Coefficients = {schemaVersion:1; origin:'synthetic_simulation_parameter'; moisture:MoistureCoefficients;
  scenarios:Record<Exclude<ScenarioId,'historical'>,Scenario>; sensor:SensorCoefficients};

export const DAY_MS = 86_400_000;
export const clamp = (x:number,lo=0,hi=1) => Math.max(lo,Math.min(hi,x));
export const dayTime = (date:string) => Date.parse(`${date}T00:00:00Z`);

export async function loadModelAssets(base = new URL('../data/',import.meta.url),
  request:typeof fetch = globalThis.fetch):Promise<{assets:EnvironmentalAssets; coefficients:Coefficients}> {
  const load = async <T>(name:string):Promise<T> => {
    const r=await request(new URL(name,base));
    if(!r.ok) throw new Error(`Could not load ${name}: ${r.status}`);
    return await r.json() as T;
  };
  const [daily,vegetation,terrain,chirps,provenance,coefficients]=await Promise.all([
    load<EnvironmentalAssets['daily']>('daily.json'),load<EnvironmentalAssets['vegetation']>('vegetation.json'),
    load<Terrain>('terrain.json'),load<EnvironmentalAssets['chirps']>('chirps.json'),
    load<EnvironmentalAssets['provenance']>('provenance.json'),load<Coefficients>('model/coefficients.json'),
  ]);
  return {assets:{daily,vegetation,terrain,chirps,provenance},coefficients};
}

import type { Frame, ScenarioId } from '../model/index.js';

export const title = 'The Forest Before the Fire';
export const location = 'Jonkershoek, Western Cape, South Africa';
export const modes = { observe:'Observe', beneath:'Beneath the Green', sensors:'Place the Sensors' } as const;
export type Mode = keyof typeof modes;
export const copy = {
  subtitle:'A living landscape of the Western Cape',
  opening:'A landscape can still look green while it quietly dries.',
  beneath:'What can’t you see?',
  sensorQuestion:'If you could only measure five places, where would you put your sensors?',
  terrain:'Jonkershoek study window',
  period:'2021–2025',
  inside:'Inside the Model',
  restart:'Restart at the opening date',
  loading:'Preparing the landscape…',
  loadError:'The landscape data could not be loaded.',
  fieldLens:'Field lens',
  closeLens:'Close field lens',
  postcard:'Download postcard',
  report:'Download experiment report',
  fullscreen:'Fullscreen',
  leaveFullscreen:'Leave fullscreen',
  hide:'Hide interface',
  show:'Show interface',
  sound:'Sound',
  reduced:'Low effects',
  region:'Regional forcing · a single model cell represents the study window.',
  plate:'Illustrative view of Jonkershoek',
  sensorScope:'Synthetic readings and reference field. Results assess this layout in this experiment.',
  comparisonScope:'Historical monthly optical constraints stop when a scenario diverges. Historical soil water remains a shared forcing.',
  january:'January 2024 · greenness and moisture',
  januaryHelp:'Compare 5 and 26 January. Area-mean available NDVI stays at 0.523. The daily simulated moisture state falls from 0.214 to 0.148.',
  monthHelp:'Optical estimates are monthly composites, available after month-end. Moisture is simulated daily.',
  sensorLimit:'The GP reports model-based spread. In the 20-sensor benchmark, nominal 95% intervals covered about 80–83% of withheld values.',
} as const;

export const scenarioNames: Record<ScenarioId,string> = {
  historical:'Historical replay', 'extended-dry':'Extended dry period', 'delayed-rain':'Delayed seasonal rainfall',
  'wet-season':'Unusually wet season', 'higher-drying':'Increased atmospheric drying',
};
export const seasonNames = ['Summer','Autumn','Winter','Spring'];
export const layerInfo = {
  ndvi:{name:'Greenness · NDVI',unit:'index',min:0,max:0.85,palette:'green',origin:'Sentinel-2 surface reflectance · monthly',regional:false},
  ndmi:{name:'NDMI',unit:'index',min:-0.22,max:0.66,palette:'water',origin:'Sentinel-2 surface reflectance · monthly',regional:false},
  moisture:{name:'Simulated moisture state',unit:'unitless',min:0.04,max:1,palette:'water',origin:'Daily simulation · dimensionless vegetation state',regional:false},
  rain:{name:'Rainfall',unit:'mm/day',min:0,max:30,palette:'water',origin:'ERA5 · 0.25° · daily forcing',regional:true},
  vpd:{name:'Vapour pressure deficit',unit:'kPa',min:0,max:3,palette:'warm',origin:'Derived from ERA5-Land temperature and humidity · 0.1°',regional:true},
  soil:{name:'Shallow soil water',unit:'m³/m³',min:0.1,max:0.4,palette:'water',origin:'ERA5-Land · 0–7 cm layer · 0.1°',regional:true},
  optics:{name:'Optical observation age',unit:'days',min:0,max:120,palette:'warm',origin:'Time since the latest usable monthly composite became available',regional:false},
  uncertainty:{name:'Model uncertainty',unit:'index',min:0.07,max:0.48,palette:'uncertainty',origin:'Heuristic gap and quality index · daily',regional:false},
} as const;
export type Layer = keyof typeof layerInfo;
export function layerValues(frame:Frame,layer:Layer):ArrayLike<number> {
  const size=frame.moisture.length;
  switch(layer) {
    case 'rain': return new Float32Array(size).fill(frame.environment.forcingPrecipitationMm??NaN);
    case 'vpd': return new Float32Array(size).fill(frame.environment.forcingVpdKpa??NaN);
    case 'soil': return new Float32Array(size).fill(frame.environment.shallowSoilWater??NaN);
    case 'optics': return Float32Array.from(frame.opticalAgeDays,n=>n===65535?NaN:n);
    default: return frame[layer];
  }
}

export const species = [
  {name:'Sugarbush',scientific:'Protea repens',asset:'sugarbush',detail:'Leathery leaves stay on the shrub through the dry season. A flower head holds many small flowers inside its coloured bracts.',source:'https://pza.sanbi.org/protea-repens'},
  {name:'Plukenet’s heath',scientific:'Erica plukenetii',asset:'heath',detail:'Needle-like leaves and tubular flowers give this heath its fine texture. Flowering can be sporadic; the scene illustrates one possible flush.',source:'https://pza.sanbi.org/erica-plukenetii'},
  {name:'Horsetail restio',scientific:'Elegia capensis',asset:'restio',detail:'Feathery whorls mark each joint of the culm. Brown sheaths protect new growth and the small flowers are easy to miss.',source:'https://pza.sanbi.org/elegia-capensis'},
] as const;

export const strategies = {manual:'Manual',random:'Random',distributed:'Spatially distributed',uncertainty:'Uncertainty-driven'} as const;
export const methods = {gp:'Gaussian process',idw:'Inverse distance weighting'} as const;
export const methodShort = {gp:'GP',idw:'IDW'} as const;
export const sources = [
  ['Jonkershoek Nature Reserve · CapeNature','https://www.capenature.co.za/reserves/jonkershoek-nature-reserve'],
  ['Sentinel-2 L2A · Earth Search','https://github.com/Element84/earth-search/blob/main/docs/collections/sentinel-2-l2a.md'],
  ['ERA5 and ERA5-Land via Open-Meteo','https://open-meteo.com/en/docs/historical-weather-api'],
  ['CHIRPS precipitation','https://chc.ucsb.edu/data/chirps/'],
  ['Copernicus DEM GLO-30','https://registry.opendata.aws/copernicus-dem/'],
  ['ESA WorldCover land cover','https://esa-worldcover.org/en/data-access'],
  ['Globe-LFMC 2.0 field observations','https://doi.org/10.6084/m9.figshare.25413790'],
  ['Landsat Collection 2 Level-2','https://doi.org/10.5066/P9OGBGM6'],
] as const;

export const dateFormat=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
export const shortDate=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'short',timeZone:'UTC'});
export const showDate=(date:string)=>dateFormat.format(new Date(date+'T00:00:00Z'));
export const season=(date:string)=>seasonNames[Math.floor((+date.slice(5,7)%12)/3)]??'Summer';
export const value=(n:number|null,digits=2)=>n===null||!Number.isFinite(n)?'—':n.toFixed(digits);

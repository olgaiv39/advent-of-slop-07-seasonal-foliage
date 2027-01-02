import {datasetForDateRange} from './datasets.js';
import { clamp, DAY_MS, dayTime } from './data.js';
import type { Coefficients, DailyRow, EnvironmentalAssets, MoistureCoefficients, OpticalRow, ScenarioId } from './data.js';
import { aggregateTerrain,geometry } from './grid.js';
import type { Geometry } from './grid.js';
import { spatialTexture } from './random.js';

export type Environment = {
  date:string; temperatureC:number|null; relativeHumidityPct:number|null; windMPerSecond:number|null;
  regionalPrecipitationMm:number|null; chirpsPolygonPrecipitationMm:number|null; vpdKpa:number|null;
  shallowSoilWater:number|null; daysSinceRegionalRain:number|null; validHours:readonly number[];
  forcingPrecipitationMm:number|null; forcingVpdKpa:number|null; forcingKind:'historical_reanalysis'|'counterfactual';
};
export type Frame = {
  date:string; scenario:ScenarioId; evidenceType:'synthetic_simulation_state'; counterfactual:boolean; grid:Geometry['grid'];
  moisture:Float32Array; uncertainty:Float32Array; ndvi:Float32Array; ndmi:Float32Array;
  opticalObservationMonths:readonly (string|null)[]; opticalAgeDays:Uint16Array;
  seasonFactor:number; growthPotential:Float32Array; responseDays:Float32Array;
  coverAvailable:boolean; vegetationCover:Float32Array; environment:Environment;
};
type Anchor = {row:OpticalRow; available:number};
type Trajectory = {state:Float32Array; uncertainty:Float32Array; optics:Uint16Array; environment:Environment[]; seasons:Float32Array};
const unavailable=65535;
const fallback=(n:number,v:number)=>Number.isFinite(n)?n:v;
const mean=(a:ArrayLike<number>)=>{let total=0;for(let i=0;i<a.length;i++)total+=a[i]!;return total/a.length;};
const opticalStart=(month:string)=>{
  const [year,m]=month.split('-').map(Number);
  return Date.UTC(year!,m!,1);
};

function anchorsFor(assets:EnvironmentalAssets,size:number):Anchor[] {
  const sceneDates=new Map(assets.provenance.sentinel_scenes.map(x=>[x.id,x.date]));
  let prior=-Infinity;
  return assets.vegetation.rows.flatMap(row=>{
    const available=opticalStart(row.month);
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(row.month)||available<=prior)throw new Error('Unordered or invalid optical months');
    prior=available;
    if([row.ndvi,row.ndmi,row.max_clear_fraction,row.valid_scene_count].some(v=>v.length!==size))throw new Error('Invalid optical grid shape');
    if(row.scene_ids.some(id=>sceneDates.get(id)?.slice(0,7)!==row.month))throw new Error('Optical source scene outside composite month');
    return row.scene_ids.length?[{row,available}]:[];
  });
}

function stepEnvironment(row:DailyRow,chirps:number|null,forcingRain:number|null,forcingVpd:number|null,changed:boolean):Environment {
  const [date,temperatureC,relativeHumidityPct,windMPerSecond,regionalPrecipitationMm,shallowSoilWater,vpdKpa,daysSinceRegionalRain,validHours]=row;
  return {date,temperatureC,relativeHumidityPct,windMPerSecond,regionalPrecipitationMm,chirpsPolygonPrecipitationMm:chirps,
    shallowSoilWater,vpdKpa,daysSinceRegionalRain,validHours,forcingPrecipitationMm:forcingRain,forcingVpdKpa:forcingVpd,
    forcingKind:changed?'counterfactual':'historical_reanalysis'};
}

function scenarioForcing(rows:readonly DailyRow[], chirps:EnvironmentalAssets['chirps'], coefficients:Coefficients,
  scenario:ScenarioId, times:Float64Array) {
  const period=scenario==='historical'?null:coefficients.scenarios[scenario];
  const start=period?dayTime(period.start):Infinity,end=period?dayTime(period.end):-Infinity;
  return rows.map((row,i)=>{
    const now=times[i]!,inside=now>=start&&now<=end;
    let rain=row[4],vpd=row[6],changed=inside;
    if(period&&'delayDays' in period) {
      const lag=period.delayDays,original=now-lag*DAY_MS;
      if(inside) rain=0;
      if(original>=start&&original<=end) {
        const moved=rows[i-lag]?.[4]??null;
        rain=rain===null||moved===null?null:rain+moved;
        changed=true;
      }
    } else if(inside&&period&&'multiplier' in period) {
      if(scenario==='higher-drying')vpd=vpd===null?null:vpd*period.multiplier;
      else rain=rain===null?null:rain*period.multiplier;
    }
    return stepEnvironment(row,chirps.rows[i]![1],rain,vpd,changed);
  });
}

function checkCoefficients(c:Coefficients) {
  const m=c.moisture,s=c.sensor;
  if(c.schemaVersion!==1||c.origin!=='synthetic_simulation_parameter'||
    !Object.values(m).filter((v):v is number=>typeof v==='number').every(Number.isFinite)||
    !Object.values(s).every(Number.isFinite)|| m.rainScaleMm<=0||m.responseDaysOpen<=0||m.responseDaysCovered<=0||
    m.soilDry>=m.soilWet||m.ndmiLow>=m.ndmiHigh||m.uncertaintyFloor<=0||m.uncertaintyCeiling<m.uncertaintyFloor||
    m.uncertaintyCeiling>1||m.minimum<0||m.minimum>=1||!Number.isFinite(dayTime(m.landCoverAvailableFrom)))
    throw new Error('Invalid synthetic coefficients');
  for(const period of Object.values(c.scenarios)) {
    if(!Number.isFinite(dayTime(period.start))||dayTime(period.start)>dayTime(period.end)||!Number.isFinite(dayTime(period.end))||
       ('delayDays' in period?(!Number.isInteger(period.delayDays)||period.delayDays<0):(!Number.isFinite(period.multiplier)||period.multiplier<0)))
      throw new Error('Invalid scenario period');
  }
}

function response(cover:number,shrubs:number,m:MoistureCoefficients) {
  return m.responseDaysOpen+(m.responseDaysCovered-m.responseDaysOpen)*clamp(.65*cover+.35*shrubs);
}

export function createSimulation(input:EnvironmentalAssets, settings:Coefficients) {
  const assets=structuredClone(input), c=structuredClone(settings),m=c.moisture;
  checkCoefficients(c);
  const g=geometry(assets.vegetation.grid),{size}=g, rows=assets.daily.rows;
  const times=Float64Array.from(rows,r=>dayTime(r[0]));
  if(!rows.length||assets.daily.time_zone!=='UTC'||rows[0]![0]!==assets.provenance.study.start||
    rows.at(-1)![0]!==assets.provenance.study.end||assets.chirps.rows.length!==rows.length||
    rows.some((r,i)=>!Number.isFinite(times[i])||(i>0&&times[i]! - times[i-1]! !== DAY_MS)||r[0]!==assets.chirps.rows[i]?.[0]))
    throw new Error('Environmental daily inputs must share a consecutive UTC axis');
  const terrain=aggregateTerrain(assets.terrain,g), anchors=anchorsFor(assets,size),coverTime=dayTime(m.landCoverAvailableFrom);
  const texture=spatialTexture(g.xKm,g.yKm,4,18,m.seed);
  let baseline:Trajectory|undefined, experiment:Trajectory|undefined, experimentId:ScenarioId='historical';
  let selected:ScenarioId='historical';

  function make(scenario:ScenarioId):Trajectory {
    const environment=scenarioForcing(rows,assets.chirps,c,scenario,times);
    const state=new Float32Array(rows.length*size),uncertainty=new Float32Array(state.length),optics=new Uint16Array(state.length);
    const seasons=new Float32Array(rows.length);
    const active=new Uint16Array(size).fill(unavailable);
    let next=0,diverged=false;
    for(let t=0;t<rows.length;t++) {
      const time=times[t]!, env=environment[t]!,offset=t*size;
      diverged ||= env.forcingKind==='counterfactual';
      const day=new Date(time);
      const ordinal=(time-Date.UTC(day.getUTCFullYear(),0,1))/DAY_MS+1;
      const season=Math.cos(2*Math.PI*(ordinal-m.winterPeakDay)/365.2425);
      seasons[t]=season;
      const soil=env.shallowSoilWater===null?null:clamp((env.shallowSoilWater-m.soilDry)/(m.soilWet-m.soilDry));
      const rain=env.forcingPrecipitationMm, vpd=env.forcingVpdKpa;
      const pulse=rain===null?0:1-Math.exp(-Math.max(0,rain)/m.rainScaleMm);
      const notAvailable=Number(rain===null)+Number(vpd===null)+Number(soil===null);
      const updateFrom=next;
      while(next<anchors.length&&anchors[next]!.available<=time) next++;
      const coverKnown=time>=coverTime;
      for(let i=0;i<size;i++) {
        const old=t===0?clamp(m.initial+texture[i]!*m.localVariation/4,m.minimum,1):state[offset-size+i]!;
        let spread=t===0?m.initialUncertainty:uncertainty[offset-size+i]!;
        const cover=coverKnown?fallback(terrain.cover[i]!,m.defaultCover):m.defaultCover;
        const shrubs=coverKnown?fallback(terrain.shrub[i]!,m.defaultCover):m.defaultCover;
        const responseScale=m.responseDaysOpen/response(cover,shrubs,m);
        const exposure=fallback(terrain.exposure[i]!,0),elevation=fallback(terrain.elevation[i]!,600);
        const drainage=clamp(1-m.slopeRunoffPerDegree*fallback(terrain.slope[i]!,0),.2,1);
        const local=clamp(1+m.localVariation*texture[i]!,.55,1.55);
        const elevationEffect=clamp(1-m.elevationSensitivity*(elevation-600)/1000,.65,1.35);
        const loss=clamp((m.lossPerDay+m.vpdInfluence*Math.max(0,vpd??0))*responseScale*elevationEffect*
          (1+m.northExposureSensitivity*exposure)*(1-m.seasonalResponse*season)*local,0,clamp(m.maxLossFraction));
        const refill=pulse*m.rainGain*drainage*(1-old);
        const soilRelaxation=soil===null?0:m.soilCoupling*responseScale*(soil-old);
        let value=clamp(old+refill+soilRelaxation-(old-m.minimum)*loss,m.minimum,1);
        spread=clamp(spread+m.gapGrowthPerDay+m.missingForcingPenalty*notAvailable,m.uncertaintyFloor,m.uncertaintyCeiling);
        if(!diverged)for(let k=updateFrom;k<next;k++) {
          const a=anchors[k]!.row, index=a.ndmi[i], count=a.valid_scene_count[i]??0;
          if(index===null||index===undefined||!Number.isFinite(index)||count===0)continue;
          const strength=clamp(m.opticalStrength*(a.max_clear_fraction[i]??0)*(count===1?m.singleSceneWeight:1));
          if(strength===0)continue;
          const constraint=clamp((index-m.ndmiLow)/(m.ndmiHigh-m.ndmiLow),m.minimum,1);
          value=clamp(value+strength*(constraint-value),m.minimum,1);
          spread=clamp(spread*(1-strength),m.uncertaintyFloor,m.uncertaintyCeiling);
          active[i]=k;
        }
        state[offset+i]=value;uncertainty[offset+i]=spread;optics[offset+i]=active[i]!;
      }
    }
    return {state,uncertainty,optics,environment,seasons};
  }

  function trajectory(scenario:ScenarioId) {
    if(scenario==='historical') return baseline??=make(scenario);
    if(!experiment||experimentId!==scenario){experiment=make(scenario);experimentId=scenario;}
    return experiment;
  }

  function at(date:string,scenario:ScenarioId=selected):Frame {
    if(scenario!=='historical'&&!Object.hasOwn(c.scenarios,scenario))throw new RangeError('Unknown scenario');
    const time=dayTime(date),i=(time-times[0]!)/DAY_MS;
    if(!Number.isInteger(i)||i<0||i>=rows.length||rows[i]?.[0]!==date) throw new RangeError(`Date outside the daily archive: ${date}`);
    const history=trajectory(scenario),start=i*size,end=start+size, environment=history.environment[i]!;
    const ndvi=new Float32Array(size).fill(NaN),ndmi=new Float32Array(size).fill(NaN);
    const coverAvailable=time>=coverTime,opticalAgeDays=new Uint16Array(size).fill(unavailable);
    const responseDays=new Float32Array(size),growthPotential=new Float32Array(size),vegetationCover=new Float32Array(size).fill(NaN);
    const opticalObservationMonths:(string|null)[]=Array(size).fill(null);
    const seasonFactor=history.seasons[i]!;
    for(let n=0;n<size;n++) {
      const anchor=anchors[history.optics[start+n]!];
      if(anchor){
        ndvi[n]=anchor.row.ndvi[n]??NaN;ndmi[n]=anchor.row.ndmi[n]??NaN;
        opticalObservationMonths[n]=anchor.row.month;
        opticalAgeDays[n]=(time-anchor.available)/DAY_MS;
      }
      if(coverAvailable)vegetationCover[n]=terrain.cover[n]!;
      const cover=fallback(vegetationCover[n]!,m.defaultCover);
      responseDays[n]=response(cover,coverAvailable?fallback(terrain.shrub[n]!,m.defaultCover):m.defaultCover,m);
      const green=Number.isFinite(ndvi[n])?clamp(ndvi[n]!):.45;
      growthPotential[n]=clamp((.55*green+.45*cover)*(1+m.seasonalResponse*seasonFactor));
    }
    return {date,scenario,grid:structuredClone(g.grid),evidenceType:'synthetic_simulation_state',
      counterfactual:scenario!=='historical'&&date>=c.scenarios[scenario].start,
      moisture:history.state.slice(start,end),uncertainty:history.uncertainty.slice(start,end),ndvi,ndmi,opticalAgeDays,
      opticalObservationMonths,seasonFactor,growthPotential,responseDays,coverAvailable,vegetationCover,
      environment:{...environment,validHours:[...environment.validHours]}};
  }

  return {
    dataset:datasetForDateRange(assets.provenance.study.start,assets.provenance.study.end),
    dates:rows.map(r=>r[0]),get grid(){return structuredClone(g.grid);},at,
    setScenario(scenario:ScenarioId){if(scenario!=='historical'&&!Object.hasOwn(c.scenarios,scenario))throw new RangeError('Unknown scenario');selected=scenario;},
    reset(){selected='historical';experiment=undefined;experimentId='historical';},
    compare(date:string,scenario:Exclude<ScenarioId,'historical'>){
      const historical=at(date,'historical'),counterfactual=at(date,scenario);
      return {historical,counterfactual,meanDelta:mean(counterfactual.moisture)-mean(historical.moisture)};
    },
    topography(){return Object.fromEntries(Object.entries(terrain).map(([k,v])=>[k,v.slice()])) as typeof terrain;},
    climateSupport(){return structuredClone(assets.daily.grid_centres_lon_lat);},
  };
}

export type Simulation = ReturnType<typeof createSimulation>;
export type { Geometry };

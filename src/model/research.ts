import {knownDataset,legacyDataset} from './datasets.js';
import type {Dataset} from './datasets.js';
import { clamp, DAY_MS, dayTime } from './data.js';
import type { Coefficients, Grid, ScenarioId } from './data.js';
import { geometry } from './grid.js';
import type { Frame, Simulation } from './moisture.js';
import { normal, randomSource } from './random.js';
import { chooseCells, chooseIntegrated, createSensorExperiment } from './sensors.js';
import type { EvaluationRow, Method, SensorBudget, Strategy } from './sensors.js';

export const modelVersion = 'jonkershoek-sensor-research-1';
export const datasetVersion = legacyDataset.id;
export const budgets = [1,3,5,10,15,20] as const;
export const plans = ['random','distributed','uncertainty','integrated'] as const;
export const scenarios = ['historical','extended-dry','delayed-rain','wet-season','higher-drying'] as const;
export const layers = ['moisture','ndvi','ndmi','rain','vpd','soil','optics','uncertainty'] as const;
export const regions = ['none','northwest','northeast','southwest','southeast'] as const;
export const defaultSeed = 17011;
export type Plan = typeof plans[number];
export type Layer = typeof layers[number];
export type Region = typeof regions[number];
export type Sensor = {cell:number; longitude:number; latitude:number};
export type Failure = {
  offline:number[]; dropout:number; clusterCell:number; radiusKm:number; clusterLoss:number;
  region:Region; delayDays:number; stalePolicy:'use'|'omit'; noiseStd:number; bias:number;
};
export type Configuration = {
  schemaVersion:1; modelVersion:typeof modelVersion; datasetVersion:Dataset['id'];
  date:string; scenario:ScenarioId;
  forcing:{kind:Frame['environment']['forcingKind']; rainMm:number|null; vpdKpa:number|null; soilWater:number|null};
  layer:Layer; budget:SensorBudget; sensors:Sensor[]; placement:Plan|'manual'; method:Method;
  seed:number; withheld:number[]; failure:Failure;
};
export type Selection = Pick<Configuration,'date'|'scenario'|'layer'|'budget'|'placement'|'method'|'seed'> & {
  cells?:readonly number[]; withheld?:readonly number[]; failure?:Failure;
};

export function clearFailure():Failure {
  return {offline:[],dropout:0,clusterCell:65,radiusKm:0,clusterLoss:0,region:'none',delayDays:0,stalePolicy:'use',noiseStd:0,bias:0};
}

export function coordinate(grid:Grid,cell:number):Sensor {
  const [rows,columns]=grid.shape_rows_cols,[west,south,east,north]=grid.bounds;
  return {cell,longitude:west+(cell%columns+.5)*(east-west)/columns,
    latitude:north-(Math.floor(cell/columns)+.5)*(north-south)/rows};
}

function forcing(frame:Frame):Configuration['forcing'] {
  const e=frame.environment;
  return {kind:e.forcingKind,rainMm:e.forcingPrecipitationMm,vpdKpa:e.forcingVpdKpa,soilWater:e.shallowSoilWater};
}

const integer=(value:unknown,min:number,max:number)=>typeof value==='number'&&Number.isInteger(value)&&value>=min&&value<=max;
const number=(value:unknown,min:number,max:number)=>typeof value==='number'&&Number.isFinite(value)&&value>=min&&value<=max;
const unique=(values:readonly number[])=>[...new Set(values)].sort((a,b)=>a-b);
const record=(o:unknown):Record<string,unknown>=>{
  if(!o||typeof o!=='object'||Array.isArray(o))throw new Error('Expected an experiment object.');
  return o as Record<string,unknown>;
};

export function placement(frame:Frame,settings:Coefficients['sensor'],plan:Plan,count:number,seed:number) {
  const g=geometry(frame.grid);
  const sigma=Float64Array.from(frame.uncertainty,n=>settings.priorStd*(.72+settings.uncertaintyScale*n));
  return plan==='integrated' ? chooseIntegrated(g,sigma,settings,count) : chooseCells(plan as Strategy,g,sigma,settings,count,seed);
}

export function configuration(sim:Simulation,settings:Coefficients['sensor'],selection:Selection):Configuration {
  const {date,scenario,layer,budget,placement:plan,method,seed}=selection;
  const frame=sim.at(date,scenario);
  const cells=unique(selection.cells??(plan==='manual'?[]:placement(frame,settings,plan,budget,seed)));
  const withheld=unique(selection.withheld??Array.from(frame.moisture.keys()).filter(i=>!cells.includes(i)));
  return validateConfiguration({
    schemaVersion:1,modelVersion,datasetVersion:sim.dataset?.id??datasetVersion,date,scenario,forcing:forcing(frame),layer,budget,
    sensors:cells.map(i=>coordinate(frame.grid,i)),placement:plan,method,seed,withheld,
    failure:selection.failure??clearFailure(),
  },sim);
}

export function validateConfiguration(raw:unknown,sim:Simulation,allowForeign=false):Configuration {
  const d=record(raw),snapshot=knownDataset(d.datasetVersion);
  if(d.schemaVersion!==1||d.modelVersion!==modelVersion||!snapshot||(!allowForeign&&snapshot.id!==(sim.dataset?.id??datasetVersion)))
    throw new Error('This experiment uses an unsupported schema, model or dataset version.');
  if(typeof d.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(d.date)||d.date<snapshot.start||d.date>snapshot.end
    ||!Number.isFinite(dayTime(d.date))||new Date(dayTime(d.date)).toISOString().slice(0,10)!==d.date
    ||(!allowForeign&&!sim.dates.includes(d.date))
    ||!scenarios.includes(d.scenario as ScenarioId)||!layers.includes(d.layer as Layer)
    ||!budgets.includes(d.budget as SensorBudget)||!(d.method==='gp'||d.method==='idw')
    ||!(d.placement==='manual'||plans.includes(d.placement as Plan))||!integer(d.seed,0,0xffffffff))
    throw new Error('Invalid experiment date, scenario, layer, budget, algorithm or seed.');
  const grid=sim.grid,size=grid.shape_rows_cols[0]*grid.shape_rows_cols[1],given=record(d.forcing);
  const expected=sim.dates.includes(d.date)?forcing(sim.at(d.date,d.scenario as ScenarioId)):null;
  if(expected&&!Object.entries(expected).every(([key,v])=>v===given[key]||
    typeof v==='number'&&typeof given[key]==='number'&&Math.abs(v-given[key])<1e-10))
    throw new Error('Saved forcing does not match the released scenario and date.');
  if(!expected&&(!['historical_reanalysis','counterfactual'].includes(String(given.kind))||
    !['rainMm','vpdKpa','soilWater'].every(k=>given[k]===null||number(given[k],0,500))))
    throw new Error('Invalid forcing in the saved experiment.');
  if(!Array.isArray(d.sensors)||d.sensors.length>Number(d.budget))throw new Error('Sensor count exceeds the budget.');
  const sensors=d.sensors.map(rawSensor=>{
    const sensor=record(rawSensor);
    if(!integer(sensor.cell,0,size-1))throw new Error('Sensor outside the study grid.');
    const site=coordinate(grid,sensor.cell as number);
    if(typeof sensor.longitude!=='number'||typeof sensor.latitude!=='number'||
      !Number.isFinite(sensor.longitude)||!Number.isFinite(sensor.latitude)||
      Math.abs(sensor.longitude-site.longitude)>1e-10||Math.abs(sensor.latitude-site.latitude)>1e-10)
      throw new Error('Sensor coordinates do not match the cell centre.');
    return site;
  }).sort((a,b)=>a.cell-b.cell);
  const sites=new Set(sensors.map(s=>s.cell));
  if(sites.size!==sensors.length||!Array.isArray(d.withheld)||!d.withheld.length||d.withheld.length>size||
    new Set(d.withheld).size!==d.withheld.length||d.withheld.some(i=>!integer(i,0,size-1)||sites.has(i)))
    throw new Error('Withheld cells must be unique, valid and disjoint from all installed sensors.');
  const f=record(d.failure);
  if(!Array.isArray(f.offline)||f.offline.length>sites.size||new Set(f.offline).size!==f.offline.length||
    f.offline.some(i=>!sites.has(i))||!number(f.dropout,0,1)||!integer(f.clusterCell,0,size-1)||
    !number(f.radiusKm,0,35)||!number(f.clusterLoss,0,1)||!regions.includes(f.region as Region)||
    !integer(f.delayDays,0,60)||!(f.stalePolicy==='use'||f.stalePolicy==='omit')||
    !number(f.noiseStd,0,.5)||!number(f.bias,-.5,.5))throw new Error('Invalid failure settings.');
  return {schemaVersion:1,modelVersion,datasetVersion:snapshot.id,date:d.date,scenario:d.scenario as ScenarioId,forcing:expected??given as Configuration['forcing'],
    layer:d.layer as Layer,budget:d.budget as SensorBudget,sensors,placement:d.placement as Plan|'manual',
    method:d.method,seed:d.seed as number,withheld:unique(d.withheld),failure:{
      offline:unique(f.offline),dropout:f.dropout as number,clusterCell:f.clusterCell as number,
      radiusKm:f.radiusKm as number,clusterLoss:f.clusterLoss as number,region:f.region as Region,
      delayDays:f.delayDays as number,stalePolicy:f.stalePolicy,noiseStd:f.noiseStd as number,bias:f.bias as number,
    }};
}

export function experimentFragment(d:Configuration) {
  const {failure:f}=d;
  return '#experiment='+btoa(JSON.stringify([1,d.modelVersion,d.datasetVersion,d.date,d.scenario,d.forcing,d.layer,d.budget,
    d.sensors.map(s=>s.cell),d.placement,d.method,d.seed,d.withheld,[f.offline,f.dropout,f.clusterCell,f.radiusKm,
      f.clusterLoss,f.region,f.delayDays,f.stalePolicy,f.noiseStd,f.bias]])).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
}

export function fromFragment(fragment:string,sim:Simulation) {
  const match=/^#experiment=([A-Za-z0-9_-]{1,6000})$/.exec(fragment);
  if(!match)throw new Error('Invalid experiment link.');
  const parsed:unknown=JSON.parse(atob(match[1]!.replaceAll('-','+').replaceAll('_','/')));
  if(!Array.isArray(parsed)||parsed.length!==14||!Array.isArray(parsed[8])||parsed[8].length>20||
    !Array.isArray(parsed[13])||parsed[13].length!==10)throw new Error('Incomplete experiment link.');
  const [schemaVersion,modelVersion,datasetVersion,date,scenario,forcing,layer,budget,ids,placement,method,seed,withheld,f]=parsed;
  const [offline,dropout,clusterCell,radiusKm,clusterLoss,region,delayDays,stalePolicy,noiseStd,bias]=f;
  return validateConfiguration({schemaVersion,modelVersion,datasetVersion,date,scenario,forcing,layer,budget,
    sensors:ids.map((i:number)=>coordinate(sim.grid,i)),placement,method,seed,withheld,
    failure:{offline,dropout,clusterCell,radiusKm,clusterLoss,region,delayDays,stalePolicy,noiseStd,bias}},sim);
}

const mean=(a:readonly number[])=>a.length?a.reduce((sum,n)=>sum+n,0)/a.length:null;

export type Observation = Sensor & {value:number|null; date:string|null; status:string; ageDays:number|null};
export type Metrics = {active:number; evaluated:number; rmse:number|null; mae:number|null; signed:number|null;
  max:number|null; coverage95:number|null; meanIntervalWidth:number|null; spread:number|null};
export type Arm = {observations:Observation[]; estimate:number[]|null; std:number[]|null; evaluation:EvaluationRow[]; metrics:Metrics};
export type Comparison = {baseline:Arm; degraded:Arm; relativeDegradation:number|null; withheld:number[]};

export function summarize(rows:readonly EvaluationRow[],active:number):Metrics {
  const errors=rows.map(r=>Math.abs(r.residual)),uncertainty=rows.flatMap(r=>r.std===null?[]:[r.std]);
  const mse=mean(rows.map(r=>r.residual**2)),spread=mean(uncertainty);
  return {active,evaluated:rows.length,rmse:mse===null?null:Math.sqrt(mse),mae:mean(errors),
    signed:mean(rows.map(r=>r.residual)),max:errors.length?Math.max(...errors):null,
    coverage95:mean(rows.flatMap(r=>r.std===null?[]:[Number(Math.abs(r.residual)<=1.96*r.std)])),
    meanIntervalWidth:spread===null?null:3.92*spread,spread};
}

function inRegion(grid:Grid,cell:number,region:Region) {
  if(region==='none')return false;
  const [r,c]=grid.shape_rows_cols;
  return (Math.floor(cell/c)<r/2)===(region.startsWith('north'))&&(cell%c<c/2)===(region.endsWith('west'));
}

export function runExperiment(sim:Simulation,settings:Coefficients['sensor'],config:Configuration):Comparison {
  const d=validateConfiguration(config,sim);
  return evaluatePair(sim,settings,d);
}

// Batch callers construct the same canonical configuration before invoking the pair.
export function evaluatePair(sim:Simulation,settings:Coefficients['sensor'],d:Configuration):Comparison {
  const frame=sim.at(d.date,d.scenario), f=d.failure, g=geometry(frame.grid);
  const trial=createSensorExperiment(frame,settings,d.seed,d.budget,d.withheld);
  const when=dayTime(d.date)-f.delayDays*DAY_MS;
  const dateAvailable=when>=dayTime(sim.dates[0]!);
  const oldDate=f.delayDays&&dateAvailable?new Date(when).toISOString().slice(0,10):null;
  const prior=oldDate&&f.stalePolicy==='use'?createSensorExperiment(sim.at(oldDate,d.scenario),settings,d.seed,d.budget,d.withheld):null;
  const baseline:Observation[]=d.sensors.map(site=>({...site,value:trial.place(site.cell).value,date:d.date,status:'active',ageDays:0}));
  const degraded=baseline.map((row):Observation=>{
    const i=row.cell;
    const random=(tag:number)=>randomSource(d.seed^tag^Math.imul(i+1,0x9e3779b9));
    const distance=Math.hypot(g.xKm[i]!-g.xKm[f.clusterCell]!,g.yKm[i]!-g.yKm[f.clusterCell]!);
    const reason=f.offline.includes(i)?'individual failure':inRegion(frame.grid,i,f.region)?'regional outage':
      f.radiusKm>0&&distance<=f.radiusKm&&random(0x51913)()<f.clusterLoss?'cluster dropout':
      random(0xb10f)()<f.dropout?'random dropout':f.delayDays&&!dateAvailable?'no earlier observation':
      f.delayDays&&f.stalePolicy==='omit'?'stale observation omitted':'';
    if(reason)return {...row,value:null,date:null,status:reason,ageDays:null};
    const old=prior?.place(i);
    const value=clamp((old?.value??row.value!)+f.bias+f.noiseStd*normal(random(0x295a)));
    return {...row,value,date:old?oldDate:d.date,status:old?'stale observation':'active',ageDays:old?f.delayDays:0};
  });
  const result=(observations:Observation[]):Arm=>{
    const active=observations.flatMap(r=>r.value===null?[]:[{cell:r.cell,value:r.value}]);
    const {prediction,rows}=trial.evaluateReadings(d.method,active,d.withheld);
    return {observations,estimate:prediction?Array.from(prediction.estimate):null,
      std:prediction?.std?Array.from(prediction.std):null,evaluation:rows,metrics:summarize(rows,active.length)};
  };
  const clean=result(baseline),changed=result(degraded);
  const a=clean.metrics.rmse,b=changed.metrics.rmse;
  return {baseline:clean,degraded:changed,withheld:d.withheld,relativeDegradation:a!==null&&a>0&&b!==null?(b-a)/a:null};
}

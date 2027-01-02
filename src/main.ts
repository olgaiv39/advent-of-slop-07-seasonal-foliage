import './experience/style.css';
import { createSensorExperiment, createSimulation, sensorBudgets } from './model/index.js';
import type { Frame, Method, ScenarioId, SensorBudget, Simulation, Strategy } from './model/index.js';
import { createAmbience } from './experience/ambience.js';
import { copy, layerInfo, layerValues, methods, modes, scenarioNames, season, showDate, species, strategies, value } from './experience/copy.js';
import type { Layer, Mode } from './experience/copy.js';
import { bloomCaption, createLandscape } from './experience/landscape.js';
import { installGeographicLens } from './experience/geography.js';
import { layerMetadata } from './experience/layer-metadata.js';
import { layout } from './experience/layout.js';
import { heat, legendStops, legendStyle, makeRelief, mapView, measures, printMap } from './experience/terrain.js';
import type { Relief } from './experience/terrain.js';
import { benchmarkLegend, drawBenchmark, historyChart } from './experience/charts.js';
import type { Benchmark, History } from './experience/charts.js';
import { icon } from './experience/icons.js';
import type { mountResearch, SharedExperiment } from './experience/research.js';
import {datasetUrl, experimentDataset, extendedDataset, knownDataset, loadVerifiedDataset, locationDataset} from './model/datasets.js';

const byId=<T extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as T;
const app=byId('app');
let dataset=extendedDataset as ReturnType<typeof locationDataset>;
let invalidDatasetRequest='';
try {dataset=locationDataset(new URL(location.href));}
catch(error){invalidDatasetRequest=error instanceof Error?error.message:'Invalid environmental record link.';}
app.innerHTML=layout(dataset);
const openingDate='2024-10-18';
const dayMs=86_400_000;
const dateNum=(date:string)=>Date.parse(date+'T00:00:00Z');
const iso=(date:number)=>new Date(date).toISOString().slice(0,10);
const start=dateNum(dataset.start),end=dateNum(dataset.end);
const limit=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
const storeKey='jonkershoek-field-notes-v1';
const seed=17011;
const motion=matchMedia('(prefers-reduced-motion: reduce)');
const scene=createLandscape(byId<HTMLCanvasElement>('landscape'));
const ambience=createAmbience();
const status=byId('app-status');
type Session=ReturnType<typeof createSensorExperiment>;
type View=ReturnType<typeof mapView>;
type State={date:string;scenario:ScenarioId;speed:number;low:boolean;volume:number;sensors:number[];budget:SensorBudget;method:Method;cell:number;layer:Layer;terrain:boolean};
let resumed=false;
const defaults:State={date:openingDate,scenario:'historical',speed:1,low:false,volume:.30,sensors:[],budget:5,method:'gp',cell:65,layer:'moisture',terrain:true};
function restore():State {
  try {
    const saved=JSON.parse(localStorage.getItem(storeKey)??'null') as Partial<State>|null;
    if(!saved)return {...defaults};
    resumed=true;
    const date=typeof saved.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(saved.date)&&dateNum(saved.date)>=start&&dateNum(saved.date)<=end&&iso(dateNum(saved.date))===saved.date?saved.date:openingDate;
    const budget=saved.budget&&sensorBudgets.some(n=>n===saved.budget)?saved.budget:defaults.budget;
    const sensors=Array.isArray(saved.sensors)?[...new Set(saved.sensors.filter(n=>Number.isInteger(n)&&n>=0&&n<144))].slice(0,budget):[];
    return {date,budget,sensors,scenario:saved.scenario&&Object.hasOwn(scenarioNames,saved.scenario)?saved.scenario:'historical',
      cell:typeof saved.cell==='number'&&Number.isInteger(saved.cell)&&saved.cell>=0&&saved.cell<144?saved.cell:65,
      speed:typeof saved.speed==='number'&&[1,2,5,15].includes(saved.speed)?saved.speed:1,
      method:saved.method==='idw'?'idw':'gp',layer:saved.layer&&Object.hasOwn(layerInfo,saved.layer)?saved.layer:'moisture',
      volume:typeof saved.volume==='number'&&Number.isFinite(saved.volume)?limit(saved.volume,0,1):.30,
      low:saved.low===true,terrain:saved.terrain!==false};
  } catch{return {...defaults};}
}
const state=restore();
function save(){try{localStorage.setItem(storeKey,JSON.stringify(state));}catch{/* Storage can be disabled. */}}
function select(id:string,text:string|number){byId<HTMLSelectElement>(id).value=String(text);}
function pressed(id:string,on:boolean){byId(id).setAttribute('aria-pressed',String(on));}
function announce(message:string){status.textContent=message;}
let research:ReturnType<typeof mountResearch>|undefined, researchRequest=0;
const initialResearchUrl=new URL(location.href);
if(initialResearchUrl.hash==='#experiments'||initialResearchUrl.hash.startsWith('#experiment='))initialResearchUrl.hash='';
let acceptedResearchUrl=initialResearchUrl.href;
let pendingResearchLink:URL|undefined;
let mode:Mode='observe',playing=!motion.matches&&!resumed,quiet=false,sound=false;
let lens:number|null=null,sync=false,sensorViewUncertainty=false;
let moving=false,moveFrom:number|null=null, strategy:'manual'|Strategy='manual',competing:''|Strategy='';
let simulation:Simulation, input:Awaited<ReturnType<typeof loadVerifiedDataset>>, frame:Frame;
let relief:Relief,envMap:View,historicalMap:View,sensorMap:View,otherSensors:View;
let experiment:Session,experimentFrame='',sensorDirty=true,ready=false;
let lastReconstruction:ReturnType<Session['reconstruct']>;
let sensorMethod:Method|undefined;
let sensorScore:ReturnType<Session['evaluate']>;
let peer:{key:string; results:ReturnType<Session['reconstruct']>; plan:number[]}|null=null;
let lastTick=performance.now(),carry=0;
let readback=0;
const dialog=byId<HTMLDialogElement>('model-dialog');
const geographicDialog=byId<HTMLDialogElement>('geographic-lens');
const chartDialog=byId<HTMLDialogElement>('chart-dialog');
const inlineHistory=historyChart(byId<HTMLCanvasElement>('trend'),byId('trend-readout'));
const expandedHistory=historyChart(byId<HTMLCanvasElement>('wide-trend'),byId('wide-trend-readout'));
const epochYear=(date:string)=>Number(date.slice(0,4));

function setMode(next:Mode){
  if(next!=='sensors')closeResearch(false);
  if(mode!==next&&next!=='observe')playing=false;
  mode=next;
  app.dataset.mode=next;
  for(const name of Object.keys(modes) as Mode[])byId(name+'-view').hidden=name!==next;
  document.querySelectorAll<HTMLButtonElement>('.tabs [data-mode]').forEach(btn=>btn.setAttribute('aria-pressed',String(btn.dataset.mode===next)));
  window.scrollTo({top:0,behavior:'instant'});
  render();
}
function restoreResearchUrl() {
  // Replace the rejected history entry without creating another navigation event.
  history.replaceState(history.state,'',acceptedResearchUrl);
}
function cancelResearchLink(restore=true) {
  const pending=pendingResearchLink;
  pendingResearchLink=undefined;
  if(restore&&pending?.href===location.href)restoreResearchUrl();
}
function closeResearch(focus:boolean,restoreLink=true) {
  researchRequest++;
  cancelResearchLink(restoreLink);
  if(!app.hasAttribute('data-research'))return;
  research?.close();
  app.removeAttribute('data-research');
  byId('research-workspace').hidden=true;
  byId('placement-workspace').hidden=false;
  byId('explore-experiments').hidden=false;
  if(focus) {
    if(location.hash==='#experiments'||location.hash.startsWith('#experiment=')){
      history.replaceState(history.state,'',location.pathname+location.search);
      acceptedResearchUrl=location.href;
    }
    byId('explore-experiments').focus();
  }
}
async function openResearch(shared?:SharedExperiment,applicable=()=>true) {
  if(!ready)return false;
  const request=++researchRequest;
  try {
    const root=byId('research-workspace');
    if(!research){
      const {mountResearch}=await import('./experience/research.js');
      if(request!==researchRequest||!applicable())return false;
      research??=mountResearch(root,simulation,input.assets,input.coefficients,()=>({
        date:state.date,scenario:state.scenario,layer:state.layer,budget:state.budget,
        placement:state.sensors.length?strategy:'distributed',method:state.method,seed,
        cells:state.sensors.length?state.sensors:undefined,
      }),()=>closeResearch(true));
    }
    if(!applicable())return false;
    if(mode!=='sensors')setMode('sensors');
    app.dataset.research='true';
    byId('placement-workspace').hidden=true;
    byId('explore-experiments').hidden=true;
    root.hidden=false;
    research.open(shared);
    return true;
  } catch(error) {
    closeResearch(false);
    announce(error instanceof Error?error.message:'Experiment workspace could not be opened.');
    return false;
  }
}
async function checkResearchLink() {
  if(!ready)return;
  const url=new URL(location.href),hash=url.hash;
  if(pendingResearchLink?.href===url.href)return;
  pendingResearchLink=undefined;
  if(url.href===acceptedResearchUrl)return;
  if(!hash.startsWith('#experiment=')){
    acceptedResearchUrl=url.href;
    if(hash==='#experiments')void openResearch(undefined,()=>location.href===url.href);
    return;
  }
  pendingResearchLink=url;
  const applicable=()=>pendingResearchLink===url&&location.href===url.href;
  try {
    const target=experimentDataset(hash)!;
    const {fromFragment}=await import('./model/research.js');
    if(!applicable())return;
    let targetSimulation=simulation;
    if(target!==dataset){
      const data=await loadVerifiedDataset(target,new URL(document.baseURI));
      if(!applicable())return;
      targetSimulation=createSimulation(data.assets,data.coefficients);
    }
    const configuration=fromFragment(hash.split('&',1)[0]!,targetSimulation);
    if(research&&!research.canLeave()){
      restoreResearchUrl();
      return;
    }
    if(target!==dataset){
      location.replace(datasetUrl(url,target,hash));
      acceptedResearchUrl=url.href;
      return;
    }
    if(await openResearch({fragment:hash,configuration},applicable)&&applicable())acceptedResearchUrl=url.href;
  } catch(error){
    if(!applicable())return;
    restoreResearchUrl();
    announce(error instanceof Error?error.message:'Invalid experiment link.');
  } finally {
    if(pendingResearchLink===url)pendingResearchLink=undefined;
  }
}
window.addEventListener('hashchange',()=>void checkResearchLink());
button('explore-experiments',()=>{cancelResearchLink();void openResearch();});
change('dataset-select',id=>{
  const target=knownDataset(id);
  if(target&&target!==dataset){
    cancelResearchLink();
    if(research&&!research.canLeave()){select('dataset-select',dataset.id);return;}
    closeResearch(false);
    location.assign(datasetUrl(new URL(location.href),target));
  }
});
window.addEventListener('pagehide',()=>closeResearch(false,false));
// The live dataset owns this control even when Chromium restores saved form values.
window.addEventListener('pageshow',()=>requestAnimationFrame(()=>select('dataset-select',dataset.id)));

function setPlaying(on:boolean) {
  playing=on;carry=0;lastTick=performance.now();renderTimeline();
  configureLandscape();
}
function changeDate(date:string,manual=true){
  if(!Number.isFinite(dateNum(date)))return;
  const next=iso(limit(dateNum(date),start,end));
  if(manual)setPlaying(false);
  if(next!==state.date){state.date=next;sensorDirty=true;save();}
  render();
}
function configureLandscape(){
  scene.configure({active:playing&&!motion.matches&&!dialog.open&&!geographicDialog.open,low:state.low||motion.matches,visible:mode==='observe',lens});
}
function seenFrame(){
  if(!ready)return;
  if(frame?.date===state.date&&frame?.scenario===state.scenario)return;
  frame=simulation.at(state.date,state.scenario);
  scene.update(frame);
  ambience.weather(frame.environment.windMPerSecond??2,frame.environment.forcingPrecipitationMm??0);
}
function renderTimeline(){
  const date=state.date,year=epochYear(date),jan=Date.UTC(year,0,1);
  byId('active-season').textContent=season(date);
  const month=Number(date.slice(5,7));
  const quarter=month===12?12:month>=9?9:month>=6?6:month>=3?3:1;
  document.querySelectorAll<HTMLButtonElement>('[data-month]').forEach(btn=>{
    if(Number(btn.dataset.month)===quarter)btn.setAttribute('aria-current','date');
    else btn.removeAttribute('aria-current');
  });
  const el=byId<HTMLTimeElement>('active-date');
  el.dateTime=date;el.textContent=showDate(date);
  byId('active-comparison').hidden=date<=dataset.rainThrough;
  select('year',year);select('speed',state.speed);
  byId<HTMLInputElement>('date').value=date;
  const range=byId<HTMLInputElement>('scrub');
  range.max=String((Math.min(Date.UTC(year+1,0,1)-dayMs,end)-jan)/dayMs);
  range.value=String((dateNum(date)-jan)/dayMs);
  range.style.setProperty('--progress',`${Number(range.value)/Number(range.max)*100}%`);
  range.setAttribute('aria-valuetext',showDate(date));
  const play=byId<HTMLButtonElement>('play');
  const glyph=playing?'pause':'play';
  if(play.dataset.icon!==glyph){play.innerHTML=icon(glyph);play.dataset.icon=glyph;}
  play.title=playing?'Pause timeline':'Play timeline';
  play.setAttribute('aria-label',play.title);
  if(frame){
    const t=frame.environment.temperatureC,r=frame.environment.forcingPrecipitationMm;
    const branch=frame.scenario==='historical'?'':'. '+scenarioNames[frame.scenario];
    byId('active-weather').textContent=`${value(t,1)} °C · ${value(r,1)} mm rain${branch}`;
  }
}
function refreshCaption(){
  byId('ecology-caption').textContent=bloomCaption(state.date);
  byId('lens').hidden=lens===null;
  byId('observe-view').classList.toggle('lensed',lens!==null);
  const toggle=byId('lens-toggle');
  toggle.setAttribute('aria-expanded',String(lens!==null));
  toggle.innerHTML=lens===null?icon('lens')+' '+copy.fieldLens:icon('close')+' '+copy.closeLens;
  if(lens===null)return;
  const plant=species[lens]!;
  byId('species-name').textContent=plant.name;
  byId('species-latin').textContent=plant.scientific;
  byId('species-text').textContent=`${plant.family} · ${plant.detail}`;
  byId('species-facts').textContent=[plant.habit,plant.habitat,plant.foliage,plant.reproductive,plant.season,plant.occurrence].join(' ');
  const record=byId<HTMLAnchorElement>('species-local');
  record.hidden=!plant.localSource;
  record.href=plant.localSource??'#';record.target='_blank';record.rel='noopener';
  const link=byId<HTMLAnchorElement>('species-source');link.href=plant.source;link.target='_blank';link.rel='noopener';
  document.querySelectorAll<HTMLButtonElement>('[data-species]').forEach(btn=>btn.setAttribute('aria-pressed',String(Number(btn.dataset.species)===lens)));
}
function paintLegend(id:string,palette:string,from:number,to:number,unit:string,label:string){
  const stops=legendStops(from,to);
  byId(id).innerHTML=`<span>${label} <small>${unit}</small></span><div class="legend-bar"><i style="background:${legendStyle(palette)}"></i><div>${stops.map(n=>`<span>${n}</span>`).join('')}</div></div>`;
}
function coordinates(cell:number){
  const [west,south,east,north]=simulation.grid.bounds;
  const row=Math.floor(cell/12),column=cell%12;
  return `${Math.abs(north-(row+.5)*(north-south)/12).toFixed(3)}° S · ${(west+(column+.5)*(east-west)/12).toFixed(3)}° E`;
}
let chartSamples:{key:string; rows:Frame[]}|null=null;
let historyData:History|undefined, trendKey='';
function historyForCell():History {
  const last=dateNum(frame.date),first=Math.max(start,last-119*dayMs);
  const key=frame.date+':'+frame.scenario;
  if(chartSamples?.key!==key){
    const rows:Frame[]=[];
    for(let n=first;n<=last;n+=dayMs)rows.push(simulation.at(iso(n),state.scenario));
    chartSamples={key,rows};
  }
  const monthly=input.assets.vegetation.rows.flatMap(row=>{
    const time=Date.UTC(Number(row.month.slice(0,4)),Number(row.month.slice(5,7)),1);
    return time<first||time>last?[]:[{time,month:row.month,ndvi:row.ndvi[state.cell]??null,ndmi:row.ndmi[state.cell]??null}];
  });
  return {current:last,daily:chartSamples.rows.map(f=>({time:dateNum(f.date),moisture:f.moisture[state.cell]!})),monthly};
}
let historicalFrame:Frame|undefined;
function sameDateHistory(){
  if(historicalFrame?.date!==frame.date)historicalFrame=simulation.at(frame.date,'historical');
  return historicalFrame;
}
function paintTrend(){
  const detail=byId<HTMLDetailsElement>('trend-detail');
  if((!detail.open&&!chartDialog.open)||!ready||mode!=='beneath')return;
  const key=`${frame.date}:${frame.scenario}:${state.cell}`;
  if(trendKey!==key){
    historyData=historyForCell();trendKey=key;
    inlineHistory.set(historyData);
    if(chartDialog.open)expandedHistory.set(historyData);
    const caption=`Cell ${Math.floor(state.cell/12)+1} · ${state.cell%12+1} / ${scenarioNames[frame.scenario]}`;
    byId('history-caption').textContent=caption;
    byId('expanded-caption').textContent=caption;
  }
}
function paintEnvironment(){
  const l=layerInfo[state.layer], values=layerValues(frame,state.layer), current=values[state.cell]??NaN;
  if(!envMap){
    envMap=mapView(simulation.grid,relief,inspectCell,'Environmental grid');
    historicalMap=mapView(simulation.grid,relief,inspectCell,'Historical comparison grid');
    byId('env-map').append(envMap.root);byId('env-compare').append(historicalMap.root);
  }
  const opts={values,range:[l.min,l.max] as const,palette:l.palette,uniform:l.regional,active:state.cell,terrain:state.terrain};
  envMap.update(opts);
  byId('env-compare-pane').hidden=!sync;
  byId('environment-maps').classList.toggle('paired',sync);
  pressed('sync',sync);pressed('env-terrain',state.terrain);
  const heading=scenarioNames[state.scenario];
  byId('main-map-label').textContent=heading;
  byId('beneath-date').textContent=`${season(frame.date)} / ${showDate(frame.date)}`;
  select('scenario',state.scenario);select('layer',state.layer);
  byId('layer-metadata').textContent=layerMetadata[state.layer]+(state.layer==='rain'?` CHIRPS polygon comparison for this date: ${frame.environment.chirpsPolygonPrecipitationMm===null?'unavailable in this release':frame.environment.chirpsPolygonPrecipitationMm.toFixed(2)+' mm'}.`:'' );
  byId('scenario-note').hidden=state.scenario==='historical';
  paintLegend('environment-legend',l.palette,l.min,l.max,l.unit,l.name);
  const original=sync?sameDateHistory():null;
  if(original)historicalMap.update({...opts,values:layerValues(original,state.layer)});
  const origin=l.regional?`${copy.region} ${l.origin}.`:l.origin;
  const modified=frame.environment.forcingKind==='counterfactual'&&['rain','vpd'].includes(state.layer);
  byId('map-note').textContent=(modified?`Counterfactual forcing · ${origin}`:origin)+(state.terrain?' · 200 m contours, interpolated from the 32 × 32 elevation grid.':'');
  const month=frame.opticalObservationMonths[state.cell];
  const support=state.layer==='rain'?simulation.climateSupport().era5:simulation.climateSupport().era5_land;
  const alt=simulation.topography().elevation[state.cell]??NaN;
  const originalValue=original?layerValues(original,state.layer)[state.cell]:undefined;
  const comparison=originalValue!==undefined&&Number.isFinite(originalValue)&&Number.isFinite(current)?
    `<span class="compare-delta">Δ ${current-originalValue>=0?'+':''}${(current-originalValue).toFixed(2)} vs historical</span>`:'';
  byId('cell-reading').innerHTML=`
    <div class="reading-label">${l.regional?'Regional estimate':`Cell ${Math.floor(state.cell/12)+1} · ${state.cell%12+1}`}</div>
    <div class="reading-value">${value(current,state.layer==='optics'?0:2)} <small>${l.unit}</small></div>
    ${comparison}<p class="note">${l.regional&&support?`Native centre ${Math.abs(support[1]??0).toFixed(2)}° S · ${(support[0]??0).toFixed(2)}° E`:coordinates(state.cell)}</p>
    <p class="note">${l.regional?'Weather support is wider than a display cell.':`${value(alt,0)} m elevation · ${month?`optical composite ${month}`:'no optical composite'}`}</p>`;
  paintTrend();
}
function inspectCell(cell:number) {state.cell=cell;save();paintEnvironment();}

function session(budget:SensorBudget=state.budget,holdout?:readonly number[]):Session {
  return createSensorExperiment(frame,input.coefficients.sensor,seed,budget,holdout);
}
function ensureExperiment() {
  const match=frame.date+':'+frame.scenario;
  if(!experiment||experimentFrame!==match){
    experiment=session();
    state.sensors.forEach(n=>experiment.place(n));
    experimentFrame=match;sensorDirty=true;
  }
}
function trials(a:readonly number[],b:readonly number[],budget=state.budget) {
  const withheld=Array.from({length:frame.moisture.length},(_,n)=>n).filter(n=>!a.includes(n)&&!b.includes(n));
  const scores=[a,b].map(sites=>{
    const trial=session(budget,withheld);
    sites.forEach(n=>trial.place(n));
    return trial.evaluate(state.method);
  });
  return {a:scores[0]!,b:scores[1]!,count:withheld.length};
}
function feedback(text:string) {byId('sensor-status').textContent=text;}
function benefit() {
  const details=byId<HTMLDetailsElement>('benefit');
  if(!details.open||mode!=='sensors'||!ready)return;
  if(!state.sensors.length){byId('benefit-text').textContent='Place at least one sensor to measure a change in reconstruction error.';return;}
  const next=sensorBudgets.find(n=>n>state.sensors.length);
  if(next===undefined){byId('benefit-text').textContent='20 sensors is the largest supported budget.';return;}
  const plan=session(20).suggest('uncertainty');
  const sites=[...state.sensors,...plan.filter(n=>!state.sensors.includes(n))].slice(0,next);
  const scores=trials(state.sensors,sites,next);
  const before=scores.a.rmse??0,after=scores.b.rmse??0,diff=before-after;
  byId('benefit-text').textContent=`Adding ${next-state.sensors.length} site(s) selected by uncertainty changes withheld RMSE from ${before.toFixed(3)} to ${after.toFixed(3)} (${diff>=0?'−':'+'}${Math.abs(diff).toFixed(3)} on ${scores.count} common cells).`;
}
function applySensorPlan(next:Strategy) {
  ensureExperiment();
  state.sensors=experiment.autoPlace(next).map(r=>r.cell);
  strategy=next;moving=false;moveFrom=null;sensorDirty=true;
  save();feedback(`${strategies[next]} layout placed ${state.sensors.length} sensors.`);paintSensors();
}
function sensorAction(cell:number) {
  ensureExperiment();
  state.cell=cell;
  const already=state.sensors.includes(cell);
  if(moving){
    if(moveFrom===null){
      if(already){moveFrom=cell;feedback('Select a new cell for this sensor.');}
      else feedback('Select an existing sensor to move.');
      paintSensors();return;
    }
    if(already){moveFrom=cell;feedback('Select an empty cell for this sensor.');paintSensors();return;}
    experiment.remove(moveFrom);experiment.place(cell);
    moving=false;moveFrom=null;feedback('Sensor moved.');
  } else if(already){
    experiment.remove(cell);feedback('Sensor removed.');
  } else {
    if(state.sensors.length>=state.budget){feedback('Budget reached. Select an existing sensor to remove it or use Move sensor.');paintSensors();return;}
    experiment.place(cell);feedback('Sensor placed.');
  }
  state.sensors=experiment.readings().map(r=>r.cell);
  strategy='manual';sensorDirty=true;
  save();paintSensors();
}
const percentage=(x:number|null)=>x===null?'—':`${Math.round(x*100)}%`;
function compareMetrics(scores:ReturnType<typeof trials>,strategy:Strategy) {
  const rows=[
    ['RMSE',value(scores.a.rmse,3),value(scores.b.rmse,3)],
    ['MAE',value(scores.a.mae,3),value(scores.b.mae,3)],
    ['Coverage within 3 km',percentage(scores.a.spatialCoverage),percentage(scores.b.spatialCoverage)],
    ['Mean GP spread',value(scores.a.meanUncertainty,3),value(scores.b.meanUncertainty,3)],
  ];
  const delta=(scores.b.rmse??0)-(scores.a.rmse??0);
  const change=Math.abs(delta)<.0005?'RMSE is tied to three decimals.':`${strategies[strategy]} RMSE is ${Math.abs(delta).toFixed(3)} ${delta<0?'lower':'higher'} than yours.`;
  return `<div class="reading-label">Paired trial</div><p class="note">${state.sensors.length} sensors each · budget ${state.budget} · same ${scores.count} withheld cells · seed ${seed}</p>
    <table><thead><tr><th scope="col">Metric</th><th scope="col">Your layout</th><th scope="col">${strategies[strategy]}</th></tr></thead>
    <tbody>${rows.filter(row=>state.method==='gp'||row[0]!=='Mean GP spread').map(([label,a,b])=>`<tr><th scope="row">${label}</th><td>${a}</td><td>${b}</td></tr>`).join('')}</tbody></table>
    <p class="note pair-note">${change}</p>`;
}

const budgetPlot=byId<HTMLCanvasElement>('budget-plot');
let benchmark:Benchmark|undefined,loadingBenchmark=false;
async function paintBenchmark(){
  if(!byId<HTMLDetailsElement>('budget-benchmark').open||mode!=='sensors')return;
  const note=byId('benchmark-note');
  if(!benchmark){
    if(loadingBenchmark)return;
    loadingBenchmark=true;
    try{
      const response=await fetch(new URL('./data/model/benchmark.json',document.baseURI));
      if(!response.ok)throw new Error('Benchmark unavailable');
      benchmark=await response.json() as Benchmark;
    }catch{note.textContent='The precomputed benchmark could not be loaded.';return;}
    finally{loadingBenchmark=false;}
  }
  drawBenchmark(budgetPlot,benchmark,state.method,state.budget);
  note.textContent=`Frozen 2021–2025 benchmark · ${benchmark.dates.length} dates × ${benchmark.seeds.length} seeds · ${methods[state.method]}. The current trial is reported separately.`;
  const selected=benchmark.rows.filter(row=>row.budget===state.budget&&row.method===state.method);
  byId('benchmark-at-budget').textContent=`At ${state.budget} sensors · ${benchmarkLegend.map(s=>`${s.name} ${value(selected.find(r=>r.strategy===s.id)?.rmse??null,3)}`).join(' · ')}`;
}
new ResizeObserver(()=>{if(benchmark&&byId<HTMLDetailsElement>('budget-benchmark').open&&mode==='sensors')drawBenchmark(budgetPlot,benchmark,state.method,state.budget);}).observe(budgetPlot);

function paintSensors() {
  ensureExperiment();
  if(!sensorMap){
    sensorMap=mapView(simulation.grid,relief,sensorAction,'Interactive sensor placement grid');
    otherSensors=mapView(simulation.grid,relief,n=>{state.cell=n;save();paintSensors();},'Comparison layout grid');
    byId('sensor-map').append(sensorMap.root);byId('sensor-compare').append(otherSensors.root);
  }
  const hasReadings=state.sensors.length>0;
  const uncertainty=hasReadings&&sensorViewUncertainty&&state.method==='gp';
  byId('experiment-map-label').textContent=hasReadings?'Your layout':'Public prior · no sensor readings';
  const scoresUpdated=sensorDirty||state.method!==sensorMethod;
  if(scoresUpdated) {
    lastReconstruction=experiment.reconstruct(state.method);
    sensorScore=experiment.evaluate(state.method);
    const pct=!hasReadings||sensorScore.spatialCoverage===null?'—':`${Math.round(sensorScore.spatialCoverage*100)}%`;
    byId('metrics').innerHTML=`
      <div class="metric-head"><strong>${state.budget-state.sensors.length}</strong><span>of ${state.budget} sensors available</span></div>
      <dl class="metric-list">
        <div><dt>Coverage within 3 km</dt><dd>${pct}</dd></div>
        <div><dt>Withheld MAE</dt><dd>${value(hasReadings?sensorScore.mae:null,3)}</dd></div>
        <div><dt>Withheld RMSE</dt><dd>${value(hasReadings?sensorScore.rmse:null,3)}</dd></div>
        <div><dt>Mean GP spread</dt><dd>${value(hasReadings?sensorScore.meanUncertainty:null,3)}</dd></div>
      </dl>${hasReadings?'':'<p class="note">Place a sensor to evaluate reconstruction quality.</p>'}`;
    sensorDirty=false;sensorMethod=state.method;
    benefit();
  }
  const palette=uncertainty?'uncertainty':'water';
  const range:readonly [number,number]=uncertainty?[0,.14]:[0,1];
  const values=uncertainty?lastReconstruction.std!:lastReconstruction.estimate;
  sensorMap.update({values,range,palette,active:state.cell,terrain:state.terrain},state.sensors,moveFrom);
  const paired=competing!==''&&state.sensors.length>0;
  if(competing&&paired) {
    const key=`${experimentFrame}:${competing}:${state.budget}:${state.method}:${state.sensors.length}`;
    const different=peer?.key!==key;
    if(different){
      const what=session(),plan=what.suggest(competing).slice(0,state.sensors.length);
      plan.forEach(n=>what.place(n));
      peer={key,plan,results:what.reconstruct(state.method)};
    }
    const {plan,results}=peer!;
    if(different||scoresUpdated||byId('comparison-metrics').childElementCount===0) {
      const scores=trials(state.sensors,plan);
      byId('sensor-compare-label').textContent=strategies[competing];
      byId('comparison-metrics').innerHTML=compareMetrics(scores,competing);
    }
    otherSensors.update({values:uncertainty?results.std!:results.estimate,range,palette,active:state.cell,terrain:state.terrain},plan);
  }
  byId('sensor-compare-pane').hidden=!paired;
  byId('sensor-maps').classList.toggle('paired',paired);
  byId('comparison-metrics').hidden=!competing;
  if(competing&&!paired)byId('comparison-metrics').textContent='Place at least one sensor to compare layouts with equal sensor counts.';
  pressed('sensor-terrain',state.terrain);
  void paintBenchmark();
  byId('experiment-map-label').textContent=strategy==='manual'?'Your layout':strategies[strategy];
  byId('sensors-date').textContent=`${showDate(frame.date)} / ${scenarioNames[frame.scenario]}`;
  const uncertaintyToggle=byId<HTMLButtonElement>('reveal-uncertainty');
  uncertaintyToggle.disabled=state.method==='idw';
  uncertaintyToggle.title=state.method==='idw'?'Gaussian process provides an uncertainty layer.':'Show GP posterior standard deviation';
  uncertaintyToggle.textContent=uncertainty?'Show reconstruction':'Show uncertainty';
  pressed('reveal-uncertainty',uncertainty);
  pressed('move',moving);
  byId('move-help').textContent=moving?'Select a sensor, then select an empty cell.':'Select a sensor again to remove it.';
  paintLegend('sensor-legend',palette,range[0],range[1],'unitless',uncertainty?'GP reconstruction spread · synthetic':hasReadings?'Reconstructed moisture state · synthetic':'Public simulated moisture prior · no observations');
  select('strategy',strategy);select('budget',state.budget);select('method',state.method);select('compare-strategy',competing);
}

function render(){
  seenFrame();
  if(ready&&mode==='beneath')paintEnvironment();
  if(ready&&mode==='sensors')paintSensors();
  renderTimeline();
  refreshCaption();
  configureLandscape();
}

function download(canvas:HTMLCanvasElement,name:string){
  canvas.toBlob(blob=>{
    if(!blob){announce('The download could not be created.');return;}
    const href=URL.createObjectURL(blob),a=document.createElement('a');
    a.href=href;a.download=name;document.body.append(a);a.click();a.remove();
    window.setTimeout(()=>URL.revokeObjectURL(href),3000);
    announce('Download created.');
  },'image/png');
}

function report(){
  if(!ready||!experiment)return;
  const c=document.createElement('canvas');
  c.width=1600;c.height=1100;
  const ctx=c.getContext('2d')!, score=sensorScore, hasReadings=state.sensors.length>0;
  ctx.fillStyle='#eee8d7';ctx.fillRect(0,0,c.width,c.height);
  ctx.fillStyle='#273729';ctx.fillRect(0,0,1600,285);
  ctx.fillStyle='#e2d4a3';ctx.font='23px system-ui';ctx.fillText('JONKERSHOEK   /   SYNTHETIC FIELD EXPERIMENT',85,84);
  ctx.fillStyle='#f9efd6';ctx.font='69px Georgia';ctx.fillText('The Forest Before the Fire',85,168);
  ctx.font='25px system-ui';ctx.fillText(`${showDate(frame.date)}  ·  ${scenarioNames[frame.scenario]}  ·  ${methods[state.method]}`,85,228);
  const geo=measures(simulation.grid), mapW=640,mapH=mapW*geo.height/geo.width;
  printMap(ctx,relief,simulation.grid,84,320,mapW,mapH,{values:lastReconstruction.estimate,range:[0,1]},state.sensors);
  const scaleY=320+mapH+24;
  const bar=ctx.createLinearGradient(84,0,84+mapW,0);
  for(const stop of legendStops(0,1))bar.addColorStop(stop,heat(stop,'water',0,1));
  ctx.fillStyle=bar;ctx.fillRect(84,scaleY,mapW,12);
  ctx.fillStyle='#28392c';ctx.font='20px system-ui';ctx.textAlign='center';
  for(const stop of legendStops(0,1))ctx.fillText(String(stop),84+stop*mapW,scaleY+36);
  ctx.textAlign='left';ctx.fillText(hasReadings?'Reconstructed moisture state · unitless':'Public simulated prior · no sensor readings',84,scaleY+67);
  ctx.fillStyle='#28392c';ctx.font='43px Georgia';ctx.fillText(strategies[strategy]+' layout',755,418);
  ctx.font='29px system-ui';
  const rows=[`${state.sensors.length} of ${state.budget} sensors  ·  seed ${seed}`,
    `${hasReadings?score.withheld+' withheld cells':'Reconstruction metrics unavailable'}`,
    `Withheld MAE   ${value(hasReadings?score.mae:null,3)}`,`Withheld RMSE   ${value(hasReadings?score.rmse:null,3)}`,
    `Coverage within 3 km   ${!hasReadings||score.spatialCoverage===null?'—':Math.round(score.spatialCoverage*100)+'%'}`,
    `Mean GP spread   ${value(hasReadings?score.meanUncertainty:null,3)}`];
  rows.forEach((s,i)=>ctx.fillText(s,755,489+i*53));
  ctx.fillStyle='#52604e';ctx.font='21px system-ui';
  ['Dimensionless synthetic reference and noisy virtual readings.',
    'Errors and spread apply to this experiment. Nominal GP',
    'intervals undercovered the benchmark reference values.',
    'Coordinates and terrain reflect the simulation grid.'].forEach((s,i)=>ctx.fillText(s,755,854+i*30));
  ctx.font='20px system-ui';ctx.fillText('North up · 200 m elevation contours · Jonkershoek, Western Cape, South Africa',85,1062);
  download(c,`jonkershoek-sensors-${frame.date}.png`);
}
function changeSeason(offset:number) {
  const dates=[0,2,5,8,11],m=Number(state.date.slice(5,7))-1;
  if(offset>0){
    const next=dates.find(t=>t>m)??14;
    changeDate(iso(Date.UTC(epochYear(state.date),next,1)));
  }else{
    const previous=dates.filter(t=>t<m).at(-1)??-4;
    changeDate(iso(Date.UTC(epochYear(state.date),previous,1)));
  }
}

function button(id:string,fn:()=>void){byId<HTMLButtonElement>(id).addEventListener('click',fn);}
function change(id:string,fn:(v:string)=>void){byId<HTMLSelectElement>(id).addEventListener('change',e=>fn((e.target as HTMLSelectElement).value));}
function toggledCopy(hidden:boolean) {
  quiet=hidden;app.classList.toggle('unframed',quiet);byId('restore').hidden=!quiet;
  if(quiet)byId('restore').focus();else byId('hide').focus();
}

document.querySelectorAll<HTMLButtonElement>('[data-mode]').forEach(btn=>btn.addEventListener('click',()=>setMode(btn.dataset.mode as Mode)));
document.querySelectorAll<HTMLButtonElement>('[data-species]').forEach(btn=>btn.addEventListener('click',()=>{lens=Number(btn.dataset.species);render();}));
document.querySelectorAll<HTMLButtonElement>('[data-month]').forEach(btn=>btn.addEventListener('click',()=>changeDate(`${epochYear(state.date)}-${btn.dataset.month}-01`)));
installGeographicLens(geographicDialog,byId<HTMLButtonElement>('geo-toggle'),configureLandscape);
button('inside',()=>{dialog.showModal();configureLandscape();});
button('close-model',()=>dialog.close());
dialog.addEventListener('close',configureLandscape);
button('play',()=>setPlaying(!playing));
button('previous-season',()=>changeSeason(-1));
button('next-season',()=>changeSeason(1));
button('previous-day',()=>changeDate(iso(dateNum(state.date)-dayMs)));
button('next-day',()=>changeDate(iso(dateNum(state.date)+dayMs)));
button('restart',()=>{changeDate(openingDate);lens=null;render();announce('Opening date restored.');});
change('speed',result=>{state.speed=+result;save();});
change('year',year=>{
  const tail=state.date.slice(4),attempt=year+tail;
  changeDate(iso(dateNum(attempt)).slice(0,4)===year&&iso(dateNum(attempt))===attempt?attempt:year+'-02-28');
});
change('date',v=>changeDate(v));
byId<HTMLInputElement>('scrub').addEventListener('input',e=>changeDate(iso(Date.UTC(epochYear(state.date),0,1)+Number((e.target as HTMLInputElement).value)*dayMs)));
button('lens-toggle',()=>{lens=lens===null?0:null;render();if(lens!==null)byId('species-name').parentElement?.querySelector('button')?.focus();});
button('hide',()=>toggledCopy(true));button('restore',()=>toggledCopy(false));
button('fullscreen',()=>{
  if(document.fullscreenElement){void document.exitFullscreen().catch(()=>announce('Fullscreen is unavailable.'));return;}
  void app.requestFullscreen?.().catch(()=>announce('Fullscreen is unavailable.'));
});
document.addEventListener('fullscreenchange',()=>{
  const text=document.fullscreenElement?copy.leaveFullscreen:copy.fullscreen;
  byId('fullscreen').setAttribute('aria-label',text);byId('fullscreen').title=text;
  byId('fullscreen').innerHTML=icon(document.fullscreenElement?'shrink':'fullscreen');
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&quiet)toggledCopy(false);});
button('postcard',()=>{void scene.postcard().then(c=>download(c,`jonkershoek-${state.date}.png`));});
button('sound',()=>{
  const next=!sound;
  void ambience.set(next).then(()=>{
    sound=next;pressed('sound',sound);byId('sound').textContent=sound?'Sound on':'Sound off';
  }).catch(()=>announce('Sound is unavailable in this browser.'));
});
byId<HTMLInputElement>('volume').value=String(state.volume*100);
ambience.setVolume(state.volume);
byId<HTMLInputElement>('volume').addEventListener('input',e=>{state.volume=Number((e.target as HTMLInputElement).value)/100;ambience.setVolume(state.volume);save();});
byId<HTMLInputElement>('low-effects').checked=state.low;
byId<HTMLInputElement>('low-effects').addEventListener('change',e=>{state.low=(e.target as HTMLInputElement).checked;save();configureLandscape();});
button('sync',()=>{
  sync=!sync;
  if(sync&&state.scenario==='historical')state.scenario='extended-dry';
  save();render();
});
change('layer',l=>{state.layer=l as Layer;save();render();});
change('scenario',v=>{state.scenario=v as ScenarioId;if(state.scenario==='historical')sync=false;save();render();});
function january(date:string){
  state.scenario='historical';state.layer='moisture';sync=false;
  byId<HTMLDetailsElement>('trend-detail').open=true;
  changeDate(date);
}
button('jan-early',()=>january('2024-01-05'));button('jan-late',()=>january('2024-01-26'));
byId('trend-detail').addEventListener('toggle',paintTrend);
button('enlarge-chart',()=>{
  chartDialog.showModal();
  paintTrend();
  if(historyData)expandedHistory.set(historyData);
});
button('close-chart',()=>chartDialog.close());
const toggleTerrain=()=>{state.terrain=!state.terrain;save();render();};
button('env-terrain',toggleTerrain);
button('sensor-terrain',toggleTerrain);
byId('budget-benchmark').addEventListener('toggle',()=>{void paintBenchmark();});
change('budget',b=>{
  if(!ready)return;
  const budget=Number(b) as SensorBudget;
  state.budget=budget;
  if(state.sensors.length>budget){
    for(const n of state.sensors.slice(budget))experiment.remove(n);
    state.sensors=state.sensors.slice(0,budget);
    moveFrom=null;moving=false;
    feedback(`Kept the first ${budget} sensors to fit the budget.`);
  }
  experiment.setBudget(budget);
  if(strategy!=='manual'){applySensorPlan(strategy);return;}
  sensorDirty=true;save();paintSensors();
});
change('method',m=>{state.method=m as Method;save();render();});
change('strategy',s=>{
  if(!ready)return;
  if(s==='manual'){strategy=s;paintSensors();}
  else applySensorPlan(s as Strategy);
});
change('compare-strategy',s=>{competing=s as ''|Strategy;render();});
button('move',()=>{if(!ready)return;moving=!moving;moveFrom=null;feedback(moving?'Select a sensor to move.':'Select a cell to place a sensor.');paintSensors();});
button('reset-sensors',()=>{if(!ready)return;experiment.reset();state.sensors=[];strategy='manual';moving=false;moveFrom=null;sensorDirty=true;save();feedback('Layout reset.');paintSensors();});
button('reveal-uncertainty',()=>{if(!ready)return;sensorViewUncertainty=!sensorViewUncertainty;paintSensors();});
button('export-report',report);
byId('benefit').addEventListener('toggle',benefit);
motion.addEventListener('change',()=>{if(motion.matches)setPlaying(false);configureLandscape();});
document.addEventListener('visibilitychange',()=>{lastTick=performance.now();carry=0;ambience.visibility();});
function clock(now:number){
  requestAnimationFrame(clock);
  if(now-lastTick<90)return;
  const delta=Math.min(now-lastTick,250);
  lastTick=now;
  if(!ready||!playing||document.hidden||dialog.open||chartDialog.open||geographicDialog.open)return;
  carry+=delta*state.speed*.0018;
  if(carry>=1){
    const step=Math.floor(carry);
    const next=dateNum(state.date)+step*dayMs;
    carry-=step;
    if(next>end){setPlaying(false);changeDate(iso(end),false);}
    else changeDate(iso(next),false);
  }
  if(now-readback>=650){
    app.dataset.renderCount=String(scene.renderCount);
    readback=now;
  }
}
requestAnimationFrame(clock);
render();

async function startExperience() {
  try {
    announce(copy.loading);
    if(invalidDatasetRequest)throw new Error(invalidDatasetRequest);
    input=await loadVerifiedDataset(dataset,new URL(document.baseURI));
    simulation=createSimulation(input.assets,input.coefficients);
    relief=makeRelief(input.assets.terrain);
    ready=true;app.dataset.ready='true';
    announce('The landscape is ready.');
    render();
    void checkResearchLink();
  } catch(error) {
    console.error(error);
    const problem=document.createElement('p');
    problem.className='failure';problem.textContent=invalidDatasetRequest||copy.loadError;
    app.prepend(problem);announce(copy.loadError);setPlaying(false);
  }
}
void startExperience();

import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {createSimulation,createSensorExperiment,loadModelAssets,sensorBudgets} from '../dist/model/index.js';
import {northExposure} from '../dist/model/grid.js';

const {assets,coefficients}=await loadModelAssets(new URL('../public/data/',import.meta.url),
  async url=>({ok:true,json:async()=>JSON.parse(await readFile(url,'utf8'))}));
const historical=createSimulation(assets,coefficients);
const mean=values=>values.reduce((sum,v)=>sum+v,0)/values.length;
const bounded=(values,lo,hi)=>values.every(v=>Number.isFinite(v)&&v>=lo-1e-7&&v<=hi+1e-7);

test('all 1,826 days have bounded states across the 144 simulation cells',()=>{
  assert.equal(historical.dates.length,1826);
  for(const date of historical.dates){
    const f=historical.at(date),c=coefficients.moisture;
    assert.equal(f.moisture.length,144);
    assert.ok(bounded(f.moisture,c.minimum,1));
    assert.ok(bounded(f.uncertainty,c.uncertaintyFloor,c.uncertaintyCeiling));
    assert.ok(bounded(f.growthPotential,0,1));
    assert.equal(f.evidenceType,'synthetic_simulation_state');
  }
  for(const date of ['2021-02-30','2026-01-01','2021-1-01'])assert.throws(()=>historical.at(date),RangeError);
  assert.throws(()=>historical.at('2021-01-01','invalid'),RangeError);
});

test('missing observations stay missing and increase uncertainty',()=>{
  const edited=structuredClone(assets);
  edited.vegetation.rows=[];
  edited.daily.rows[0][4]=null;
  edited.daily.rows[0][5]=null;
  edited.daily.rows[0][6]=null;
  const f=createSimulation(edited,coefficients).at('2021-01-01');
  assert.equal(f.environment.vpdKpa,null);
  assert.equal(f.environment.forcingPrecipitationMm,null);
  assert.ok(f.ndmi.every(Number.isNaN));
  assert.ok(f.opticalObservationMonths.every(x=>x===null));
  assert.ok(f.opticalAgeDays.every(x=>x===65535));
  assert.ok(mean(f.uncertainty)>mean(historical.at(f.date).uncertainty));
  assert.ok(bounded(f.moisture,coefficients.moisture.minimum,1));
});

test('daily and optical states exclude future inputs and immature composite months',()=>{
  const edited=structuredClone(assets);
  const january=edited.vegetation.rows[0];
  january.ndvi=january.ndvi.map(x=>x===null?null:0.99);
  january.ndmi=january.ndmi.map(x=>x===null?null:0.99);
  edited.daily.rows[31][4]+=100;
  const original=historical.at('2021-01-31');
  const altered=createSimulation(edited,coefficients);
  assert.deepEqual(original,altered.at(original.date));
  assert.ok(original.ndvi.every(Number.isNaN));
  const later=altered.at('2021-02-01');
  assert.ok(later.opticalObservationMonths.includes('2021-01'));
  assert.notDeepEqual(historical.at(later.date).moisture,later.moisture);
  assert.equal(historical.at('2022-12-31').coverAvailable,false);
  assert.equal(historical.at('2023-01-01').coverAvailable,true);
});

test('daily models reject offset dates and inconsistent scene provenance',()=>{
  const shifted=structuredClone(assets);
  shifted.chirps.rows[14][0]='2020-12-31';
  assert.throws(()=>createSimulation(shifted,coefficients),/UTC axis/);
  const invalid=structuredClone(assets);
  invalid.vegetation.rows[0].scene_ids.push('outside-month');
  assert.throws(()=>createSimulation(invalid,coefficients),/outside composite month/);
});

test('rain replenishes moisture and atmospheric demand accelerates drying',()=>{
  const dry=historical.compare('2023-07-31','extended-dry');
  const wet=historical.compare('2023-07-31','wet-season');
  const drying=historical.compare('2023-03-31','higher-drying');
  assert.ok(dry.meanDelta<0);
  assert.ok(wet.meanDelta>0);
  assert.ok(drying.meanDelta<0);
  assert.equal(dry.counterfactual.environment.regionalPrecipitationMm,dry.historical.environment.regionalPrecipitationMm);
  assert.ok(dry.counterfactual.environment.forcingPrecipitationMm<dry.historical.environment.forcingPrecipitationMm);
  assert.equal(dry.counterfactual.environment.forcingKind,'counterfactual');
  assert.equal(historical.at(dry.historical.date).environment.forcingKind,'historical_reanalysis');
  assert.ok(mean(dry.counterfactual.uncertainty)>mean(dry.historical.uncertainty));
});

test('delay conserves supported rainfall and counterfactuals stop assimilating later historical NDMI',()=>{
  const rain=historical.dates.filter(date=>date>='2023-04-01'&&date<='2023-09-30')
    .map(date=>[historical.at(date,'historical').environment.forcingPrecipitationMm,
      historical.at(date,'delayed-rain').environment.forcingPrecipitationMm]);
  assert.ok(rain.every(pair=>pair.every(v=>v!==null)));
  assert.ok(Math.abs(mean(rain.map(p=>p[0]))-mean(rain.map(p=>p[1])))<1e-9);
  const past=historical.at('2023-03-31','delayed-rain');
  assert.deepEqual(past.moisture,historical.at(past.date).moisture);
  assert.equal(past.counterfactual,false);
  const later=historical.at('2023-10-01','delayed-rain');
  assert.deepEqual(later.opticalObservationMonths,past.opticalObservationMonths);
  assert.equal(later.counterfactual,true);
});

test('NDVI remains independent of the moisture proxy',()=>{
  const a=historical.at('2024-01-05'),b=historical.at('2024-01-26');
  assert.deepEqual(a.ndvi,b.ndvi);
  assert.ok(mean(a.moisture)-mean(b.moisture)>0.05);
});

test('topography remains spatial while regional weather has point support',()=>{
  const f=historical.at('2023-07-15');
  const t=historical.topography();
  assert.equal(t.elevation.length,f.moisture.length);
  assert.ok(Math.max(...t.elevation)-Math.min(...t.elevation)>300);
  assert.ok(Math.max(...f.moisture)-Math.min(...f.moisture)>0.01);
  assert.ok(northExposure(25,0)>northExposure(25,180));
  assert.equal(northExposure(null,0),0);
  assert.deepEqual(historical.climateSupport(),assets.daily.grid_centres_lon_lat);
});

test('reset and reinitialisation reproduce outputs without changing source inputs',()=>{
  const raw=JSON.stringify(assets),settings=JSON.stringify(coefficients);
  const s=createSimulation(assets,coefficients);
  s.setScenario('extended-dry');
  const a=s.at('2023-07-31');
  s.reset();
  assert.deepEqual(s.at(a.date),historical.at(a.date));
  s.setScenario('extended-dry');
  assert.deepEqual(s.at(a.date),a);
  a.moisture.fill(0);
  assert.deepEqual(s.at(a.date),createSimulation(assets,coefficients).at(a.date,'extended-dry'));
  assert.equal(JSON.stringify(assets),raw);
  assert.equal(JSON.stringify(coefficients),settings);
});

const sensorFrame=historical.at('2023-07-15');
const sensors=(seed,budget)=>createSensorExperiment(sensorFrame,coefficients.sensor,seed,budget);

test('budget enforcement includes placement, repeated locations, removal and reset',()=>{
  for(const budget of sensorBudgets) {
    const trial=sensors(123,budget),plan=trial.suggest('distributed');
    assert.equal(new Set(plan).size,budget);
    trial.autoPlace('distributed').forEach(r=>assert.deepEqual(trial.place(r.cell),r));
    assert.throws(()=>trial.place( Array.from({length:144},(_,i)=>i).find(i=>!plan.includes(i)) ),/exhausted/);
    assert.ok(trial.remove(plan[0]));
    assert.equal(trial.readings().length,budget-1);
    trial.reset();
    assert.deepEqual(trial.readings(),[]);
  }
  const trial=sensors(1,3);
  assert.throws(()=>trial.setBudget(2),RangeError);
  assert.throws(()=>trial.place(-1),RangeError);
  trial.autoPlace('random');
  assert.throws(()=>trial.setBudget(1),RangeError);
});

test('placement uses public priors and geometry independently of hidden truth and readings',()=>{
  const one=sensors(99,20),two=sensors(101,20);
  assert.equal(one.evidenceType,'synthetic_sensor_experiment');
  assert.equal(Object.keys(one).some(k=>/reference|noisy|truth/i.test(k)),false);
  for(const strategy of ['uncertainty','distributed','random'])assert.deepEqual(one.suggest(strategy,12),two.suggest(strategy,12));
  assert.notDeepEqual(one.autoPlace('random',12),two.autoPlace('random',12));
  assert.deepEqual(one.suggest('uncertainty'),two.suggest('uncertainty'));
  assert.deepEqual(one.readings(),sensors(99,20).autoPlace('random',12));
});

test('reconstruction stays bounded and evaluation excludes the sampled cells',()=>{
  const trial=sensors(78,20);
  assert.deepEqual(trial.reconstruct('idw').estimate,sensorFrame.moisture);
  trial.autoPlace('uncertainty');
  for(const method of ['gp','idw']){
    const estimate=trial.reconstruct(method),score=trial.evaluate(method);
    assert.equal(estimate.evidenceType,'synthetic_reconstruction');
    assert.ok(bounded(estimate.estimate,0,1));
    assert.equal(score.withheld,124);
    assert.ok(score.rmse>=score.mae&&score.mae>0);
    assert.ok(score.spatialCoverage>0&&score.spatialCoverage<=1);
    if(method==='gp'){
      assert.ok(bounded(estimate.std,0,1));
      assert.ok(score.intervalCoverage95>=0&&score.intervalCoverage95<=1);
    }else{
      assert.equal(estimate.std,null);
      assert.equal(score.intervalCoverage95,null);
    }
    assert.deepEqual(score,trial.evaluate(method));
  }
});

test('benchmark holdout stays fixed and cannot be instrumented',()=>{
  const withheld=[0,1,2,3];
  const trial=createSensorExperiment(sensorFrame,coefficients.sensor,78,3,withheld);
  assert.throws(()=>trial.place(2),/reserved/);
  trial.place(4);
  assert.equal(trial.evaluate('gp').withheld,4);
  assert.throws(()=>createSensorExperiment(sensorFrame,coefficients.sensor,78,3,[4,4]),/holdout/);
});

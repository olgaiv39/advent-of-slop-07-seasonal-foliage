import assert from 'node:assert/strict';
import {readFile,writeFile} from 'node:fs/promises';
import {createSimulation,createSensorExperiment,sensorBudgets} from '../dist/model/index.js';

const root=new URL('../public/data/',import.meta.url);
const read=async f=>JSON.parse(await readFile(new URL(f,root),'utf8'));
const [daily,vegetation,terrain,chirps,provenance,coefficients]=await Promise.all([
  'daily.json','vegetation.json','terrain.json','chirps.json','provenance.json','model/coefficients.json',
].map(read));
const simulation=createSimulation({daily,vegetation,terrain,chirps,provenance},coefficients);
const dates=['2023-02-15','2023-07-15','2024-11-15'];
const seeds=Array.from({length:12},(_,i)=>17011+i*193);
const strategies=['random','distributed','uncertainty','manual-example'];
const methods=['idw','gp'];
// Predeclared, nested example of a participant's choices. Entries are 12 × 12 cell IDs.
const manual=[65,30,109,4,137,19,119,72,48,90,35,3,111,12,126,56,105,24,83,141];
const stats=new Map();
const round=(x,places=6)=>x===null?null:Number(x.toFixed(places));
const avg=vector=>vector.reduce((a,b)=>a+b,0)/vector.length;
const key=(strategy,budget,method)=>`${strategy}/${budget}/${method}`;

for(const date of dates) {
  const frame=simulation.at(date);
  for(const seed of seeds) {
    const planning=createSensorExperiment(frame,coefficients.sensor,seed,20);
    const plans=strategies.map(strategy=>strategy==='manual-example'?manual:planning.suggest(strategy,seed^0x7d89));
    const sites=new Set(plans.flat());
    const withheld=Array.from({length:frame.moisture.length},(_,i)=>i).filter(i=>!sites.has(i));
    for(const [index,strategy] of strategies.entries())for(const budget of sensorBudgets) {
      const session=createSensorExperiment(frame,coefficients.sensor,seed,budget,withheld);
      plans[index].slice(0,budget).forEach(n=>session.place(n));
      for(const method of methods) {
        const score=session.evaluate(method);
        assert.equal(score.withheld,withheld.length);
        const id=key(strategy,budget,method),values=stats.get(id)??[];
        values.push(score);stats.set(id,values);
      }
    }
  }
}
const rows=[];
for(const method of methods)for(const strategy of strategies) {
  let prior=null;
  for(const budget of sensorBudgets) {
    const observations=stats.get(key(strategy,budget,method));
    const count=observations.reduce((n,r)=>n+r.withheld,0);
    const pooled=select=>observations.reduce((sum,r)=>sum+select(r)*r.withheld,0)/count;
    const mae=pooled(r=>r.mae),rmse=Math.sqrt(pooled(r=>r.rmse**2));
    const row={method,strategy,budget,replicates:observations.length,totalWithheld:count,
      mae:round(mae),rmse:round(rmse),spatialCoverage:round(pooled(r=>r.spatialCoverage)),
      meanUncertainty:method==='gp'?round(pooled(r=>r.meanUncertainty)):null,
      empirical95Coverage:method==='gp'?round(pooled(r=>r.intervalCoverage95)):null,
      deltaRmsePerAddedSensor:prior?round((prior.rmse-rmse)/(budget-prior.budget)):null};
    rows.push(row);prior={budget,rmse};
  }
}
const competitive=[];
for(const budget of sensorBudgets)for(const method of methods) {
  const scores=Object.fromEntries(strategies.map(s=>[s,stats.get(key(s,budget,method))]));
  const outright=Object.fromEntries(strategies.map(s=>[s,0]));let ties=0;
  for(let trial=0;trial<dates.length*seeds.length;trial++) {
    const best=Math.min(...strategies.map(s=>scores[s][trial].rmse));
    const winners=strategies.filter(s=>Math.abs(scores[s][trial].rmse-best)<1e-10);
    if(winners.length===1)outright[winners[0]]++;else ties++;
  }
  competitive.push({method,budget,outright,ties});
}
const scenarioTrials=[['extended-dry','2023-07-31'],['delayed-rain','2023-05-05'],
  ['wet-season','2023-07-31'],['higher-drying','2023-03-31']].map(([scenario,date])=>{
  const data=simulation.compare(date,scenario);
  return {scenario,date,historicalMean:round(avg(data.historical.moisture)),counterfactualMean:round(avg(data.counterfactual.moisture)),
    delta:round(data.meanDelta), historicalUncertainty:round(avg(data.historical.uncertainty)),counterfactualUncertainty:round(avg(data.counterfactual.uncertainty))};
});
const historicalExtent=dates.map(date=>{
  const f=simulation.at(date);
  return {date,minMoisture:round(Math.min(...f.moisture)),maxMoisture:round(Math.max(...f.moisture)),
    meanMoisture:round(avg(f.moisture)),meanUncertainty:round(avg(f.uncertainty)),
    meanMaturedNDVI:round(avg([...f.ndvi].filter(Number.isFinite)))};
});
const growthSeparation=(() => {
  const before=simulation.at('2024-01-05'), after=simulation.at('2024-01-26');
  return {start:before.date,end:after.date, startNdvi:round(avg([...before.ndvi].filter(Number.isFinite))),
    endNdvi:round(avg([...after.ndvi].filter(Number.isFinite))),startMoisture:round(avg(before.moisture)),endMoisture:round(avg(after.moisture))};
})();
const report={schemaVersion:1,evidenceType:'synthetic_sensor_experiment',dates,seeds,manualExampleCells:manual,
  coverageDefinition:'fraction of withheld cell centres within 3 km of at least one active sensor',
  gpCoverageDefinition:'empirical fraction of withheld synthetic reference values within posterior mean ±1.96 posterior standard deviations',
  summary:'Mean absolute and pooled root mean squared errors on the common holdout per trial, excluding the union of all level-20 sensor plans. All values are dimensionless.',
  rows,competitive,scenarioTrials,historicalExtent,growthSeparation};
const output=JSON.stringify(report,null,2)+'\n';
const destination=new URL('model/benchmark.json',root);
if(process.argv.includes('--check')) assert.equal(await readFile(destination,'utf8'),output,'Benchmark reproducibility');
else await writeFile(destination,output);
console.log(`Evaluated ${dates.length*seeds.length} paired trials per method, strategy and budget.`);
console.log(JSON.stringify({scenarios:scenarioTrials,green:growthSeparation}));

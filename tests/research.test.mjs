import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createSimulation, loadModelAssets, createSensorExperiment } from '../dist/model/index.js';
import { clearFailure, configuration, coordinate, experimentFragment, fromFragment, placement,
  runExperiment, validateConfiguration } from '../dist/model/research.js';
import { budgetStudy, calibration, guidedSelection, sensitivity } from '../dist/model/research-analysis.js';
import { evidence, experimentCsv, notebookText, readNotebook, reportHtml } from '../dist/model/research-export.js';

const {assets,coefficients}=await loadModelAssets(new URL('../public/data/',import.meta.url),
  async url=>new Response(await readFile(url)));
const sim=createSimulation(assets,coefficients), settings=coefficients.sensor;
const setup=guidedSelection('silence');
const base=configuration(sim,settings,setup);
const result=runExperiment(sim,settings,base);
const setFailure=(changes,d=base)=>({...d,failure:{...clearFailure(),...changes}});

test('canonical JSON and URL round trips reproduce configuration, coordinates and all results',()=>{
  const text=JSON.stringify(base);
  assert.equal(JSON.stringify(validateConfiguration(JSON.parse(text),sim)),text);
  const fragment=experimentFragment(base);
  const decoded=fromFragment(fragment,sim);
  assert.equal(experimentFragment(decoded),fragment);
  assert.deepEqual(runExperiment(sim,settings,decoded),result);
  assert.deepEqual(decoded.sensors.map(({cell})=>coordinate(sim.grid,cell)),base.sensors);
});

test('reject invalid imports, tampered forcing, coordinates and held-out sensor IDs',()=>{
  const changes=[
    {schemaVersion:2},{modelVersion:'future'},{datasetVersion:'unknown'},{seed:-1},{seed:2**32},
    {date:'2024-02-31'},{date:'2018-01-02'},{scenario:'custom'},{layer:'humidity'},{method:'foo'},{budget:2},
    {forcing:{...base.forcing,rainMm:2000}},{sensors:[{...base.sensors[0],latitude:0}]},
    {sensors:[base.sensors[0],base.sensors[0]]},{withheld:[base.sensors[0].cell]},{withheld:[]},
    {failure:{...base.failure,bias:Infinity}},{failure:{...base.failure,offline:[base.withheld[0]]}},
  ];
  for(const delta of changes)assert.throws(()=>validateConfiguration({...base,...delta},sim));
  for(const hash of ['#experiment=!', '#experiment='+btoa('[]'),'#experiment='+'a'.repeat(6001)])
    assert.throws(()=>fromFragment(hash,sim));
});

test('individual, cluster and region failures remain missing on the fixed paired cohort',()=>{
  assert.equal(result.baseline.metrics.active,15);
  assert(result.degraded.metrics.active<15);
  assert(result.degraded.observations.some(o=>o.status==='cluster dropout'&&o.value===null));
  assert.deepEqual(result.baseline.evaluation.map(r=>r.cell),base.withheld);
  assert.deepEqual(result.degraded.evaluation.map(r=>r.cell),base.withheld);
  const one=runExperiment(sim,settings,setFailure({offline:[base.sensors[0].cell]}));
  assert.equal(one.degraded.metrics.active,14);
  assert.equal(one.degraded.observations[0].value,null);
  assert.equal(one.degraded.observations[0].status,'individual failure');
  const region=runExperiment(sim,settings,setFailure({region:'northwest'}));
  for(const o of region.degraded.observations.filter(o=>o.cell%12<6&&Math.floor(o.cell/12)<6)){
    assert.equal(o.status,'regional outage');assert.equal(o.value,null);
  }
  assert.deepEqual(runExperiment(sim,settings,setFailure({})).degraded,result.baseline);
});

test('dropout is deterministic and has no imputed results when all sensors disappear',()=>{
  const d=setFailure({dropout:.3});
  const first=runExperiment(sim,settings,d);
  assert.deepEqual(runExperiment(sim,settings,d),first);
  assert.notDeepEqual(runExperiment(sim,settings,{...d,seed:d.seed+1}).degraded.observations,first.degraded.observations);
  const none=runExperiment(sim,settings,setFailure({dropout:1}));
  assert.equal(none.degraded.metrics.active,0);
  assert.equal(none.degraded.metrics.rmse,null);
  assert.equal(none.degraded.metrics.coverage95,null);
  assert.equal(none.degraded.estimate,null);
  assert.equal(none.degraded.std,null);
  assert.equal(none.relativeDegradation,null);
  assert.deepEqual(none.withheld,base.withheld);
});

test('bias and additional noise are bounded, seeded and leave baseline alone',()=>{
  const biased=runExperiment(sim,settings,setFailure({bias:.1}));
  const noisy=runExperiment(sim,settings,setFailure({noiseStd:.07}));
  assert.deepEqual(biased.baseline,result.baseline);
  assert.deepEqual(noisy.baseline,result.baseline);
  biased.degraded.observations.forEach((v,i)=>assert.equal(v.value,Math.min(1,biased.baseline.observations[i].value+.1)));
  assert.notDeepEqual(noisy.baseline.observations,noisy.degraded.observations);
  assert.deepEqual(noisy,runExperiment(sim,settings,setFailure({noiseStd:.07})));
  assert(noisy.degraded.observations.every(v=>v.value>=0&&v.value<=1));
});

test('stale readings use the earlier synthetic state or remain unavailable',()=>{
  const delay=runExperiment(sim,settings,setFailure({delayDays:7}));
  const old=configuration(sim,settings,{...base,date:'2024-01-19',cells:base.sensors.map(s=>s.cell),failure:clearFailure()});
  const oldResult=runExperiment(sim,settings,old);
  assert.deepEqual(delay.degraded.observations.map(r=>r.value),oldResult.baseline.observations.map(r=>r.value));
  assert(delay.degraded.observations.every(r=>r.date==='2024-01-19'&&r.ageDays===7));
  const omitted=runExperiment(sim,settings,setFailure({delayDays:7,stalePolicy:'omit'}));
  assert.equal(omitted.degraded.metrics.active,0);
  const early=configuration(sim,settings,{...base,date:'2021-01-01',failure:{...clearFailure(),delayDays:1}});
  assert(runExperiment(sim,settings,early).degraded.observations.every(r=>r.status==='no earlier observation'));
});

test('placement never receives synthetic reference amplitudes and evaluation rejects leakage',()=>{
  const frame=sim.at(base.date,base.scenario);
  for(const plan of ['random','distributed','uncertainty','integrated']){
    const choose=(s)=>placement(frame,s,plan,20,base.seed);
    assert.deepEqual(choose(settings),choose({...settings,referenceBroadStd:1,referenceLocalStd:1}));
  }
  const trial=createSensorExperiment(frame,settings,base.seed,base.budget,base.withheld);
  assert.throws(()=>trial.place(base.withheld[0]));
  assert.throws(()=>trial.evaluateReadings('gp',[{cell:base.withheld[0],value:.3}],base.withheld));
  assert.throws(()=>trial.evaluateReadings('gp',[],[base.sensors[0].cell]));
  assert.equal(runExperiment(sim,settings,{...base,method:'idw'}).baseline.metrics.coverage95,null);
});

test('all budgets, including fifteen, compare strategies across paired seeds',()=>{
  const study=budgetStudy(sim,coefficients,base);
  assert.equal(study.points.length,24);
  assert.equal(study.records.length,192);
  assert(study.points.some(p=>p.budget===15));
  for(const s of study.seeds){
    const runs=study.records.filter(r=>r.seed===s);
    assert.equal(new Set(runs.map(r=>r.withheld)).size,1);
    assert(runs.every(r=>r.baseline.evaluated===r.withheld&&(r.degraded.active===0||r.degraded.evaluated===r.withheld)));
  }
  assert.deepEqual(budgetStudy(sim,coefficients,base),study);
  assert.equal(study.points.find(p=>p.plan==='random'&&p.budget===20).reductionVsRandom,0);
});

test('rescaling is fitted on disjoint dates and seeds, and raw evaluation is retained',()=>{
  const study=calibration(sim,coefficients,base);
  const scenes=new Set(study.fit.map(s=>s.date)),seeds=new Set(study.fit.map(s=>s.seed));
  assert(study.evaluation.every(s=>!scenes.has(s.date)&&!seeds.has(s.seed)));
  const selected=study.diagnostics.at(-1),q=selected.curve.at(-1);
  assert.equal(q.nominal,.95);
  assert(q.raw>=0&&q.raw<=1&&q.corrected>=0&&q.corrected<=1);
  assert.equal(selected.residualBins.reduce((sum,n)=>sum+n.count,0),selected.evaluationCells);
  assert.equal(selected.uncertainty.reduce((sum,n)=>sum+n.count,0),selected.evaluationCells);
  assert(Math.abs(q.correctedWidth-q.rawWidth*selected.scale)<1e-12);
});

test('sensitivity leaves the baseline simulation untouched and ranks bounded reproducible trials',()=>{
  const baseline=sim.at(base.date,base.scenario).moisture.slice();
  const a=sensitivity(assets,coefficients,sim,base),b=sensitivity(assets,coefficients,sim,base);
  assert.deepEqual(a,b);
  assert.equal(a.oneAtATime.length,5);
  assert.equal(a.joint.length,12);
  assert(a.oneAtATime.some(p=>p.moistureSpan>0));
  assert.equal(a.oneAtATime.find(p=>p.id==='noiseStd').moistureSpan,0);
  assert.deepEqual(sim.at(base.date,base.scenario).moisture,baseline);
});

test('independent exports and notebook preserve evidence and recover valid legacy-independent entries',()=>{
  const identity={
    applicationRevision:'91b27491993f5801298bbd4265e27ba7ee001cc5',
    manifestSha256:'a43d211f5209da819490c5f7d7ba6cf00155e42cfab847804841176fb06def64',
    coefficientsSha256:'9d497b00fd96a32a96668147b2900b07d21069d78fa2638c87dbb3405c23d2b0',
  };
  const json=evidence('Test experiment',base,result,{},identity);
  assert.equal(json.schemaVersion,2);
  assert.deepEqual(JSON.parse(JSON.stringify(json)).configuration,base);
  assert.equal(json.configuration.schemaVersion,1);
  assert.equal(json.provenance.applicationRevision,identity.applicationRevision);
  assert.equal(json.provenance.manifestSha256,identity.manifestSha256);
  assert.equal(json.provenance.coefficientsSha256,identity.coefficientsSha256);
  assert.match(json.provenance.manifest,new RegExp('/blob/'+identity.applicationRevision+'/'));
  assert.equal(evidence('Unstamped preview',base,result).provenance.applicationRevision,null);
  assert.equal(json.provenance.evidenceType,'synthetic_sensor_experiment');
  const csv=experimentCsv(' \t=1+2',base,result,sim.grid);
  assert(csv.includes(`"' \t=1+2"`));
  assert(csv.includes('"cluster dropout"'));
  assert(csv.includes('"relativeRmseDegradation"'));
  assert.match(reportHtml('<img onerror=alert(1)>',base,result,sim.grid,{},'https://example.test/'),/&lt;img onerror=alert\(1\)&gt;/);
  const notes=[{id:'controlled-test',title:'Test',created:'2024-01-26T00:00:00.000Z',configuration:base}];
  assert.deepEqual(readNotebook(notebookText(notes),sim).entries,notes);
  assert.equal(readNotebook('{',sim).warning,true);
  assert.equal(readNotebook(JSON.stringify({version:0,sensors:[1,2]}),sim).entries.length,0);
  const corrupt=JSON.parse(notebookText(notes));corrupt.entries.push({id:'invalid'});
  assert.equal(readNotebook(JSON.stringify(corrupt),sim).skipped,1);
  assert.deepEqual(readNotebook(JSON.stringify(corrupt),sim).entries,notes);
});

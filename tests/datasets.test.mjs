import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import {createSimulation} from '../dist/model/index.js';
import {datasetUrl,extendedDataset,legacyDataset,loadVerifiedDataset,locationDataset} from '../dist/model/datasets.js';
import {configuration,experimentFragment,fromFragment,scenarios} from '../dist/model/research.js';

const base=new URL('../public/',import.meta.url);
const request=async input=>new Response(await readFile(input));
const old=await loadVerifiedDataset(legacyDataset,base,request);
const current=await loadVerifiedDataset(extendedDataset,base,request);

test('both immutable datasets reproduce historical state and all extension scenario frames',()=>{
  const legacy=createSimulation(old.assets,old.coefficients),extended=createSimulation(current.assets,current.coefficients);
  assert.equal(legacy.dates.length,1826);assert.equal(extended.dates.length,2160);
  assert.deepEqual(extended.dates.slice(0,1826),legacy.dates);
  for(const scenario of scenarios){
    for(const date of legacy.dates)assert.deepEqual(extended.at(date,scenario),legacy.at(date,scenario));
    for(const date of extended.dates.slice(1826)){
      const frame=extended.at(date,scenario);
      assert(frame.moisture.length===144&&frame.moisture.every(x=>Number.isFinite(x)&&x>=0&&x<=1));
      assert(frame.uncertainty.every(x=>Number.isFinite(x)&&x>=0));
      assert(frame.opticalObservationMonths.every(available=>!available||available<date.slice(0,7)));
      assert.equal(frame.environment.chirpsPolygonPrecipitationMm===null,date>extendedDataset.rainThrough);
    }
  }
  const rows=current.assets.vegetation.rows;
  assert.equal(rows.at(-1).month,'2026-11');assert.equal(rows.at(-1).scene_ids.length,2);
  assert.equal(rows.filter(row=>!row.scene_ids.length).length,3);
  assert.equal(rows.slice(0,60).filter((row,i)=>['ndvi_anomaly','ndmi_anomaly'].some(k=>
    JSON.stringify(row[k])!==JSON.stringify(old.assets.vegetation.rows[i][k]))).length,52);
});

test('link identity selects the precise snapshot and never silently migrates',()=>{
  const sim=createSimulation(old.assets,old.coefficients);
  const config=configuration(sim,old.coefficients.sensor,{date:'2024-01-05',scenario:'historical',layer:'moisture',budget:5,
    placement:'distributed',method:'idw',seed:42});
  const address=new URL('https://example.test/forest/');
  assert.equal(locationDataset(address),extendedDataset);
  assert.equal(locationDataset(datasetUrl(address,legacyDataset)),legacyDataset);
  address.hash=experimentFragment(config);
  assert.equal(locationDataset(address),legacyDataset);
  assert.deepEqual(fromFragment(address.hash,sim),config);
  assert.throws(()=>fromFragment(address.hash,createSimulation(current.assets,current.coefficients)),/unsupported/);
  assert.throws(()=>locationDataset(new URL('https://example.test/forest/?dataset=unknown')),/unknown/);
});

test('altered manifest, coefficients and daily payload are refused before simulation',async()=>{
  for(const target of ['provenance.json','model/coefficients.json','daily.json']){
    await assert.rejects(loadVerifiedDataset(extendedDataset,base,async input=>{
      const bytes=await readFile(input);
      return new Response(String(input).endsWith('/'+target)?Buffer.concat([bytes,Buffer.from(' ')]):bytes);
    }),/integrity check failed/);
  }
});

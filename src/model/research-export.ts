import {knownDataset,legacyDataset} from './datasets.js';
import type { Grid } from './data.js';
import type { Simulation } from './moisture.js';
import { clearFailure, coordinate, experimentFragment, validateConfiguration } from './research.js';
import type { Arm, Comparison, Configuration, Metrics } from './research.js';
import type { Studies } from './research-analysis.js';

export const limitations=[
  'The moisture proxy, virtual readings and withheld reference are synthetic and dimensionless. They do not measure physical fuel moisture or field sensor accuracy.',
  'Historical forcing includes ERA5, ERA5-Land, CHIRPS and Sentinel-2 inputs with different spatial and temporal support.',
  'Jonkershoek field LFMC observations cover one site and a small set of non-contemporaneous dates. Sparse historical optical matches limit validation.',
  'Spatial cells and dates share structure. Trial means and empirical coverage are descriptive. Neither experiment nor calibration provides an operational fire forecast.',
];
export const metricLabels:Record<keyof Metrics,string>={active:'Active sensors',evaluated:'Cells scored',rmse:'RMSE',mae:'MAE',
  signed:'Mean signed error',max:'Maximum absolute error',coverage95:'95% interval coverage',meanIntervalWidth:'Mean 95% width',spread:'Mean GP spread'};
export const metricKeys=Object.keys(metricLabels) as (keyof Metrics)[];

export function metric(value:number|null,key?:keyof Metrics) {
  return value===null?'—':key==='active'||key==='evaluated'?String(value):key==='coverage95'?(value*100).toFixed(1)+'%':value.toFixed(4);
}
export function html(value:unknown) {
  return String(value??'').replace(/[&<>"']/g,v=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[v]!));
}

export type ExportIdentity = {
  applicationRevision: string | null;
  manifestSha256?: string;
  coefficientsSha256?: string;
};

export function evidence(title:string,configuration:Configuration,result:Comparison,studies:Studies={},identity?:ExportIdentity) {
  const dataset=knownDataset(configuration.datasetVersion)??legacyDataset;
  const ref = identity?.applicationRevision ?? 'main';
  return {schemaVersion:2,title,configuration,baselineConfiguration:{...configuration,failure:clearFailure()},provenance:{
    studyArea:'Jonkershoek, Western Cape, South Africa',period:dataset.label,start:dataset.start,end:dataset.end,modelVersion:configuration.modelVersion,
    datasetVersion:configuration.datasetVersion,seed:configuration.seed,
    applicationRevision:identity?.applicationRevision ?? null,
    manifestSha256:identity?.manifestSha256 ?? dataset.manifestSha256,
    coefficientsSha256:identity?.coefficientsSha256 ?? dataset.coefficientsSha256,
    manifest:`https://github.com/olgaiv39/advent-of-slop-07-seasonal-foliage/blob/${ref}/public/${dataset.path}/provenance.json`,
    inputs:['ERA5 precipitation and wind','ERA5-Land meteorology and shallow soil water','CHIRPS comparison precipitation',
      'Sentinel-2 NDVI and NDMI','Copernicus DEM GLO-30','ESA WorldCover'],
    evidenceType:'synthetic_sensor_experiment',
  },evaluation:{withheld:configuration.withheld,residual:'prediction minus synthetic reference',units:'dimensionless',
    intervals:'GP latent mean ± 1.96 posterior standard deviations, without clipping interval bounds',
    baseline:'All installed sensors available with nominal synthetic measurement noise',
    failure:'Configured missing, stale or corrupted observations',missing:'Null indicates an unavailable prediction or metric.'},
    reproduction:{
      metricsVerifier:'python3 pipeline/verify_research_export.py jonkershoek-results.json',
      datasetFiles:[`public/${dataset.path}/provenance.json`,`public/${dataset.path}/model/coefficients.json`],
    },
    result,studies,limitations};
}

function csvCell(value:unknown) {
  if(value===null||value===undefined)return '';
  if(typeof value==='number')return Number.isFinite(value)?String(value):'';
  const string=String(value);
  const safe=/^[\s\uFEFF\u200B-\u200F]*[=+@\-＝＋＠－]|^[\t\r\n]/u.test(string)?"'"+string:string;
  return '"'+safe.replaceAll('"','""')+'"';
}

export function experimentCsv(title:string,d:Configuration,data:Comparison,grid:Grid,revision:string|null=null) {
  const rows:unknown[][]=[['experiment','arm','record','simulation_date','scenario','seed','cell_id','longitude_deg','latitude_deg',
    'status','observation_date','age_days','observation_proxy','reconstruction_proxy','residual_proxy','posterior_std_proxy',
    'metric','metric_value']];
  for(const key of ['baseline','degraded'] as const) {
    const arm=data[key],base=[title,key],context=[d.date,d.scenario,d.seed];
    for(const r of arm.observations)rows.push([...base,'sensor',...context,r.cell,r.longitude,r.latitude,r.status,r.date,r.ageDays,
      r.value,arm.estimate?.[r.cell],null,arm.std?.[r.cell],null,null]);
    const residual=new Map(arm.evaluation.map(r=>[r.cell,r]));
    const withheld=new Set(d.withheld);
    for(let i=0;i<grid.shape_rows_cols[0]*grid.shape_rows_cols[1];i++) {
      const r=residual.get(i),site=coordinate(grid,i);
      rows.push([...base,withheld.has(i)?'withheld':'grid',...context,i,site.longitude,site.latitude,
        arm.estimate?withheld.has(i)?'evaluated':'prediction only':'no estimate',null,null,null,
        arm.estimate?.[i],r?.residual,arm.std?.[i],null,null]);
    }
    for(const key of metricKeys)rows.push([...base,'metric',...context,null,null,null,null,null,null,null,null,null,null,key,arm.metrics[key]]);
  }
  rows.push([title,'degraded','metric',d.date,d.scenario,d.seed,null,null,null,null,null,null,null,null,null,null,
    'relativeRmseDegradation',data.relativeDegradation]);
  const snapshot=knownDataset(d.datasetVersion)??legacyDataset;
  return rows.map((r,i)=>[...r,...(i===0?['dataset_version','dataset_start','dataset_end','manifest_sha256','application_revision']:[snapshot.id,snapshot.start,snapshot.end,snapshot.manifestSha256,revision])].map(csvCell).join(',')).join('\r\n')+'\r\n';
}

export const palette = ['#e9eadb','#cfdec5','#a8c8b7','#80ada9','#528aa0','#346682','#24455e','#152f49'];
export function mapSvg(grid:Grid,name:string,arm:Arm,spread=false) {
  const values=spread?arm.std:arm.estimate;
  const [rows,cols]=grid.shape_rows_cols,q=16;
  const color=(x:number)=>palette[Math.max(0,Math.min(palette.length-1,Math.floor(x*(spread?10:1)*palette.length)))]!;
  const tiles=Array.from({length:rows*cols},(_,i)=>`<rect x="${(i%cols)*q}" y="${Math.floor(i/cols)*q}" width="${q}" height="${q}" fill="${values?color(values[i]!):'#e9e4d7'}" stroke="#f8f6ec" stroke-width=".34"/>`).join('');
  const dots=arm.observations.map(s=>{
    const x=(s.cell%cols+.5)*q,y=(Math.floor(s.cell/cols)+.5)*q;
    return s.value===null?`<path d="M${x-4} ${y-4}l8 8m0-8-8 8" stroke="#bd581a" stroke-width="2.8"/>`:
      `<circle cx="${x}" cy="${y}" r="3.1" fill="#192533" stroke="#fff9e4" stroke-width="1.3"/>`;
  }).join('');
  return `<figure class="research-map"><svg viewBox="0 0 ${cols*q} ${rows*q}" role="img" aria-label="${html(name)}"><title>${html(name)}</title>${tiles}${dots}</svg><figcaption>${html(name)}${values?'':' · no estimate'}</figcaption></figure>`;
}

export function metricsTable(a:Arm,b:Arm,titles:readonly [string,string]=['Baseline','Degraded']) {
  return `<table class="research-table"><thead><tr><th scope="col">Metric</th><th scope="col">${html(titles[0])}</th><th scope="col">${html(titles[1])}</th></tr></thead><tbody>${metricKeys.map(key=>`<tr><th scope="row">${metricLabels[key]}</th><td>${metric(a.metrics[key],key)}</td><td>${metric(b.metrics[key],key)}</td></tr>`).join('')}</tbody></table>`;
}

export const planNames={manual:'Manual',random:'Random',distributed:'Distributed',uncertainty:'Prior variance',integrated:'Greedy variance reduction'} as const;

export function budgetChart(study:NonNullable<Studies['budget']>) {
  const lines=Object.keys(planNames).slice(1) as (keyof typeof planNames)[];
  const colors=['#875027','#2d6259','#57669b','#462b65'];
  const max=Math.max(.01,...study.points.map(p=>p.maxRmse))*1.12;
  const x=(n:number)=>45+(n-1)/19*401,y=(v:number)=>150-v/max*125;
  const ticks=[0,1,2,3].map(i=>max*i/3).map(v=>`<path d="M45 ${y(v)}H447" stroke="#cdc8b7"/><text x="40" y="${y(v)+4}" text-anchor="end">${v.toFixed(3)}</text>`).join('');
  const data=lines.map((key,i)=>{
    const rows=study.points.filter(p=>p.plan===key);
    return `<path d="${rows.map((p,j)=>`${j?'L':'M'}${x(p.budget)},${y(p.meanRmse)}`).join(' ')}" fill="none" stroke="${colors[i]}" stroke-width="2.4" stroke-dasharray="${['0','8 3','2 3','8 2 2 2'][i]}"/>`+
      rows.map(p=>`<circle cx="${x(p.budget)}" cy="${y(p.meanRmse)}" r="3.4" fill="${colors[i]}"/>`).join('');
  }).join('');
  return `<figure class="research-chart"><svg viewBox="0 0 465 177" role="img" aria-label="Mean dimensionless RMSE by sensor count. Values are listed in the table."><text x="45" y="12">Mean RMSE</text>${ticks}${data}${[1,3,5,10,15,20].map(n=>`<text x="${x(n)}" y="166" text-anchor="middle">${n}</text>`).join('')}</svg>
    <figcaption class="research-legend">${lines.map((p,i)=>`<span><i style="background:${colors[i]}"></i>${planNames[p]}</span>`).join('')}</figcaption></figure>`;
}

export function reportHtml(title:string,d:Configuration,data:Comparison,grid:Grid,studies:Studies,baseUrl:string,revision:string|null=null) {
  const reproduction=baseUrl+experimentFragment(d);
  const snapshot=knownDataset(d.datasetVersion)??legacyDataset;
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${html(title)}</title>
<style>body{width:min(900px,calc(100% - 32px));margin:28px auto;font:15px/1.5 system-ui;color:#222}h1,h2{font-family:Georgia,serif}h1{font-size:35px}.maps{display:flex;flex-wrap:wrap;gap:16px}figure{margin:0}.research-map{width:205px}.research-chart{max-width:560px}svg{display:block;width:100%;font:11px system-ui}table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:5px 8px;border-bottom:1px solid #ccc}pre{white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px}a{word-break:break-word}@media print{body{margin:0;width:100%;font-size:11pt}svg{print-color-adjust:exact}figure,table{break-inside:avoid}.print{display:none}} </style>
<button class="print" onclick="print()">Print / save as PDF</button><h1>${html(title)}</h1><p>Jonkershoek, Western Cape, South Africa · ${html(d.date)} · ${html(d.scenario)} · seed ${d.seed}</p>
<p>Environmental record ${html(snapshot.label)} · ${snapshot.start} to ${snapshot.end} · ${html(snapshot.id)}</p><p>Dataset manifest SHA-256 <code>${html(snapshot.manifestSha256)}</code>${revision?` · Build ${html(revision)}`:''}</p>
<h2>Sensor map and paired reconstruction</h2><div class="maps">${mapSvg(grid,'Baseline',data.baseline)}${mapSvg(grid,'Degraded',data.degraded)}</div><p>Filled dots show available readings. Crosses mark unavailable sensors. Both maps use the same dimensionless 0–1 scale.</p>
<h2>Comparative metrics</h2>${metricsTable(data.baseline,data.degraded)}<p>${d.withheld.length} fixed evaluation cells. Signed residual is prediction minus synthetic reference. ${data.relativeDegradation===null?'A relative RMSE change is unavailable.':`RMSE changed by ${(data.relativeDegradation*100).toFixed(1)}% against baseline.`}</p>
${studies.budget?`<h2>Sensor budgets</h2>${budgetChart(studies.budget)}`:''}
${studies.calibration?`<h2>Independent interval evaluation</h2><ul>${studies.calibration.diagnostics.map(v=>`<li>${v.budget} sensors · nominal 95%, raw ${metric(v.curve.at(-1)!.raw,'coverage95')}, rescaled ${metric(v.curve.at(-1)!.corrected,'coverage95')}</li>`).join('')}</ul>`:''}
${studies.sensitivity?`<h2>One-at-a-time sensitivity</h2><ul>${studies.sensitivity.oneAtATime.map(v=>`<li>${html(v.name)} · moisture span ${metric(v.moistureSpan)} · RMSE span ${metric(v.rmseSpan)}</li>`).join('')}</ul>`:''}
<h2>Configurations</h2><p>The baseline uses the same date, forcing, method, layout and withheld cells with failure effects disabled.</p>
<details open><summary>Modified configuration</summary><pre>${html(JSON.stringify(d,null,2))}</pre></details>
<details><summary>Baseline configuration</summary><pre>${html(JSON.stringify({...d,failure:clearFailure()},null,2))}</pre></details>
<h2>Interpretation and limitations</h2><ul>${limitations.map(s=>`<li>${html(s)}</li>`).join('')}</ul><h2>Reproduce</h2><p>Open the linked experiment or import its configuration JSON in the research workspace. Check the model and dataset versions and reuse the listed seed and cell IDs.</p><a href="${html(reproduction)}">Open experiment in The Forest Before the Fire</a></html>`;
}

export const notebookKey='jonkershoek-research-notebook-v1';
export type Entry={id:string;title:string;created:string;configuration:Configuration};
export function readNotebook(raw:string|null,sim:Simulation):{entries:Entry[];skipped:number;warning:boolean} {
  if(raw===null)return {entries:[],skipped:0,warning:false};
  try {
    if(raw.length>2_000_000)return {entries:[],skipped:0,warning:true};
    const envelope:unknown=JSON.parse(raw);
    if(!envelope||typeof envelope!=='object'||!('schemaVersion' in envelope)||envelope.schemaVersion!==1||
      !('entries' in envelope)||!Array.isArray(envelope.entries))return {entries:[],skipped:0,warning:true};
    const entries:Entry[]=[],seen=new Set<string>();
    let skipped=Math.max(0,envelope.entries.length-40);
    for(const row of envelope.entries.slice(0,40)) {
      try {
        if(typeof row.id!=='string'||!/^[a-zA-Z0-9-]{1,50}$/.test(row.id)||seen.has(row.id)||typeof row.title!=='string'||
          !row.title.trim()||row.title.length>80||typeof row.created!=='string'||!Number.isFinite(Date.parse(row.created)))throw new Error();
        entries.push({id:row.id,title:row.title,created:row.created,configuration:validateConfiguration(row.configuration,sim,true)});
        seen.add(row.id);
      } catch {skipped++;}
    }
    return {entries,skipped,warning:skipped>0};
  } catch {return {entries:[],skipped:0,warning:true};}
}
export const notebookText=(entries:Entry[])=>JSON.stringify({schemaVersion:1,entries});

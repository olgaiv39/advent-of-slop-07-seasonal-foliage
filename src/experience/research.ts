import {datasetUrl,extendedDataset,knownDataset,loadVerifiedDataset} from '../model/datasets.js';
import {createSimulation} from '../model/moisture.js';
import {notebookConflict,notebookStorage} from './notebook-storage.js';
import './research.css';
import type { Coefficients, EnvironmentalAssets, ScenarioId } from '../model/data.js';
import type { Simulation } from '../model/moisture.js';
import type { Method, SensorBudget } from '../model/sensors.js';
import { budgets, clearFailure, configuration, coordinate, experimentFragment, fromFragment, layers, plans, regions,
  runExperiment, validateConfiguration } from '../model/research.js';
import type { Comparison, Configuration, Failure, Layer, Plan, Region, Selection } from '../model/research.js';
import { budgetChart, evidence, experimentCsv, html, mapSvg, metric, metricsTable, notebookKey,
  planNames, reportHtml } from '../model/research-export.js';
import type { Entry, ExportIdentity } from '../model/research-export.js';
import { guidedSelection, guides } from '../model/research-analysis.js';
import type { BudgetStudy, CalibrationStudy, GuideId, SensitivityStudy, Studies, StudyKind } from '../model/research-analysis.js';
import { layerInfo, layerValues, methods, scenarioNames } from './copy.js';

declare const __FOREST_EXPORT_IDENTITY__: ExportIdentity;

const tabs={reliability:'Reliability',budget:'Budgets',calibration:'Uncertainty',sensitivity:'Sensitivity',notebook:'Notebook'} as const;
type Tab=keyof typeof tabs;
const choices=(list:Record<string,string>)=>Object.entries(list).map(([v,n])=>`<option value="${v}">${html(n)}</option>`).join('');
const options=(list:readonly (string|number)[])=>list.map(v=>`<option>${html(v)}</option>`).join('');
const pct=(v:number|null)=>v===null?'—':(100*v).toFixed(1)+'%';
const fixed=(v:number|null)=>metric(v);
const numeric=(id:string,label:string,min:number,max:number,step:number)=>`<label class="picker">${label}<input id="${id}" type="number" min="${min}" max="${max}" step="${step}" required></label>`;
const action=(id:string,label:string)=>`<button id="${id}" class="chip" type="button">${label}</button>`;

function download(filename:string,body:string,mime:string) {
  const url=URL.createObjectURL(new Blob([body],{type:mime}));
  const link=document.createElement('a');
  link.href=url;link.download=filename;
  document.body.append(link);link.click();link.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),12000);
}

function budgetTable(s:BudgetStudy) {
  return `<div class="research-scroll" tabindex="0" role="region" aria-label="All budget results"><table class="research-table research-dense">
    <thead><tr><th>Plan</th><th>Sensors</th><th>Mean RMSE</th><th>Seed SD</th><th>Gain / sensor</th><th>vs random</th><th>Dropout RMSE</th><th>Dropout scored</th><th>95% coverage</th></tr></thead>
    <tbody>${s.points.map(r=>`<tr><th scope="row">${planNames[r.plan]}</th><td>${r.budget}</td><td>${fixed(r.meanRmse)}</td><td>${fixed(r.sdRmse)}</td><td>${fixed(r.improvementPerSensor)}</td><td>${pct(r.reductionVsRandom)}</td><td>${fixed(r.dropoutRmse)}</td><td>${r.dropoutSupported}/${s.seeds.length}</td><td>${pct(r.coverage95)}</td></tr>`).join('')}</tbody></table></div>`;
}

function calibrationTable(s:CalibrationStudy,budget:number) {
  const q=s.diagnostics.find(d=>d.budget===budget)??s.diagnostics[0]!;
  const x=(n:number)=>38+n*285,y=(n:number)=>124-n*109;
  const series=(key:'raw'|'corrected')=>q.curve.map((v,i)=>`${i?'L':'M'}${x(v.nominal)},${y(v[key])}`).join(' ');
  const plot=`<figure class="research-chart research-calibration"><svg viewBox="0 0 345 155" role="img"
    aria-label="Nominal versus measured coverage. Values are listed in the following table.">
    <text x="38" y="12">Empirical coverage</text><path d="M38 15V124H323" stroke="#babbaa" fill="none"/>
    <path d="M${x(0)} ${y(0)}L${x(1)} ${y(1)}" stroke="#93978a" stroke-dasharray="3 4"/>
    <path d="${series('raw')}" fill="none" stroke="#875027" stroke-width="2.6" stroke-dasharray="6 3"/>
    <path d="${series('corrected')}" fill="none" stroke="#2d6259" stroke-width="2.6"/>
    ${[0,.5,1].map(n=>`<text x="${x(n)}" y="138" text-anchor="middle">${pct(n)}</text><text x="32" y="${y(n)+4}" text-anchor="end">${Math.round(n*100)}</text>`).join('')}
    <text x="180" y="153" text-anchor="middle">Nominal coverage</text>
    </svg><figcaption>Dashed brown · original GP. Solid green · rescaled. Grey diagonal · nominal agreement.</figcaption></figure>`;
  return `<p class="note">${q.budget} sensors · scale ${q.scale.toFixed(3)} · ${q.fitCells} fit and ${q.evaluationCells} evaluation cell trials. Fit dates and evaluation dates and seeds differ. Cells within a trial are correlated.</p>${plot}
    <div class="research-scroll" tabindex="0" role="region" aria-label="Coverage curve values"><table class="research-table">
    <thead><tr><th>Nominal</th><th>Raw coverage</th><th>Rescaled</th><th>Raw width</th><th>Rescaled width</th></tr></thead><tbody>
    ${q.curve.map(v=>`<tr><th scope="row">${pct(v.nominal)}</th><td>${pct(v.raw)}</td><td>${pct(v.corrected)}</td><td>${fixed(v.rawWidth)}</td><td>${fixed(v.correctedWidth)}</td></tr>`).join('')}</tbody></table></div>
    <div class="research-diagnostics">
      <div><h4>Residual distribution</h4>${q.residualBins.map(v=>{
        const title=v.lower===null?`< ${v.upper}`:v.upper===null?`≥ ${v.lower}`:`${v.lower} to < ${v.upper}`;
        return bar(title,v.count,Math.max(...q.residualBins.map(b=>b.count)),String(v.count));
      }).join('')}</div>
      <div><h4>Error versus predicted spread</h4><table class="research-table"><thead><tr><th>Spread quartile</th><th>Mean SD</th><th>MAE</th></tr></thead>
        <tbody>${q.uncertainty.map((v,i)=>`<tr><th scope="row">${i+1} (${v.count})</th><td>${fixed(v.meanStd)}</td><td>${fixed(v.meanAbsoluteError)}</td></tr>`).join('')}</tbody></table></div>
    </div>
    <details><summary>95% coverage by sensor budget</summary><table class="research-table"><thead><tr><th>Sensors</th><th>Raw</th><th>Rescaled</th></tr></thead><tbody>
    ${s.diagnostics.map(v=>`<tr><th scope="row">${v.budget}</th><td>${pct(v.curve.at(-1)!.raw)}</td><td>${pct(v.curve.at(-1)!.corrected)}</td></tr>`).join('')}</tbody></table></details>`;
}

function bar(label:string,value:number|null,max:number,display:string) {
  const percentage=value===null||max<=0?0:Math.min(100,100*value/max);
  return `<div class="research-bar"><span>${html(label)}</span><i aria-hidden="true" style="--measure:${percentage}%"></i><b>${html(display)}</b></div>`;
}

function sensitivityChart(s:SensitivityStudy) {
  const ranked=[...s.oneAtATime].sort((a,b)=>(b.rmseSpan??-1)-(a.rmseSpan??-1));
  const max=Math.max(0,...ranked.map(p=>p.rmseSpan??0));
  const range=(v:SensitivityStudy['jointRmse'])=>v?`${fixed(v.min)} to ${fixed(v.max)} (mean ${fixed(v.mean)})`:'unavailable';
  return `<h4>Ranked change in withheld RMSE</h4>${ranked.map(p=>bar(p.name,p.rmseSpan,max,fixed(p.rmseSpan))).join('')}
    <div class="research-scroll" tabindex="0" role="region" aria-label="One-at-a-time parameter results"><table class="research-table">
    <thead><tr><th>Parameter</th><th>Low → high</th><th>Moisture span</th><th>RMSE at low → high</th></tr></thead><tbody>
    ${ranked.map(p=>`<tr><th scope="row">${p.name}</th><td>${p.low} → ${p.high} ${p.unit}</td><td>${fixed(p.moistureSpan)}</td><td>${fixed(p.lowResult.rmse)} → ${fixed(p.highResult.rmse)}</td></tr>`).join('')}</tbody></table></div>
    <p class="note">Joint Monte Carlo (12 draws) · area-mean moisture ${range(s.jointMoisture)} · RMSE ${range(s.jointRmse)} · ${s.zeroActive} runs with no estimate. These are illustrative model perturbations, not causal effects or process validation.</p>`;
}

function markup(start:string,end:string) {
  const guideButtons=guides.map((g,i)=>`<button type="button" class="research-guide" data-guide="${g.id}"><small>0${i+1} / ${g.label}</small><strong>${g.name}</strong></button>`).join('');
  return `<section class="research" aria-labelledby="research-title">
    <header class="research-heading"><div><p class="eyebrow">Jonkershoek · synthetic sensor study</p><h3 id="research-title" tabindex="-1">Explore experiments</h3></div>${action('research-back','Back to placement')}</header>
    <div class="research-guides" role="group" aria-label="Guided demonstrations">${guideButtons}</div>
    <div id="research-guide-note" class="research-guide-note" hidden></div>
    <div class="research-toolbar"><p id="research-summary"></p><div>
      ${action('research-share','Copy experiment link')}${action('research-config-export','Export configuration')}${action('research-import','Import JSON')}
      <input id="research-file" type="file" accept=".json,application/json" hidden>
    </div></div>
    <p id="research-status" class="note" role="status" aria-live="polite"></p>
    <p id="research-storage-status" class="note" role="status" aria-live="polite" hidden></p>
    <input id="research-share-address" type="text" aria-label="Experiment link" readonly hidden>
    <details id="research-config"><summary>Experiment configuration</summary>
      <form id="research-config-form" class="research-details">
        <div class="research-fields">
          <label class="picker">Simulation date<input id="r-date" type="date" min="${start}" max="${end}" required></label>
          <label class="picker">Scenario<select id="r-scenario">${choices(scenarioNames)}</select></label>
          <label class="picker">Environmental layer<select id="r-layer">${choices(Object.fromEntries(layers.map(l=>[l,layerInfo[l].name])))}</select></label>
          <label class="picker">Budget<select id="r-budget">${options(budgets)}</select></label>
          <label class="picker">Placement<select id="r-placement">${choices(planNames)}</select></label>
          <label class="picker">Reconstruction<select id="r-method">${choices(methods)}</select></label>
          ${numeric('r-seed','Seed',0,4294967295,1)}
        </div>
        <div class="research-fields">
          <label class="picker">Manual sensor IDs <input id="r-cells" type="text" placeholder="0–143, comma separated"></label>
          <label class="picker">Withheld IDs <input id="r-withheld" type="text" placeholder="Blank uses all non-sensor cells"></label>
        </div>
        <p id="research-forcing" class="note"></p>
        <p class="note">Grid IDs count from zero, west to east, then north to south. Coordinates use cell centres. Reconstruction always estimates dimensionless moisture. The selected layer supplies environmental context.</p>
        <div class="research-actions"><button class="outlined" type="submit">Apply configuration</button>
        ${action('research-reset','Reset experiment')}${action('research-restore','Restore original configuration')}${action('research-duplicate','Duplicate experiment')}</div>
      </form>
    </details>
    <div class="research-tabs" role="tablist" aria-label="Research analyses">${Object.entries(tabs).map(([id,name])=>`<button type="button" role="tab" id="research-tab-${id}" aria-controls="research-panel-${id}" aria-selected="false" tabindex="-1" data-tab="${id}">${name}</button>`).join('')}</div>
    <section id="research-panel-reliability" role="tabpanel" aria-labelledby="research-tab-reliability">
      <details id="research-failure"><summary>Configure sensor failures</summary><div class="research-details">
        <div class="research-fields">
          ${numeric('r-dropout','Random dropout (%)',0,100,1)}
          ${numeric('r-cluster','Cluster centre cell',0,143,1)}
          ${numeric('r-radius','Cluster radius (km)',0,35,.1)}
          ${numeric('r-cluster-loss','Cluster loss (%)',0,100,1)}
          <label class="picker">Regional outage<select id="r-region">${options(regions)}</select></label>
          ${numeric('r-delay','Observation lag (days)',0,60,1)}
          <label class="picker">Stale observations<select id="r-stale"><option value="use">Use earlier readings</option><option value="omit">Omit stale readings</option></select></label>
          ${numeric('r-noise','Additional noise (SD)',0,.5,.005)}
          ${numeric('r-bias','Measurement bias',-.5,.5,.005)}
        </div>
        <fieldset id="research-site-controls"><legend>Take individual sensors offline</legend><div></div></fieldset>
        ${action('research-restore-sensors','Restore all sensors')}
      </div></details>
      <div id="research-comparison"></div>
    </section>
    ${(['budget','calibration','sensitivity'] as const).map(kind=>`<section id="research-panel-${kind}" role="tabpanel" aria-labelledby="research-tab-${kind}" hidden>
      <p class="note">${kind==='budget'?'Eight seeds, matched evaluation cells within each seed, 30% independent dropout. Error can rise in an individual trial.':
      kind==='calibration'?'The existing benchmark found 80–83% empirical coverage for nominal 95% GP intervals with 20 sensors. This experiment fits a multiplier on different dates and seeds from those used to evaluate it.':
      'Perturb coefficients in the existing moisture equations, then add a small joint Monte Carlo across coefficients, noise and dropout.'}</p>
      <div class="research-actions">${action('research-run-'+kind,'Run '+tabs[kind].toLowerCase()+' analysis')}${action('research-cancel-'+kind,'Cancel')}<progress id="research-progress-${kind}" max="1" value="0" aria-label="${tabs[kind]} progress" hidden></progress></div>
      ${kind==='budget'?'<label class="picker research-target">Target mean RMSE<input id="research-target" type="number" min="0.001" max="1" step=".001" value=".075"></label><p class="note" id="research-target-result"></p>':''}
      <div id="research-result-${kind}"></div></section>`).join('')}
    <section id="research-panel-notebook" role="tabpanel" aria-labelledby="research-tab-notebook" hidden>
      <details id="research-storage-recovery"><summary>Notebook recovery</summary>
        <p class="note">Review the current browser history or export the raw stored copy together with your unsaved draft.</p>
        <div class="research-actions">${action('research-retry-storage','Retry and review storage')}${action('research-recover-storage','Export notebook recovery')}${action('research-discard-pending','Dismiss unsaved notebook change')}</div>
        <p id="research-recovery-review" class="note" hidden></p><button class="chip" type="button" id="research-replace-damaged" hidden>Replace reviewed damaged history</button>
      </details>
      <p class="note">Experiments stay on this device. A shared, imported or duplicated draft is saved only when you choose Save experiment.</p>
      <label class="picker">Experiment name<input id="research-name" type="text" maxlength="80"></label>
      <div class="research-actions">${action('research-save','Save experiment')}${action('research-clear','Clear local history')}</div>
      <ul id="research-notebook-list" class="research-notebook"></ul>
      <div class="research-fields"><label class="picker">Compare first<select id="research-first"></select></label>
      <label class="picker">Compare second<select id="research-second"></select></label></div>
      <div class="research-actions">${action('research-compare','Compare saved experiments')}${action('research-export-comparison','Export comparison JSON')}</div>
      <div id="research-history-compare"></div>
    </section>
    <details class="research-export"><summary>Export research results</summary><div class="research-details research-actions">
      ${action('research-csv','Download CSV')}${action('research-json','Download results JSON')}${action('research-report','Download print-ready HTML')}
    </div></details>
  </section>`;
}

export function mountResearch(root:HTMLElement,sim:Simulation,assets:EnvironmentalAssets,coefficients:Coefficients,
  legacy:()=>Selection,exit:()=>void) {
  const snapshot=sim.dataset??extendedDataset;
  root.innerHTML=markup(snapshot.start,snapshot.end);
  const el=<T extends HTMLElement=HTMLElement>(id:string)=>root.querySelector<T>('#'+id)!;
  const field=(id:string)=>el<HTMLInputElement>(id);
  const number=(id:string)=>field(id).valueAsNumber;
  const value=(id:string)=>field(id).value;
  const put=(id:string,v:string|number)=>{field(id).value=String(v);};
  const on=(id:string,fn:()=>void)=>el(id).addEventListener('click',fn);
  const failIds=['r-dropout','r-cluster','r-radius','r-cluster-loss','r-region','r-delay','r-stale','r-noise','r-bias'];
  const settings=coefficients.sensor;
  let active:Configuration, initial:Configuration, original:Configuration;
  let result:Comparison, studies:Studies={};
  let title='Jonkershoek sensor experiment',id:string|null=null,guide:GuideId|null=null;
  let tab:Tab='reliability',spread=false,initialized=false;
  let worker:Worker|null=null, running:StudyKind|null=null, queued=0, compareSnapshot:string|null=null;
  const cache=new Map<string,BudgetStudy|CalibrationStudy|SensitivityStudy>();
  const storage=notebookStorage(sim);
  let notebook:Entry[]=[];
  let reviewed:ReturnType<typeof storage.read>|undefined;
  let pendingDraft:Entry|undefined;
  let importGeneration=0, pendingImport=false;
  const shareAddress=field('research-share-address');
  let shareRequest:{url:string;focus:Element|null}|null=null;
  let shareFeedback=false;
  function retireShare() {
    shareRequest=null;
    shareAddress.hidden=true;
    if(shareFeedback)status('');
  }
  function status(text:string){shareFeedback=false;el('research-status').textContent=text;}
  function shareStatus(text:string){status(text);shareFeedback=true;}
  function storageStatus(text:string) {
    const note=el('research-storage-status');
    note.textContent=text;note.hidden=!text;
  }
  function recoverStorage(explicit=false) {
    try {
      reviewed=storage.read();notebook=reviewed.entries;
      if(reviewed.warning)storageStatus('Notebook needs review. Stored data was preserved. Use Notebook recovery.');
      else storageStatus(pendingDraft?'Stored history reviewed. The unsaved draft is still open.':'');
      if(explicit) {
        el('research-recovery-review').textContent=reviewed.warning?'The stored history contains unsupported, damaged or excess records. Export the original bytes before replacing it.':`Reviewed ${notebook.length} stored experiments.`;
        el('research-recovery-review').hidden=false;
        el('research-replace-damaged').hidden=true;
        invalidateComparison();paintNotebook();
      }
    } catch {reviewed=undefined;storageStatus('Storage is unavailable. Use Notebook recovery to retry or export the open draft.');}
  }
  recoverStorage();
  window.addEventListener('storage',event=>{
    if(event.storageArea===localStorage&&(event.key===notebookKey||event.key===null)&&event.newValue!==reviewed?.raw){
      storageStatus(notebookConflict);invalidateComparison();el('research-replace-damaged').hidden=true;
    }
  });
  const titleNow=()=>value('research-name').trim().slice(0,80)||title;

  function cancel() {
    worker?.terminate();worker=null;
    if(running) {
      el('research-progress-'+running).hidden=true;
      el<HTMLButtonElement>('research-run-'+running).disabled=false;
      el<HTMLButtonElement>('research-cancel-'+running).disabled=true;
    }
    running=null;
  }
  function changeTab(next:Tab,focus=false) {
    if(next!==tab)retireShare();
    tab=next;
    for(const key of Object.keys(tabs) as Tab[]){
      const button=el('research-tab-'+key);
      button.tabIndex=key===next?0:-1;button.setAttribute('aria-selected',String(key===next));
      el('research-panel-'+key).hidden=key!==next;
      if(focus&&key===next)button.focus();
    }
  }
  for(const key of Object.keys(tabs) as Tab[]) {
    on('research-tab-'+key,()=>changeTab(key));
    el('research-tab-'+key).addEventListener('keydown',e=>{
      const all=Object.keys(tabs) as Tab[],i=all.indexOf(key);
      const n=e.key==='Home'?0:e.key==='End'?all.length-1:e.key==='ArrowRight'?(i+1)%all.length:e.key==='ArrowLeft'?(i+all.length-1)%all.length:null;
      if(n!==null){e.preventDefault();changeTab(all[n]!,true);}
    });
  }

  function showGuide() {
    const node=el('research-guide-note');
    const g=guides.find(v=>v.id===guide);
    node.hidden=!g;
    root.querySelectorAll<HTMLButtonElement>('[data-guide]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.guide===guide)));
    if(!g)return;
    const frame=sim.at(active.date,active.scenario);
    const average=(v:Float32Array)=>{
      const values=Array.from(v).filter(Number.isFinite);
      return values.length?values.reduce((sum,n)=>sum+n,0)/values.length:null;
    };
    let story='';
    if(g.id==='green') {
      const first=sim.at('2024-01-05','historical'), last=sim.at('2024-01-26','historical');
      const frames=sim.dates.filter(date=>date>=first.date&&date<=last.date).map(date=>sim.at(date,'historical'));
      const trace=(key:'moisture'|'ndvi')=>frames.map((reading,i)=>{
        const v=average(reading[key]);
        return v===null?'':`${i?'L':'M'}${35+i*14},${92-v*110}`;
      }).join('');
      story=`<p><b>January replay</b> · NDVI ${fixed(average(first.ndvi))} → ${fixed(average(last.ndvi))} · simulated moisture ${fixed(average(first.moisture))} → ${fixed(average(last.moisture))}. The same available monthly composite can cover both dates.</p>
        <figure class="research-chart research-january"><svg viewBox="0 0 345 112" role="img" aria-label="Available monthly NDVI stays flat while the daily simulated moisture proxy declines. Endpoint values are above.">
          <path d="M35 10V92H330" stroke="#a9ac9d" fill="none"/><path d="${trace('ndvi')}" stroke="#476250" stroke-width="2.5" stroke-dasharray="6 3" fill="none"/>
          <path d="${trace('moisture')}" stroke="#345b82" stroke-width="2.5" fill="none"/><text x="35" y="106">5 Jan</text><text x="329" y="106" text-anchor="end">26 Jan</text>
          </svg><figcaption>Dashed green · available monthly NDVI. Solid blue · simulated moisture, dimensionless.</figcaption></figure>
        <p>Current selection · ${html(active.date)} · NDVI ${fixed(average(frame.ndvi))} · simulated moisture ${fixed(average(frame.moisture))}.</p>`;
    }
    if(g.id==='silence') {
      story=`<p><b>Current outage</b> · ${result.baseline.metrics.active} → ${result.degraded.metrics.active} active sensors. ${result.relativeDegradation===null?'A relative RMSE change is unavailable.':`RMSE changes by ${pct(result.relativeDegradation)} on the same cells.`}</p>`;
    }
    node.innerHTML=`<h4>${g.name}</h4><p>${g.description}</p>${story}`;
  }
  function syncFields() {
    const d=active,f=d.failure;
    for(const [key,v] of Object.entries({date:d.date,scenario:d.scenario,layer:d.layer,budget:d.budget,placement:d.placement,
      method:d.method,seed:d.seed,cells:d.sensors.map(s=>s.cell).join(', '),
      withheld:d.withheld.length===144-d.sensors.length?'':d.withheld.join(', '),dropout:f.dropout*100,
      cluster:f.clusterCell,radius:f.radiusKm,'cluster-loss':f.clusterLoss*100,region:f.region,delay:f.delayDays,
      stale:f.stalePolicy,noise:f.noiseStd,bias:f.bias}))put('r-'+key,v);
    field('r-cells').disabled=d.placement!=='manual';
    put('research-name',title);
    el('research-summary').textContent=`${d.date} · ${scenarioNames[d.scenario]} · ${methods[d.method]} · ${d.sensors.length}/${d.budget} installed · seed ${d.seed}`;
    const e=d.forcing;
    el('research-forcing').textContent=`Daily forcing · rain ${e.rainMm??'—'} mm · VPD ${e.vpdKpa??'—'} kPa · shallow soil water ${e.soilWater??'—'} m³/m³. ${layerInfo[d.layer].origin}`;
    const list=el('research-site-controls').querySelector('div')!;
    list.innerHTML=d.sensors.length?d.sensors.map(s=>`<label title="${s.latitude.toFixed(5)}°, ${s.longitude.toFixed(5)}°"><input type="checkbox" data-offline="${s.cell}" ${f.offline.includes(s.cell)?'checked':''}> #${s.cell}</label>`).join(''):'No installed sensors.';
  }
  function comparison() {
    const {baseline,degraded,relativeDegradation}=result;
    const section=el('research-comparison');
    const supported=active.method==='gp';
    const layer=layerInfo[active.layer], values=Array.from(layerValues(sim.at(active.date,active.scenario),active.layer)).filter(Number.isFinite);
    const context=active.layer==='moisture'?'':`<p class="note">${html(layer.name)} · ${values.length?layer.regional?'Shared regional value '+fixed(values[0]!):'Available cell range '+fixed(Math.min(...values))+' to '+fixed(Math.max(...values)):'No available values'} ${html(layer.unit)} · ${html(layer.origin)}.</p>`;
    section.innerHTML=`<div class="research-pair-heading"><h4>Paired trial</h4>
      <label><input id="r-spread" type="checkbox" ${spread?'checked':''} ${supported?'':'disabled'}> GP spread</label></div>
      <p class="note">${active.withheld.length} fixed evaluation cells · ${relativeDegradation===null?'relative RMSE change unavailable':`relative RMSE change ${pct(relativeDegradation)}`}. ${degraded.metrics.active===0?'All configured observations are unavailable. No degraded map or error is estimated.':''}</p>
      ${context}<div class="research-pair">
        <div><div class="research-maps">${mapSvg(sim.grid,'Baseline',baseline,spread)}${mapSvg(sim.grid,'Degraded',degraded,spread)}</div>
          <div class="research-scale" aria-label="Map legend"><i></i>${spread?'GP standard deviation 0–0.10+':'Dimensionless moisture 0–1'} · dot available · × offline</div></div>
        <div>${metricsTable(baseline,degraded)}<p class="note">Errors and spread are in proxy units. Signed error is prediction minus synthetic reference.</p></div>
      </div>
      <details class="research-observations"><summary>Sensor observations and failure status</summary>
      <table class="research-table"><thead><tr><th>Cell</th><th>Baseline</th><th>Degraded</th><th>Status</th><th>Age (days)</th></tr></thead><tbody>
      ${degraded.observations.map((s,i)=>`<tr><th scope="row">#${s.cell}</th><td>${fixed(baseline.observations[i]!.value)}</td><td>${fixed(s.value)}</td><td>${html(s.status)}</td><td>${s.ageDays??'—'}</td></tr>`).join('')||'<tr><td colspan="5">No installed sensors.</td></tr>'}</tbody></table></details>`;
    el('r-spread').addEventListener('change',()=>{
      spread=field('r-spread').checked;comparison();el('r-spread').focus();
    });
    showGuide();
  }
  function target() {
    const s=studies.budget;
    if(!s)return;
    const limit=number('research-target');
    if(!Number.isFinite(limit)||!field('research-target').validity.valid){el('research-target-result').textContent='Enter a valid target RMSE.';return;}
    const match=s.points.filter(p=>p.meanRmse<=limit).sort((a,b)=>a.budget-b.budget||a.meanRmse-b.meanRmse)[0];
    el('research-target-result').textContent=match?
      `Smallest tested budget meeting the target: ${match.budget}, ${planNames[match.plan]} · mean RMSE ${fixed(match.meanRmse)}.`:
      'No tested combination meets this target.';
  }
  field('research-target').addEventListener('input',target);
  function paintStudy(kind:StudyKind) {
    const panel=el('research-result-'+kind);
    const s=studies[kind];
    if(!s){panel.innerHTML='';return;}
    if(kind==='budget'){const study=s as BudgetStudy;panel.innerHTML=budgetChart(study)+budgetTable(study);target();}
    if(kind==='calibration')panel.innerHTML=calibrationTable(s as CalibrationStudy,active.budget);
    if(kind==='sensitivity')panel.innerHTML=sensitivityChart(s as SensitivityStudy);
  }
  const studyKinds=['budget','calibration','sensitivity'] as const;
  function refreshRuns() {
    for(const k of studyKinds) {
      el<HTMLButtonElement>('research-run-'+k).disabled=running===k||(k==='calibration'&&active.method!=='gp');
      el<HTMLButtonElement>('research-cancel-'+k).disabled=running!==k;
      el('research-progress-'+k).hidden=running!==k;
    }
    if(active.method!=='gp'&&!studies.calibration)el('research-result-calibration').textContent='Select Gaussian process in Experiment configuration to run the interval study.';
  }

  function apply(next:Configuration,updateFields=true) {
    const nextResult=runExperiment(sim,settings,next);
    window.clearTimeout(queued);queued=0;cancel();
    active=next;
    if(next.method!=='gp')spread=false;
    result=nextResult;
    retireShare();
    studies={};
    for(const k of studyKinds)paintStudy(k);
    el('research-target-result').textContent='';
    if(updateFields)syncFields();
    comparison();refreshRuns();
  }
  function invalidateImport() {
    importGeneration++;pendingImport=false;
  }
  function replaceDraft(next:Configuration) {
    apply(next);invalidateImport();
  }
  function run(kind:StudyKind) {
    flushFailures();cancel();
    if(kind==='calibration'&&active.method!=='gp'){status('Select Gaussian process to calculate interval coverage.');return;}
    invalidateImport();
    const key=kind+experimentFragment(active),stored=cache.get(key);
    const save=(data:BudgetStudy|CalibrationStudy|SensitivityStudy)=>{
      if(cache.size>=8)cache.delete(cache.keys().next().value!);
      cache.set(key,data);Object.assign(studies,{[kind]:data});
      cancel();refreshRuns();paintStudy(kind);status(tabs[kind]+' analysis complete.');
    };
    if(stored){save(stored);return;}
    try {
      const task=new Worker(new URL('../model/research-worker.ts',import.meta.url),{type:'module'});
      worker=task;running=kind;
      const progress=el<HTMLProgressElement>('research-progress-'+kind);
      progress.max=1;progress.value=0;
      refreshRuns();status('Calculating '+tabs[kind].toLowerCase()+' analysis…');
      task.onmessage=({data})=>{
        if(task!==worker)return;
        if(data.type==='progress'){progress.max=data.total;progress.value=data.completed;}
        if(data.type==='error'){cancel();refreshRuns();status(data.message);}
        if(data.type==='result')save(data.result);
      };
      task.onerror=()=>{if(task===worker){cancel();refreshRuns();status('The analysis worker is unavailable. The paired trial is still available.');}};
      task.postMessage({kind,assets,coefficients,configuration:active});
    } catch {cancel();refreshRuns();status('The analysis worker is unavailable. The paired trial is still available.');}
  }
  for(const kind of studyKinds){
    on('research-run-'+kind,()=>run(kind));
    on('research-cancel-'+kind,()=>{cancel();refreshRuns();status('Analysis cancelled.');});
  }

  function cells(text:string) {
    if(!text.trim())return [];
    const ids=text.trim().split(/[\s,]+/);
    if(ids.length>144||ids.some(i=>!/^\d{1,3}$/.test(i)||Number(i)>143)||new Set(ids.map(Number)).size!==ids.length)
      throw new Error('Use distinct cell IDs from 0 to 143.');
    return ids.map(Number);
  }
  el('r-placement').addEventListener('change',()=>{field('r-cells').disabled=value('r-placement')!=='manual';});
  const configForm=el<HTMLFormElement>('research-config-form');
  function readDraft() {
    const placement=value('r-placement') as Plan|'manual',date=value('r-date'),scenario=value('r-scenario') as ScenarioId;
    const budget=Number(value('r-budget')) as SensorBudget,seed=number('r-seed');
    const replan=placement!==active.placement||date!==active.date||scenario!==active.scenario||budget!==active.budget||seed!==active.seed;
    const chosen=placement==='manual'?cells(value('r-cells')):replan?undefined:active.sensors.map(s=>s.cell);
    const withheld=value('r-withheld').trim()?cells(value('r-withheld')):undefined;
    const next=configuration(sim,settings,{date,scenario,layer:value('r-layer') as Layer,method:value('r-method') as Method,
      budget,placement,seed,cells:chosen,withheld,failure:{...active.failure,offline:[]}});
    next.failure.offline=active.failure.offline.filter(i=>next.sensors.some(s=>s.cell===i));
    return next;
  }
  const draftFields=new Set(['r-date','r-scenario','r-budget','r-placement','r-method','r-seed','r-cells','r-withheld']);
  configForm.addEventListener('input',e=>{
    if((!pendingImport&&!shareRequest&&shareAddress.hidden)||!draftFields.has((e.target as HTMLElement).id))return;
    try {
      const next=readDraft();
      if(JSON.stringify({...next,layer:active.layer})!==JSON.stringify(active)){
        invalidateImport();retireShare();
      }
    } catch { /* Leave an invalid draft editable without taking ownership from the file read. */ }
  });
  configForm.addEventListener('submit',e=>{
    e.preventDefault();
    flushFailures();
    try {
      replaceDraft(readDraft());status('Configuration applied.');
    } catch(error){status(error instanceof Error?error.message:'Could not apply configuration.');}
  });

  function flushFailures() {
    if(queued)applyFailures();
  }
  function readFailures() {
    if(failIds.some(id=>!field(id).validity.valid))throw new Error('Enter failure settings in the displayed ranges.');
    const f:Failure={
      offline:[...root.querySelectorAll<HTMLInputElement>('[data-offline]:checked')].map(e=>Number(e.dataset.offline)),
      dropout:number('r-dropout')/100,clusterCell:number('r-cluster'),radiusKm:number('r-radius'),clusterLoss:number('r-cluster-loss')/100,
      region:value('r-region') as Region,delayDays:number('r-delay'),stalePolicy:value('r-stale') as Failure['stalePolicy'],
      noiseStd:number('r-noise'),bias:number('r-bias'),
    };
    return validateConfiguration({...active,failure:f},sim);
  }
  function claimFailureEdit() {
    if(!pendingImport&&!shareRequest&&shareAddress.hidden)return;
    try {
      if(JSON.stringify(readFailures().failure)!==JSON.stringify(active.failure)){
        invalidateImport();retireShare();
      }
    } catch { /* The debounce callback reports invalid settings without superseding an import. */ }
  }
  function applyFailures() {
    window.clearTimeout(queued);queued=0;
    try {apply(readFailures(),false);status('Failure settings applied.');}
    catch(error){status(error instanceof Error?error.message:'Invalid failure settings.');}
  }
  for(const id of failIds)el(id).addEventListener('input',()=>{
    claimFailureEdit();
    window.clearTimeout(queued);queued=window.setTimeout(applyFailures,160);
  });
  el('research-site-controls').addEventListener('change',()=>{claimFailureEdit();applyFailures();});
  on('research-restore-sensors',()=>{replaceDraft({...active,failure:clearFailure()});status('All sensors restored.');});
  on('research-reset',()=>{
    title='Jonkershoek sensor experiment';id=null;guide=null;
    replaceDraft(initial);status('Experiment reset to the opening draft.');
  });
  on('research-restore',()=>{replaceDraft(original);status('Original configuration restored.');});
  on('research-duplicate',()=>{
    flushFailures();invalidateImport();retireShare();
    title=(titleNow().slice(0,72)+' (copy)').slice(0,80);
    id=null;original=structuredClone(active);put('research-name',title);status('Duplicated as an unsaved draft.');
  });

  function baseUrl(){return location.origin+location.pathname;}
  function fragment(){return experimentFragment(active)+(guide?'&guide='+guide:'')+(tab!=='reliability'?'&view='+tab:'');}
  on('research-share',async()=>{
    flushFailures();retireShare();
    const request={url:baseUrl()+fragment(),focus:document.activeElement};
    shareRequest=request;
    try {
      await navigator.clipboard.writeText(request.url);
    } catch {
      if(shareRequest!==request)return;
      shareRequest=null;
      shareAddress.value=request.url;shareAddress.hidden=false;
      if(document.activeElement===request.focus){
        shareAddress.focus();shareAddress.select();
        shareStatus('Copy the selected link to share this configuration.');
      } else {
        shareStatus('Copy the link in the Experiment link field.');
      }
      return;
    }
    if(shareRequest!==request)return;
    retireShare();shareStatus('Experiment link copied.');
  });
  on('research-config-export',()=>{
    flushFailures();download('jonkershoek-experiment.json',JSON.stringify(active,null,2),'application/json');
  });
  on('research-import',()=>field('research-file').click());
  field('research-file').addEventListener('change',async()=>{
    const input=field('research-file'),file=input.files?.[0];
    if(!file)return;
    retireShare();
    const generation=++importGeneration;
    pendingImport=true;
    input.value='';
    try {
      if(file.size>3000000)throw new Error('Choose a configuration or results JSON under 3 MB.');
      const text=await file.text();
      if(generation!==importGeneration)return;
      const raw:unknown=JSON.parse(text);
      const conf=raw&&typeof raw==='object'&&'configuration' in raw?raw.configuration:raw;
      const target=conf&&typeof conf==='object'&&'datasetVersion' in conf?knownDataset(conf.datasetVersion):undefined;
      if(!target)throw new Error('This experiment uses an unsupported schema or dataset version.');
      if(raw&&typeof raw==='object'&&'schemaVersion' in raw&&raw.schemaVersion===2) {
        const provenance='provenance' in raw?raw.provenance:null;
        if(!provenance||typeof provenance!=='object'||!('manifestSha256' in provenance)||provenance.manifestSha256!==target.manifestSha256||
          !('coefficientsSha256' in provenance)||provenance.coefficientsSha256!==target.coefficientsSha256)
          throw new Error('The dataset fingerprint does not match the saved experiment.');
      }
      if(target!==snapshot){
        const data=await loadVerifiedDataset(target,new URL(document.baseURI));
        if(generation!==importGeneration)return;
        const parsed=validateConfiguration(conf,createSimulation(data.assets,data.coefficients));
        if(canLeave())location.assign(datasetUrl(new URL(location.href),target,experimentFragment(parsed)+'&source=import'));
        return;
      }
      const parsed=validateConfiguration(conf,sim);
      guide=null;id=null;title='Imported experiment';original=parsed;
      replaceDraft(parsed);status('Configuration imported as an unsaved draft.');
    } catch(error){
      if(generation===importGeneration)status(error instanceof Error?error.message:'Could not import an experiment.');
    } finally {
      if(generation===importGeneration)pendingImport=false;
    }
  });
  on('research-csv',()=>{
    flushFailures();download('jonkershoek-results.csv',experimentCsv(titleNow(),active,result,sim.grid,__FOREST_EXPORT_IDENTITY__.applicationRevision),'text/csv;charset=utf-8');
  });
  on('research-json',()=>{
    flushFailures();download('jonkershoek-results.json',JSON.stringify(evidence(titleNow(),active,result,studies,__FOREST_EXPORT_IDENTITY__),null,2),'application/json');
  });
  on('research-report',()=>{
    flushFailures();download('jonkershoek-report.html',reportHtml(titleNow(),active,result,sim.grid,studies,baseUrl(),__FOREST_EXPORT_IDENTITY__.applicationRevision),'text/html;charset=utf-8');
  });

  function paintNotebook() {
    const list=el('research-notebook-list');
    list.innerHTML=notebook.length?notebook.map(v=>`<li><div><strong>${html(v.title)}</strong><small>${v.configuration.date} · ${v.configuration.sensors.length} sensors · ${knownDataset(v.configuration.datasetVersion)?.label}</small></div>
      <div class="research-actions"><button class="chip" data-note="open" data-id="${v.id}">Open</button>
      <button class="chip" data-note="copy" data-id="${v.id}">Duplicate</button><button class="chip" data-note="delete" data-id="${v.id}">Delete</button></div></li>`).join(''):
      '<li>No saved experiments.</li>';
    for(const key of ['research-first','research-second']) {
      const previous=value(key);
      el(key).innerHTML='<option value="">Select an experiment</option>'+notebook.map(n=>`<option value="${n.id}">${html(n.title)}</option>`).join('');
      put(key,notebook.some(n=>n.id===previous)?previous:'');
    }
    el<HTMLButtonElement>('research-clear').disabled=!notebook.length;
    el<HTMLButtonElement>('research-export-comparison').disabled=!compareSnapshot;
  }
  function canLeave() {
    return !pendingDraft||window.confirm('Leave the unsaved notebook change in this tab? Use Notebook recovery to export it before changing datasets.');
  }
  function prepareWrite(addition=false) {
    if(!reviewed)throw new Error('Storage is unavailable or has not been reviewed. Retry storage before saving.');
    if(reviewed.warning)throw new Error('Notebook needs review. Stored data was preserved. Use Notebook recovery before saving.');
    return storage.latest(reviewed,addition);
  }
  function commitWrite(base:ReturnType<typeof storage.read>,entries:Entry[],message:string,keepDraft=false) {
    reviewed=storage.write(base,entries);notebook=reviewed.entries;
    if(!keepDraft)pendingDraft=undefined;
    storageStatus(pendingDraft?'An unsaved draft is still open.':'');
    invalidateComparison();paintNotebook();status(message);
  }
  function saveProblem(error:unknown) {
    storageStatus((error instanceof Error?error.message:'Storage is unavailable.')+
      (pendingDraft?' The unsaved draft is kept only in this open tab.':''));
  }
  on('research-retry-storage',()=>recoverStorage(true));
  on('research-recover-storage',()=>{
    const draft=pendingDraft??{title:titleNow(),configuration:active};
    download('jonkershoek-notebook-recovery.json',JSON.stringify({reviewedRaw:reviewed?.raw??null,draft},null,2),'application/json');
    if(reviewed?.warning)el('research-replace-damaged').hidden=false;
  });
  on('research-discard-pending',()=>{
    if(!pendingDraft||!window.confirm('Dismiss the pending notebook save? The current experiment remains open.'))return;
    pendingDraft=undefined;recoverStorage(true);
  });
  on('research-replace-damaged',()=>{
    const base=reviewed;
    if(!base?.warning||el('research-replace-damaged').hidden||
      !window.confirm('Replace the reviewed damaged history with an empty notebook? Keep your recovery download.'))return;
    try {commitWrite(base,[],'Reviewed damaged history replaced.',true);id=null;el('research-replace-damaged').hidden=true;}
    catch(error){saveProblem(error);}
  });
  on('research-save',()=>{
    flushFailures();invalidateImport();
    const edit=notebook.find(n=>n.id===id);
    title=titleNow();
    const entry:Entry={id:edit?.id??globalThis.crypto?.randomUUID?.()??('entry-'+Date.now()),
      title,created:edit?.created??new Date().toISOString(),configuration:structuredClone(active)};
    pendingDraft=entry;
    try {
      if(id&&!edit)throw new Error('The original entry was removed. Duplicate this draft to make a new record.');
      const base=prepareWrite(!edit);
      commitWrite(base,[entry,...base.entries.filter(n=>n.id!==entry.id)],'Experiment saved to this browser.');
      id=entry.id;put('research-name',title);
    } catch(error){saveProblem(error);}
  });
  el('research-notebook-list').addEventListener('click',e=>{
    const button=(e.target as HTMLElement).closest<HTMLButtonElement>('[data-note]');
    const note=notebook.find(n=>n.id===button?.dataset.id);
    if(!note||!button)return;
    if(button.dataset.note==='delete'){
      try {
        const base=prepareWrite();
        if(!window.confirm('Delete the reviewed saved experiment?'))return;
        commitWrite(base,base.entries.filter(n=>n.id!==note.id),'Saved experiment deleted.',true);
        if(id===note.id)id=null;
      } catch(error){saveProblem(error);}
      return;
    }
    try {prepareWrite();}catch(error){saveProblem(error);return;}
    if(!canLeave())return;
    const target=knownDataset(note.configuration.datasetVersion);
    if(target&&target!==snapshot){
      const mode=button.dataset.note==='copy'?'duplicate':'saved';
      location.assign(datasetUrl(new URL(location.href),target,experimentFragment(note.configuration)+`&${mode}=${note.id}`));
      return;
    }
    id=button.dataset.note==='copy'?null:note.id;
    title=id?note.title:(note.title.slice(0,72)+' (copy)').slice(0,80);
    guide=null;original=structuredClone(note.configuration);replaceDraft(original);
    status(id?'Saved experiment opened.':'Duplicated as an unsaved draft.');
    changeTab('reliability',true);
  });
  function invalidateComparison(){compareSnapshot=null;el('research-history-compare').textContent='';el<HTMLButtonElement>('research-export-comparison').disabled=true;}
  for(const key of ['research-first','research-second'])el(key).addEventListener('change',invalidateComparison);
  on('research-clear',()=>{
    if(!notebook.length)return;
    try {
      const base=prepareWrite();
      if(!window.confirm('Delete every reviewed locally saved research experiment?'))return;
      commitWrite(base,[],'Local experiment history cleared.',true);id=null;
    } catch(error){saveProblem(error);}
  });
  on('research-compare',()=>{
    const a=notebook.find(n=>n.id===value('research-first')),b=notebook.find(n=>n.id===value('research-second'));
    if(!a||!b||a.id===b.id){status('Select two distinct saved experiments.');return;}
    if(a.configuration.datasetVersion!==snapshot.id||b.configuration.datasetVersion!==snapshot.id){
      invalidateComparison();status('Select two saved experiments from the active environmental record.');return;
    }
    const one=runExperiment(sim,settings,a.configuration),two=runExperiment(sim,settings,b.configuration);
    const da=a.configuration,db=b.configuration;
    const comparable=da.date===db.date&&da.scenario===db.scenario&&da.seed===db.seed&&
      da.withheld.join(',')===db.withheld.join(',');
    el('research-history-compare').innerHTML=`<p class="note">${html(a.title)} · ${da.date} · seed ${da.seed}<br>${html(b.title)} · ${db.date} · seed ${db.seed}</p>
       <p class="note">${comparable?'Matched synthetic target and evaluation cells.':'Different dates, seeds, scenarios or evaluation cells. Treat these summaries as descriptive.'}</p>
       ${metricsTable(one.degraded,two.degraded,[a.title,b.title])}`;
    compareSnapshot=JSON.stringify({schemaVersion:1,comparable,experiments:[evidence(a.title,da,one,{},__FOREST_EXPORT_IDENTITY__),evidence(b.title,db,two,{},__FOREST_EXPORT_IDENTITY__)]},null,2);
    el<HTMLButtonElement>('research-export-comparison').disabled=false;
  });
  on('research-export-comparison',()=>{if(compareSnapshot)download('jonkershoek-notebook-comparison.json',compareSnapshot,'application/json');});

  function startGuide(idValue:GuideId) {
    const g=guides.find(item=>item.id===idValue)!;
    guide=idValue;id=null;title=g.name;
    original=configuration(sim,settings,guidedSelection(idValue));replaceDraft(original);
    const next=idValue==='budget'?'budget':idValue==='uncertainty'?'calibration':'reliability';
    el<HTMLDetailsElement>('research-failure').open=idValue==='silence'&&matchMedia('(min-width: 781px)').matches;
    changeTab(next);
    if(next!=='reliability')run(next);
    else status('Guided experiment loaded.');
  }
  root.querySelectorAll<HTMLButtonElement>('[data-guide]').forEach(button=>button.addEventListener('click',()=>startGuide(button.dataset.guide as GuideId)));
  on('research-back',()=>{cancel();exit();});

  return {
    open(fragment='') {
      if(!initialized) {
        const base=legacy();
        initial=configuration(sim,settings,base);
        active=initial;original=initial;
        changeTab('reliability');paintNotebook();
        initialized=true;
      }
      if(fragment.startsWith('#experiment=')) {
        try {
          const [code,...parts]=fragment.split('&');
          const config=fromFragment(code!,sim);
          const extras=new URLSearchParams(parts.join('&'));
          const g=guides.find(item=>item.id===extras.get('guide'));
          const targetTab=extras.get('view');
          const saved=extras.get('saved'),duplicate=extras.get('duplicate');
        const entry=notebook.find(note=>note.id===(saved??duplicate)&&experimentFragment(note.configuration)===code);
        guide=g?.id??null;id=entry&&saved?entry.id:null;
        title=entry?(duplicate?entry.title.slice(0,72)+' (copy)':entry.title):g?.name??(extras.get('source')==='import'?'Imported experiment':'Shared experiment');
        original=config;
          replaceDraft(config);
          el<HTMLDetailsElement>('research-failure').open=guide==='silence'&&matchMedia('(min-width: 781px)').matches;
          const next=targetTab&&Object.hasOwn(tabs,targetTab)?targetTab as Tab:'reliability';
          changeTab(next);
          status(id?'Saved experiment opened.':extras.get('source')==='import'?'Configuration imported as an unsaved draft.':'Shared configuration loaded as an unsaved draft.');
          if(next==='budget'||next==='calibration'||next==='sensitivity')run(next);
        } catch(error){apply(active);status(error instanceof Error?error.message:'Invalid link.');}
      } else if(!result) {
        apply(active);
      }
      if(!fragment) {
        el('research-title').focus({preventScroll:true});
        el('research-title').scrollIntoView({block:'start',behavior:'instant'});
      }
    },
    canLeave,
    close(){invalidateImport();retireShare();if(initialized){flushFailures();cancel();refreshRuns();}}
  };
}

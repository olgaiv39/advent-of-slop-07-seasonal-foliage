import type { Coefficients, EnvironmentalAssets } from './data.js';
import { createSimulation } from './moisture.js';
import type { Simulation } from './moisture.js';
import { randomSource } from './random.js';
import type { EvaluationRow } from './sensors.js';
import { budgets, clearFailure, configuration, evaluatePair, placement, plans, validateConfiguration } from './research.js';
import type { Configuration, Plan, Selection } from './research.js';

type Progress=(completed:number,total:number)=>void;
const avg=(v:readonly number[])=>v.reduce((sum,n)=>sum+n,0)/v.length;
const deviation=(v:readonly number[])=>Math.sqrt(avg(v.map(n=>(n-avg(v))**2)));
const valueList=(values:readonly (number|null)[])=>values.flatMap(n=>n===null?[]:[n]);
const seedsFor=(seed:number)=>Array.from({length:8},(_,i)=>(seed+Math.imul(i,0x9e3779b9))>>>0);

export function budgetStudy(sim:Simulation,c:Coefficients,config:Configuration,progress:Progress=()=>{}) {
  const d=validateConfiguration(config,sim);
  const frame=sim.at(d.date,d.scenario), seeds=seedsFor(d.seed);
  const fixed=new Map(plans.slice(1).map(plan=>[plan,placement(frame,c.sensor,plan,20,d.seed)]));
  const records=seeds.flatMap((seed,index)=>{
    const layout=plans.map(plan=>fixed.get(plan)??placement(frame,c.sensor,plan,20,seed));
    const reserved=new Set(layout.flat());
    const withheld=Array.from(frame.moisture.keys()).filter(i=>!reserved.has(i));
    if(!withheld.length)throw new Error('No common cells remain for budget evaluation.');
    const runs=plans.flatMap((plan,i)=>budgets.map(budget=>{
      const trial=configuration(sim,c.sensor,{...d,seed,budget,placement:plan,cells:layout[i]!.slice(0,budget),withheld,
        failure:{...clearFailure(),dropout:.3}});
      const pair=evaluatePair(sim,c.sensor,trial);
      return {plan,budget,seed,withheld:withheld.length,baseline:pair.baseline.metrics,degraded:pair.degraded.metrics};
    }));
    progress(index+1,seeds.length);
    return runs;
  });
  const points=plans.flatMap(plan=>budgets.map((budget,i)=>{
    const rows=records.filter(r=>r.plan===plan&&r.budget===budget);
    const errors=valueList(rows.map(r=>r.baseline.rmse)),errorsDrop=valueList(rows.map(r=>r.degraded.rmse));
    const fallback=valueList(records.filter(r=>r.plan==='random'&&r.budget===budget).map(r=>r.baseline.rmse));
    const error=avg(errors),simple=avg(fallback);
    const previous=budgets[i-1];
    const prior=previous===undefined?null:avg(valueList(records.filter(r=>r.plan===plan&&r.budget===previous).map(r=>r.baseline.rmse)));
    const cover=valueList(rows.map(r=>r.baseline.coverage95));
    return {plan,budget,meanRmse:error,sdRmse:deviation(errors),minRmse:Math.min(...errors),maxRmse:Math.max(...errors),
      improvementPerSensor:previous!==undefined&&prior!==null?(prior-error)/(budget-previous):null,
      reductionVsRandom:simple>0?(simple-error)/simple:null,dropoutRmse:errorsDrop.length?avg(errorsDrop):null,
      dropoutSupported:errorsDrop.length,dropoutZero:rows.length-errorsDrop.length,
      coverage95:cover.length?avg(cover):null};
  }));
  return {date:d.date,scenario:d.scenario,method:d.method,seeds,dropout:.3,points,records};
}

const groups = {
  fit:{dates:['2023-02-15','2023-09-10'],salt:0x23010000},
  evaluation:{dates:['2024-01-26','2025-02-15'],salt:0x25020000},
} as const;
const quantiles = [[.50,.67448975],[.80,1.28155157],[.90,1.64485363],[.95,1.96]] as const;
type Sample = {date:string;seed:number;budget:number;rows:EvaluationRow[]};

export function calibration(sim:Simulation,c:Coefficients,d:Configuration,progress:Progress=()=>{}) {
  const plan:Plan=d.placement==='manual'?'distributed':d.placement;
  const samples=(group:keyof typeof groups,offset:number)=>{
    const {dates,salt}=groups[group];
    return dates.flatMap((date,t)=>{
      const frame=sim.at(date,d.scenario);
      const fixed=plan==='random'?null:placement(frame,c.sensor,plan,20,d.seed);
      const cohort=Array.from({length:4},(_,i)=>{
        // Separate seed spaces even if the user's base seed is near uint32 rollover.
        const seed=((d.seed+Math.imul(i+1,0x9e37)+t*0xf0f0)&0x0000ffff)|salt;
        const layout=fixed??placement(frame,c.sensor,plan,20,seed);
        const withheld=Array.from(frame.moisture.keys()).filter(i=>!layout.includes(i));
        return budgets.map(budget=>{
          const trial=configuration(sim,c.sensor,{...d,date,seed,budget,method:'gp',placement:plan,
            cells:layout.slice(0,budget),withheld,failure:clearFailure()});
          return {date,seed,budget,rows:evaluatePair(sim,c.sensor,trial).baseline.evaluation};
        });
      }).flat();
      progress(offset+t+1,4);
      return cohort;
    });
  };
  const fit=samples('fit',0),evaluation=samples('evaluation',2);
  const diagnostics=budgets.map(budget=>{
    const f=fit.filter(s=>s.budget===budget).flatMap(s=>s.rows);
    const test=evaluation.filter(s=>s.budget===budget).flatMap(s=>s.rows);
    const ratios=f.flatMap(r=>r.std&&r.std>0?[Math.abs(r.residual)/r.std]:[]).sort((a,b)=>a-b);
    const spread=avg(test.map(r=>r.std??0));
    const scale=ratios.length?ratios[Math.ceil(ratios.length*.95)-1]!/1.96:1;
    const curve=quantiles.map(([nominal,z])=>({nominal,
      raw:avg(test.map(r=>Number(Math.abs(r.residual)<=z*r.std!))),
      corrected:avg(test.map(r=>Number(Math.abs(r.residual)<=z*scale*r.std!))),
      rawWidth:2*z*spread,correctedWidth:2*z*spread*scale}));
    const sorted=[...test].sort((a,b)=>a.std!-b.std!);
    const uncertainty=Array.from({length:4},(_,i)=>{
      const slice=sorted.slice(Math.floor(i*sorted.length/4),Math.floor((i+1)*sorted.length/4));
      return {count:slice.length,meanStd:avg(slice.map(r=>r.std!)),meanAbsoluteError:avg(slice.map(r=>Math.abs(r.residual)))};
    });
    const bounds=[-.15,-.10,-.05,0,.05,.10,.15];
    const residualBins=Array.from({length:bounds.length+1},(_,i)=>({lower:bounds[i-1]??null,upper:bounds[i]??null,count:0}));
    for(const row of test){
      const index=bounds.findIndex(b=>row.residual<b);
      residualBins[index===-1?bounds.length:index]!.count++;
    }
    return {budget,scale,fitCells:f.length,evaluationCells:test.length,curve,uncertainty,residualBins};
  });
  const manifest=(group:Sample[])=>group.filter(s=>s.budget===20).map(s=>({date:s.date,seed:s.seed,cells:s.rows.length}));
  return {scenario:d.scenario,placement:plan,fit:manifest(fit),evaluation:manifest(evaluation),diagnostics};
}

const parameters=[
  {id:'rainGain',name:'Rainfall replenishment',low:.75,high:1.25,unit:'× reference coefficient'},
  {id:'vpdInfluence',name:'VPD-driven loss',low:.75,high:1.25,unit:'× reference coefficient'},
  {id:'opticalStrength',name:'Satellite constraint',low:.75,high:1.25,unit:'× reference coefficient'},
  {id:'noiseStd',name:'Additional observation noise',low:0,high:.08,unit:'proxy SD'},
  {id:'dropout',name:'Random dropout probability',low:0,high:.5,unit:'probability'},
] as const;
type Parameter=typeof parameters[number]['id'];
type Values=Record<Parameter,number>;
const referenceValues:Values={rainGain:1,vpdInfluence:1,opticalStrength:1,noiseStd:0,dropout:0};

export function sensitivity(assets:EnvironmentalAssets,c:Coefficients,sim:Simulation,config:Configuration,progress:Progress=()=>{}) {
  const d=validateConfiguration(config,sim);
  function trial(values:Values) {
    const coefficients={...c,moisture:{...c.moisture,
      rainGain:c.moisture.rainGain*values.rainGain,vpdInfluence:c.moisture.vpdInfluence*values.vpdInfluence,
      opticalStrength:c.moisture.opticalStrength*values.opticalStrength}};
    const revisesMoisture=values.rainGain!==1||values.vpdInfluence!==1||values.opticalStrength!==1;
    const model=revisesMoisture?createSimulation(assets,coefficients):sim;
    const frame=model.at(d.date,d.scenario);
    const pair=evaluatePair(model,c.sensor,{...d,failure:{...clearFailure(),noiseStd:values.noiseStd,dropout:values.dropout}});
    return {moisture:Array.from(frame.moisture).reduce((sum,n)=>sum+n,0)/frame.moisture.length,
      rmse:pair.degraded.metrics.rmse,active:pair.degraded.metrics.active};
  }
  const base=trial(referenceValues),total=parameters.length*2+12;
  let completed=0;
  const oneAtATime=parameters.map(p=>{
    const low=trial({...referenceValues,[p.id]:p.low});progress(++completed,total);
    const high=trial({...referenceValues,[p.id]:p.high});progress(++completed,total);
    return {...p,lowResult:low,highResult:high,
      moistureSpan:Math.abs(high.moisture-low.moisture),
      rmseSpan:low.rmse===null||high.rmse===null?null:Math.abs(high.rmse-low.rmse)};
  });
  const rng=randomSource(d.seed^0x596a2b);
  const joint=Array.from({length:12},()=>{
    const values=Object.fromEntries(parameters.map(p=>[p.id,p.low+(p.high-p.low)*rng()])) as Values;
    const result=trial(values);progress(++completed,total);
    return {values,result};
  });
  const summary=(values:number[])=>values.length?{min:Math.min(...values),mean:avg(values),max:Math.max(...values)}:null;
  return {date:d.date,scenario:d.scenario,seed:d.seed,base,oneAtATime,joint,
    jointMoisture:summary(joint.map(r=>r.result.moisture)),jointRmse:summary(valueList(joint.map(r=>r.result.rmse))),
    zeroActive:joint.filter(r=>r.result.active===0).length};
}

export type BudgetStudy=ReturnType<typeof budgetStudy>;
export type CalibrationStudy=ReturnType<typeof calibration>;
export type SensitivityStudy=ReturnType<typeof sensitivity>;
export type StudyKind='budget'|'calibration'|'sensitivity';
export type Studies={budget?:BudgetStudy;calibration?:CalibrationStudy;sensitivity?:SensitivityStudy};

export const guides=[
  {id:'green',name:'Green Does Not Mean Wet',label:'January 2024',description:'Compare 5 and 26 January. Monthly Sentinel-2 NDVI describes greenness. The daily dimensionless moisture proxy can change between optical observations.', date:'2024-01-26',layer:'ndvi',budget:5,placement:'distributed'},
  {id:'silence',name:'When Sensors Go Silent',label:'Reliability',description:'A cluster loses communication. Compare both maps and error metrics on the identical cells. Restore the sensors to see which changes came from the outage.',date:'2024-01-26',layer:'moisture',budget:15,placement:'distributed'},
  {id:'budget',name:'How Many Sensors Are Enough?',label:'Repeated trials',description:'Run eight paired seeds. Compare mean error and its spread across layouts, choose a target, and check how often 30% dropout leaves a usable estimate.',date:'2024-01-26',layer:'moisture',budget:10,placement:'integrated'},
  {id:'uncertainty',name:'Can We Trust the Uncertainty?',label:'GP calibration',description:'Compare stated and measured coverage. Fit the interval scale on 2023 synthetic trials, then check it on separate 2024–2025 dates and seeds.',date:'2024-01-26',layer:'uncertainty',budget:20,placement:'distributed'},
] as const;
export type GuideId=typeof guides[number]['id'];
export function guidedSelection(id:GuideId):Selection {
  const guide=guides.find(g=>g.id===id)!;
  return {date:guide.date,scenario:'historical',layer:guide.layer,budget:guide.budget,placement:guide.placement,
    method:'gp',seed:17011,failure:id==='silence'?{...clearFailure(),clusterCell:39,radiusKm:6,clusterLoss:1}:clearFailure()};
}

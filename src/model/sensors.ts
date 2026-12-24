import { clamp } from './data.js';
import type { SensorCoefficients } from './data.js';
import { geometry } from './grid.js';
import type { Geometry } from './grid.js';
import type { Frame } from './moisture.js';
import { normal, randomSource, spatialTexture } from './random.js';

export const sensorBudgets=[1,3,5,10,20] as const;
export type SensorBudget=typeof sensorBudgets[number]|15;
export type Strategy='random'|'distributed'|'uncertainty';
export type Method='idw'|'gp';
export type Reading={cell:number; value:number};
export type EvaluationRow={cell:number;estimate:number;residual:number;std:number|null};
export type Reconstruction={method:Method; evidenceType:'synthetic_reconstruction'; estimate:Float32Array; std:Float32Array|null};

const square=(x:number)=>x*x;
function d2(g:Geometry,a:number,b:number) { return square(g.xKm[a]!-g.xKm[b]!)+square(g.yKm[a]!-g.yKm[b]!); }

function kernel(g:Geometry,sigma:ArrayLike<number>,length:number,a:number,b:number) {
  return sigma[a]!*sigma[b]!*Math.exp(-d2(g,a,b)/(2*length*length));
}

/** Cholesky on at most 20 observations, including a fixed, tiny diagonal stabiliser. */
function factor(g:Geometry, sites:readonly number[],sigma:ArrayLike<number>,c:SensorCoefficients) {
  const n=sites.length,L=new Float64Array(n*n);
  for(let i=0;i<n;i++)for(let j=0;j<=i;j++) {
    let a=kernel(g,sigma,c.lengthKm,sites[i]!,sites[j]!);
    for(let k=0;k<j;k++)a-=L[i*n+k]!*L[j*n+k]!;
    L[i*n+j]=i===j?Math.sqrt(Math.max(Number.EPSILON,a+square(c.measurementStd)+1e-10)):a/L[j*n+j]!;
  }
  return L;
}

function forward(L:Float64Array, values:ArrayLike<number>) {
  const n=values.length, z=new Float64Array(n);
  for(let i=0;i<n;i++) {
    let residual=values[i]!;
    for(let k=0;k<i;k++)residual-=L[i*n+k]!*z[k]!;
    z[i]=residual/L[i*n+i]!;
  }
  return z;
}

function backward(L:Float64Array, values:ArrayLike<number>) {
  const n=values.length,x=new Float64Array(n);
  for(let i=n-1;i>=0;i--) {
    let residual=values[i]!;
    for(let k=i+1;k<n;k++)residual-=L[k*n+i]!*x[k]!;
    x[i]=residual/L[i*n+i]!;
  }
  return x;
}

function posteriorVariance(L:Float64Array,k:Float64Array,priorVariance:number) {
  const projection=forward(L,k);
  for(const entry of projection)priorVariance-=entry*entry;
  return Math.max(0,priorVariance);
}

/** Geometry and public uncertainty are the only fields accepted by placement. */
export function chooseCells(strategy:Strategy,g:Geometry,sigma:ArrayLike<number>,c:SensorCoefficients,count:number,seed:number):number[] {
  if(!Number.isInteger(count)||count<0||count>g.size||count>20) throw new RangeError('Invalid placement count');
  const cells=Array.from({length:g.size},(_,i)=>i),picked:number[]=[];
  if(strategy==='random') {
    const rng=randomSource(seed);
    for(let j=cells.length-1;j>0;j--){const i=Math.floor(rng()*(j+1));[cells[j],cells[i]]=[cells[i]!,cells[j]!];}
    return cells.slice(0,count);
  }
  const centreX=(g.xKm[0]!+g.xKm.at(-1)!)/2,centreY=(g.yKm[0]!+g.yKm.at(-1)!)/2;
  while(picked.length<count) {
    const L=strategy==='uncertainty'?factor(g,picked,sigma,c):null;
    let best=-1,highest=-Infinity;
    for(const i of cells) {
      if(picked.includes(i))continue;
      const score=L?posteriorVariance(L,Float64Array.from(picked,j=>kernel(g,sigma,c.lengthKm,i,j)),square(sigma[i]!)):
        picked.length?Math.min(...picked.map(j=>d2(g,i,j))):-(square(g.xKm[i]!-centreX)+square(g.yKm[i]!-centreY));
      if(score>highest){best=i;highest=score;}
    }
    picked.push(best);
  }
  return picked;
}

/** Greedily reduce integrated posterior variance using the public covariance only. */
export function chooseIntegrated(g:Geometry,sigma:ArrayLike<number>,c:SensorCoefficients,count:number) {
  const size=g.size;
  if(!Number.isInteger(count)||count<0||count>Math.min(20,size)||sigma.length!==size)
    throw new RangeError('Invalid placement count or covariance');
  const cov=Array.from({length:size},(_,i)=>Float64Array.from({length:size},(_,j)=>kernel(g,sigma,c.lengthKm,i,j)));
  const picked:number[]=[],seen=new Set<number>(),noise=square(c.measurementStd)+1e-10;
  while(picked.length<count) {
    let choice=0,best=-Infinity;
    for(let i=0;i<size;i++) {
      if(seen.has(i))continue;
      const row=cov[i]!;
      let score=0;
      for(let j=0;j<size;j++)score+=square(row[j]!);
      score/=row[i]!+noise;
      if(score>best){best=score;choice=i;}
    }
    const pivot=cov[choice]!.slice(),denominator=pivot[choice]!+noise;
    for(let i=0;i<size;i++)for(let j=0;j<=i;j++) {
      const updated=cov[i]![j]!-pivot[i]!*pivot[j]!/denominator;
      cov[i]![j]=updated;
      cov[j]![i]=updated;
    }
    seen.add(choice);picked.push(choice);
  }
  return picked;
}

function reconstruct(method:Method,g:Geometry,base:Float32Array,sigma:Float64Array,observations:readonly Reading[],c:SensorCoefficients):Reconstruction {
  const sites=observations.map(r=>r.cell),residuals=observations.map(r=>r.value-base[r.cell]!);
  const L=method==='gp'?factor(g,sites,sigma,c):null;
  const alpha=L?backward(L,forward(L,residuals)):null;
  const estimate=new Float32Array(g.size),std=L?new Float32Array(g.size):null;
  for(let i=0;i<g.size;i++) {
    if(alpha&&L&&std) {
      const k=Float64Array.from(sites,j=>kernel(g,sigma,c.lengthKm,i,j));
      estimate[i]=clamp(base[i]!+k.reduce((sum,v,j)=>sum+v*alpha[j]!,0));
      std[i]=Math.sqrt(posteriorVariance(L,k,square(sigma[i]!)));
    } else {
      const exact=sites.indexOf(i);
      if(exact>=0){estimate[i]=observations[exact]!.value;continue;}
      let sum=0,weights=0;
      for(let j=0;j<sites.length;j++) {
        const weight=1/Math.pow(d2(g,i,sites[j]!),c.idwPower/2);
        sum+=weight*residuals[j]!;weights+=weight;
      }
      estimate[i]=clamp(base[i]!+(weights>0?sum/weights:0));
    }
  }
  return {method,estimate,std,evidenceType:'synthetic_reconstruction'};
}

function budgetCheck(budget:SensorBudget) {
  if(budget!==15&&!sensorBudgets.includes(budget))throw new RangeError('Choose a supported sensor budget');
}

export function createSensorExperiment(frame:Frame, settings:SensorCoefficients, seed:number,
  initialBudget:SensorBudget=5, benchmarkHoldout?:readonly number[]) {
  const c=structuredClone(settings),g=geometry(structuredClone(frame.grid));
  budgetCheck(initialBudget);
  if(!Number.isSafeInteger(seed)||!Object.values(c).every(Number.isFinite)||c.lengthKm<=0||c.priorStd<=0||
    c.measurementStd<=0||c.coverageDistanceKm<=0||c.idwPower<=0||c.referenceBroadKm<=0||c.referenceLocalKm<=0||
    !Number.isInteger(c.fourierFeatures)||c.fourierFeatures<=0||frame.moisture.length!==g.size||frame.uncertainty.length!==g.size||
    frame.moisture.some(v=>!Number.isFinite(v)||v<0||v>1)||frame.uncertainty.some(v=>!Number.isFinite(v)||v<0||v>1))
    throw new Error('Invalid public sensor inputs');
  const holdout=benchmarkHoldout?new Set(benchmarkHoldout):null;
  if(holdout&&(!holdout.size||holdout.size!==benchmarkHoldout!.length||
    [...holdout].some(i=>!Number.isInteger(i)||i<0||i>=g.size)))
    throw new RangeError('Invalid benchmark holdout');
  const base=frame.moisture.slice();
  const sigma=Float64Array.from(frame.uncertainty,x=>c.priorStd*(.72+c.uncertaintyScale*x));
  const broad=spatialTexture(g.xKm,g.yKm,c.referenceBroadKm,c.fourierFeatures,seed^0x21a73);
  const local=spatialTexture(g.xKm,g.yKm,c.referenceLocalKm,c.fourierFeatures,seed^0xc00d5);
  // Neither array is returned or passed to the placement or reconstruction functions.
  const reference=Float64Array.from(base,(v,i)=>clamp(v+c.referenceBroadStd*broad[i]!+c.referenceLocalStd*local[i]!));
  const rng=randomSource(seed^0x791b6),noisy=Float64Array.from(reference,v=>clamp(v+c.measurementStd*normal(rng)));
  const active=new Map<number,number>();
  let budget=initialBudget;
  const readings=()=>[...active].map(([cell,value])=>({cell,value}));
  function place(cell:number) {
    if(!Number.isInteger(cell)||cell<0||cell>=g.size)throw new RangeError('Sensor location outside the grid');
    if(holdout?.has(cell))throw new RangeError('Sensor location reserved for benchmark evaluation');
    if(!active.has(cell)&&active.size>=budget)throw new RangeError('Sensor budget exhausted');
    const value=noisy[cell]!;active.set(cell,value);return {cell,value};
  }
  function estimate(method:Method){return reconstruct(method,g,base,sigma,readings(),c);}
  function evaluateReadings(method:Method,observations:readonly Reading[],cells:readonly number[]) {
    const ids=new Set(observations.map(r=>r.cell)),evaluation=new Set(cells);
    const valid=(cell:number)=>Number.isInteger(cell)&&cell>=0&&cell<g.size;
    if(observations.length>budget||ids.size!==observations.length||!evaluation.size||evaluation.size!==cells.length||
      observations.some(r=>!valid(r.cell)||!Number.isFinite(r.value)||r.value<0||r.value>1||evaluation.has(r.cell))||
      cells.some(i=>!valid(i))||(holdout&&cells.some(i=>!holdout.has(i))))throw new RangeError('Invalid observations or withheld cells');
    if(!observations.length)return {prediction:null, rows:[] as EvaluationRow[]};
    const prediction=reconstruct(method,g,base,sigma,observations,c);
    const rows=cells.map(cell=>{
      const estimate=prediction.estimate[cell]!;
      return {cell,estimate,residual:estimate-reference[cell]!,std:prediction.std?.[cell]??null};
    });
    return {prediction,rows};
  }

  return {
    evidenceType:'synthetic_sensor_experiment' as const,get budget(){return budget;},
    setBudget(next:SensorBudget){budgetCheck(next);if(next<active.size)throw new RangeError('Remove sensors before reducing the budget');budget=next;},
    grid:structuredClone(g.grid),place,remove(cell:number){return active.delete(cell);},reset(){active.clear();},readings,
    suggest(strategy:Strategy,placementSeed=seed){return chooseCells(strategy,g,sigma,c,Math.min(g.size,budget),placementSeed);},
    autoPlace(strategy:Strategy,placementSeed=seed){
      const plan=chooseCells(strategy,g,sigma,c,Math.min(g.size,budget),placementSeed);
      if(holdout&&plan.some(cell=>holdout.has(cell)))throw new RangeError('Placement overlaps the benchmark holdout');
      active.clear();return plan.map(place);
    },
    reconstruct:estimate,evaluateReadings,
    evaluate(method:Method){
      const {estimate:prediction,std}=estimate(method),sites=[...active.keys()];
      let ae=0,se=0,near=0,n=0,inside=0,totalStd=0;
      for(let i=0;i<g.size;i++){
        if(active.has(i)||(holdout&&!holdout.has(i)))continue;
        const error=Math.abs(prediction[i]!-reference[i]!);
        n++;ae+=error;se+=error*error;
        near+=Number(sites.some(s=>d2(g,i,s)<=square(c.coverageDistanceKm)));
        if(std){totalStd+=std[i]!;inside+=Number(error<=1.96*std[i]!);}
      }
      return {method,sensors:sites.length,withheld:n,mae:n?ae/n:null,rmse:n?Math.sqrt(se/n):null,
        spatialCoverage:n?near/n:null,meanUncertainty:std&&n?totalStd/n:null,
        intervalCoverage95:std&&n?inside/n:null};
    },
  };
}

import type { Coefficients, EnvironmentalAssets } from './data.js';
import { createSimulation } from './moisture.js';
import { budgetStudy, calibration, sensitivity } from './research-analysis.js';
import type { StudyKind } from './research-analysis.js';
import { validateConfiguration } from './research.js';

type Job = {kind:StudyKind; configuration:unknown; assets:EnvironmentalAssets; coefficients:Coefficients};
const worker=self as unknown as {onmessage:(e:MessageEvent<Job>)=>void;postMessage:(data:unknown)=>void};
worker.onmessage=({data})=>{
  try {
    const {kind,assets,coefficients}=data;
    const model=createSimulation(assets,coefficients);
    const config=validateConfiguration(data.configuration,model);
    const progress=(completed:number,total:number)=>worker.postMessage({type:'progress',completed,total});
    const result=kind==='budget'?budgetStudy(model,coefficients,config,progress):
      kind==='calibration'?calibration(model,coefficients,config,progress):sensitivity(assets,coefficients,model,config,progress);
    worker.postMessage({type:'result',kind,result});
  } catch(error) {
    worker.postMessage({type:'error',message:error instanceof Error?error.message:'Experiment could not be calculated.'});
  }
};

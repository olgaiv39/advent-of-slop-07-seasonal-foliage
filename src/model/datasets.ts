import { loadModelAssets } from './data.js';

const coefficientsSha256='9d497b00fd96a32a96668147b2900b07d21069d78fa2638c87dbb3405c23d2b0';
export const legacyDataset={
  id:'jonkershoek-2021-2025-a43d211f', path:'data', label:'2021–2025',
  start:'2021-01-01', end:'2025-12-31', rainThrough:'2025-12-31', scenes:102, opticalMonths:57, months:60,
  manifestSha256:'a43d211f5209da819490c5f7d7ba6cf00155e42cfab847804841176fb06def64', coefficientsSha256,
} as const;
export const extendedDataset={
  id:'jonkershoek-2021-2026-eab55525', path:'data-2026', label:'2021–Nov 2026',
  start:'2021-01-01', end:'2026-11-30', rainThrough:'2026-09-30', scenes:124, opticalMonths:68, months:71,
  manifestSha256:'eab555254f0eee62110354e3889d6bce2ac67a377553a0c19fe5dee25cc12104', coefficientsSha256,
} as const;
export const datasets=[extendedDataset,legacyDataset] as const;
export type Dataset=(typeof datasets)[number];
export function knownDataset(id:unknown):Dataset|undefined {
  return datasets.find(dataset=>dataset.id===id);
}

const supported=(id:unknown)=>{
  const dataset=knownDataset(id);
  if(!dataset)throw new Error('Unsupported or unknown environmental dataset.');
  return dataset;
};

export function experimentDataset(fragment:string):Dataset|null {
  if(!fragment.startsWith('#experiment='))return null;
  const match=/^#experiment=([A-Za-z0-9_-]{1,6000})(?:&.*)?$/.exec(fragment);
  if(!match)throw new Error('Invalid experiment link.');
  const data:unknown=JSON.parse(atob(match[1]!.replaceAll('-','+').replaceAll('_','/')));
  if(!Array.isArray(data)||data.length!==14)throw new Error('Incomplete experiment link.');
  return supported(data[2]);
}

export function locationDataset(url:URL):Dataset {
  const id=url.searchParams.get('dataset');
  const explicit=id===null?null:supported(id);
  return experimentDataset(url.hash)??explicit??extendedDataset;
}

export function datasetUrl(base:URL,dataset:Dataset,hash='') {
  const next=new URL(base);
  if(dataset===extendedDataset)next.searchParams.delete('dataset');
  else next.searchParams.set('dataset',dataset.id);
  next.hash=hash;
  return next;
}

export function datasetForDateRange(start:string,end:string):Dataset|undefined {
  return datasets.find(snapshot=>snapshot.start===start&&snapshot.end===end);
}

export async function loadVerifiedDataset(dataset:Dataset,base:URL,request:typeof fetch=globalThis.fetch) {
  const folder=new URL(`./${dataset.path}/`,base);
  async function checked(name:string,expected:string) {
    const response=await request(new URL(name,folder));
    if(!response.ok)throw new Error(`Could not load ${name}: ${response.status}`);
    const bytes=await response.arrayBuffer();
    const digest=await crypto.subtle.digest('SHA-256',bytes);
    const actual=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
    if(actual!==expected)throw new Error(`Data integrity check failed for ${name}.`);
    return bytes;
  }
  const manifest=await checked('provenance.json',dataset.manifestSha256);
  const metadata=JSON.parse(new TextDecoder().decode(manifest)) as {
    study:{start:string;end:string};exports:Record<string,{sha256:string}>;
  };
  if(metadata.study.start!==dataset.start||metadata.study.end!==dataset.end)throw new Error('Dataset date range does not match the release.');
  return loadModelAssets(folder,async input=>{
    const name=String(input).slice(folder.href.length);
    if(name==='provenance.json')return new Response(manifest);
    const expected=name==='model/coefficients.json'?dataset.coefficientsSha256:metadata.exports[name]?.sha256;
    if(!expected)throw new Error(`Unlisted environmental payload ${name}.`);
    return new Response(await checked(name,expected));
  });
}

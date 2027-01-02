import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { createSimulation, loadModelAssets } from '../dist/model/index.js';
import { clearFailure, configuration, runExperiment } from '../dist/model/research.js';
import { evidence } from '../dist/model/research-export.js';
import { guidedSelection } from '../dist/model/research-analysis.js';

const data = new URL('../public/data/', import.meta.url);
const { assets, coefficients } = await loadModelAssets(data, async url => new Response(await readFile(url)));
const simulation = createSimulation(assets, coefficients);
const sha = async name => createHash('sha256').update(await readFile(new URL(name, data))).digest('hex');
const identity = { applicationRevision:null, manifestSha256:await sha('provenance.json'),
  coefficientsSha256:await sha('model/coefficients.json') };
const guide = guidedSelection('silence');
const records = Object.fromEntries(['gp','idw','unobserved'].map(mode=>{
  const config = configuration(simulation, coefficients.sensor, { ...guide, method:mode==='idw'?'idw':'gp',
    failure:mode==='unobserved'?{...clearFailure(), dropout:1}:guide.failure });
  const result = runExperiment(simulation, coefficients.sensor, config);
  return [mode, evidence('Deterministic replay fixture', config, result, {}, identity)];
}));
process.stdout.write(JSON.stringify(records));

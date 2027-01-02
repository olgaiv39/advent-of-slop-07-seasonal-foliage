import { readFile } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const [dataPath, modelPath] = process.argv.slice(2);
const data = pathToFileURL(resolve(dataPath) + sep);
const model = pathToFileURL(resolve(modelPath) + sep);
const { createSimulation, loadModelAssets } = await import(new URL('index.js', model));
const { clearFailure, runExperiment, validateConfiguration } = await import(new URL('research.js', model));

const { assets, coefficients } = await loadModelAssets(data, async url => new Response(await readFile(url)));
const simulation = createSimulation(assets, coefficients);
let input = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) input += chunk;
const configuration = validateConfiguration(JSON.parse(input), simulation);
const baselineConfiguration = { ...configuration, failure:clearFailure() };
const result = runExperiment(simulation, coefficients.sensor, configuration);
process.stdout.write(JSON.stringify({ configuration, baselineConfiguration, result }));

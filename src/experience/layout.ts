import { geographyMarkup } from './geography.js';
import { copy, layerInfo, location, methods, modes, scenarioNames, sources, species, strategies } from './copy.js';
import { sensorBudgets } from '../model/index.js';
import { icon } from './icons.js';
import { benchmarkLegend, chartLegend } from './charts.js';
import {datasets,extendedDataset} from '../model/datasets.js';
import type {Dataset} from '../model/datasets.js';

const options=(entries:Record<string,string>)=>Object.entries(entries).map(([id,name])=>`<option value="${id}">${name}</option>`).join('');
const nav=(Object.entries(modes)).map(([mode,label])=>`<button data-mode="${mode}" aria-pressed="${mode==='observe'}">${label}</button>`).join('');
const scenarios=options(scenarioNames);
const terrainToggle=(id:string)=>`<button id="${id}" class="chip terrain-toggle" aria-pressed="true" title="Toggle hillshade and elevation contours">${icon('contour')} Terrain</button>`;
const chartPanel=(plot:string,readout:string)=>`
  <canvas id="${plot}" class="history-plot" tabindex="0" aria-label="Inspect daily moisture and monthly NDVI and NDMI with the left and right arrow keys"></canvas>
  <div class="chart-label">${chartLegend}</div>
  <p id="${readout}" class="chart-reading" role="status"></p>`;
const help=(id:string,label:string,text:string)=>`<details class="definition" id="${id}"><summary>${icon('info')} ${label}</summary><p class="note">${text}</p></details>`;
const layerNames=options(Object.fromEntries(Object.entries(layerInfo).map(([id,layer])=>[id,layer.name])));
const budgets=sensorBudgets.map(n=>`<option value="${n}" ${n===5?'selected':''}>${n} sensors</option>`).join('');
const lens=species.map((s,i)=>`<button type="button" class="chip" data-species="${i}" aria-pressed="${i===0}">${s.name}</button>`).join('');


export function layout(dataset:Dataset) {
  const firstYear=Number(dataset.start.slice(0,4)),lastYear=Number(dataset.end.slice(0,4));
  const years=Array.from({length:lastYear-firstYear+1},(_,i)=>firstYear+i);
  return `
    <a class="skip" href="#experience">Skip to the experience</a>
    <header class="masthead">
      <button class="wordmark" data-mode="observe" aria-label="Jonkershoek, Observe">
        <span class="leaf-mark" aria-hidden="true">❧</span>
        <span>Jonkershoek<small>WESTERN CAPE · ${dataset.label}</small></span>
      </button>
      <nav class="tabs" aria-label="Experience modes">${nav}</nav>
      <button id="inside" class="inside">${copy.inside} ${icon('northeast')}</button>
    </header>
    <div id="experience">
      <section id="observe-view" aria-label="Observe the living landscape">
        <div class="scene">
          <canvas id="landscape" aria-label="Illustrated mountain fynbos with seasonally changing plants" role="img"></canvas>
          <div class="scene-scrim"></div>
          <div class="opening">
            <p class="eyebrow"><span aria-hidden="true"></span> A living landscape of the Western Cape</p>
            <h1>The Forest<br/>Before the <em>Fire</em></h1>
            <p class="opening-line">${copy.opening}</p>
          </div>
          <div class="scene-bottom">
            <div class="scene-caption"><span class="locator" aria-hidden="true"></span><div><span>JONKERSHOEK NATURE RESERVE</span><small id="ecology-caption"></small></div></div>
            <div class="scene-actions">
              <button id="lens-toggle" class="glass" aria-expanded="false">${icon('lens')} ${copy.fieldLens}</button>
              <button id="geo-toggle" class="glass" aria-haspopup="dialog" aria-expanded="false" aria-controls="geographic-lens">Geographic Lens</button>
              <button id="fullscreen" class="glass icon-button" aria-label="${copy.fullscreen}" title="${copy.fullscreen}">${icon('fullscreen')}</button>
              <button id="hide" class="glass icon-button" aria-label="${copy.hide}" title="${copy.hide}">${icon('hide')}</button>
            </div>
          </div>
          <aside id="lens" class="specimen" hidden aria-label="Field lens">
            <div class="specimen-note">
              <div class="reading-label">Field lens</div>
              <h2 id="species-name"></h2>
              <p class="latin" id="species-latin"></p>
              <p id="species-text"></p>
              <details class="specimen-facts">
                <summary>Habitat, seasons and local evidence</summary>
                <p id="species-facts"></p>
                <a id="species-source" href="#">SANBI botanical reference ↗</a>
                <a id="species-local" href="#" hidden>Jonkershoek record ↗</a>
              </details>
              <div class="species-tabs">${lens}</div>
            </div>
          </aside>
          <button class="glass" id="restore" hidden>${icon('restore')} ${copy.show}</button>
        </div>
      </section>
      <section id="beneath-view" class="lab" aria-labelledby="beneath-heading" hidden>
        <header class="lab-heading"><div><p class="eyebrow">Environmental layers</p><h2 id="beneath-heading">${copy.beneath}</h2></div><p class="lab-date" id="beneath-date"></p></header>
        <div class="lab-layout">
          <div class="visual-panel">
            <div class="terrain-head"><span>${copy.terrain}</span><div class="map-tools">${terrainToggle('env-terrain')}<button class="inline" id="sync" aria-pressed="false">Compare side by side</button></div></div>
            <div id="environment-maps" class="map-deck">
              <div class="map-pane"><h3 id="main-map-label"></h3><div id="env-map"></div></div>
              <div class="map-pane" id="env-compare-pane" hidden><h3 id="other-map-label">Historical replay</h3><div id="env-compare"></div></div>
            </div>
            <div class="legend" id="environment-legend"></div>
            <p id="map-note" class="map-note"></p>
            <details id="trend-detail" class="chart-block"><summary>Cell history</summary>
              <div class="chart-top"><h3 id="history-caption">Observation record</h3><button id="enlarge-chart" class="chip" title="Open larger chart">${icon('fullscreen')} Expand</button></div>
              ${chartPanel('trend','trend-readout')}
              <p class="note">The line shows daily simulated moisture. Individual satellite composites are plotted on their availability dates after month-end. Gaps remain unfilled.</p>
            </details>
          </div>
          <aside class="paper-panel">
            <label class="picker">Environmental layer<select id="layer">${layerNames}</select></label>
            <label class="picker">Scenario<select id="scenario">${scenarios}</select></label>
            <p id="scenario-note" class="note" hidden>${copy.comparisonScope}</p>
            <div class="selected-reading" id="cell-reading"></div>
            <details><summary>Layer source and resolution</summary><p class="note" id="layer-metadata"></p><p class="note">Terrain context uses Copernicus GLO-30 aggregated to 32 × 32 cells. Static land cover uses ESA WorldCover 2021 at 10 m, aggregated as fractions. The scientific replay and sensor experiments use the 12 × 12 grid.</p></details>
            ${help('environment-definitions','NDVI, NDMI and VPD','NDVI uses the contrast between near-infrared and red reflectance to indicate greenness. NDMI compares near-infrared and shortwave-infrared reflectance and is sensitive to vegetation moisture. VPD measures the air’s drying demand in kilopascals. The moisture state is a separate, dimensionless simulation.')}
            <div class="guided">
              <h3>${copy.january}</h3>
              <p>${copy.januaryHelp}</p>
              <div class="row"><button id="jan-early" class="chip">5 January</button><button id="jan-late" class="chip">26 January</button></div>
            </div>
          </aside>
        </div>
      </section>
      <section id="sensors-view" class="lab" aria-labelledby="sensors-heading" hidden>
        <header class="lab-heading"><div><p class="eyebrow">Synthetic field experiment</p><h2 id="sensors-heading">Place the sensors</h2><p class="lab-question">${copy.sensorQuestion}</p></div><div><p id="sensors-date" class="lab-date"></p><button class="chip" id="explore-experiments" type="button">Explore experiments</button></div></header>
        <div class="lab-layout" id="placement-workspace">
          <div class="visual-panel">
            <div class="terrain-head"><span>${copy.terrain}</span><div class="map-tools"><span class="terrain-sub">12 × 12 cells</span>${terrainToggle('sensor-terrain')}</div></div>
            <div id="sensor-maps" class="map-deck">
              <div class="map-pane"><h3 id="experiment-map-label">Your layout</h3><div id="sensor-map"></div></div>
              <div class="map-pane" id="sensor-compare-pane" hidden><h3 id="sensor-compare-label"></h3><div id="sensor-compare"></div></div>
            </div>
            <div id="sensor-legend" class="legend"></div>
            <p id="sensor-status" class="map-note" role="status">Select a cell to place a sensor.</p>
          </div>
          <aside class="paper-panel">
            <div class="two-fields">
              <label class="picker">Budget<select id="budget">${budgets}</select></label>
              <label class="picker">Reconstruction<select id="method">${options(methods)}</select></label>
            </div>
            <label class="picker">Placement<select id="strategy">${options(strategies)}</select></label>
            <div class="control-row">
              <button class="chip" id="move" aria-pressed="false">Move sensor</button>
              <button class="chip" id="reset-sensors" title="Remove all sensors">${icon('reset')} Reset layout</button>
              <button class="chip" id="reveal-uncertainty" aria-pressed="false">Show uncertainty</button>
            </div>
            <p class="note" id="move-help">Select a sensor again to remove it.</p>
            <div id="metrics"></div>
            <label class="picker">Compare placement<select id="compare-strategy"><option value="">Single layout</option>${options({random:strategies.random,distributed:strategies.distributed,uncertainty:strategies.uncertainty})}</select></label>
            <section id="comparison-metrics" class="comparison-result" aria-label="Paired sensor trial" hidden></section>
            <details id="budget-benchmark" class="chart-block"><summary>Sensor-budget benchmark</summary>
              <p id="benchmark-note" class="note">Precomputed synthetic benchmark across dates and seeds. Loading…</p>
              <canvas id="budget-plot" class="budget-plot" role="img" aria-label="Benchmark RMSE at 1, 3, 5, 10 and 20 sensors for four placement strategies"></canvas>
              <div class="chart-label">${benchmarkLegend.map(s=>`<span><i class="swatch" style="--swatch:${s.colour}"></i>${s.name}</span>`).join('')}</div>
              <p class="note" id="benchmark-at-budget"></p>
            </details>
            ${help('sensor-definitions','Gaussian process, IDW and RMSE','A Gaussian process combines virtual readings with a spatial covariance model and supplies a prediction spread. Inverse distance weighting (IDW) gives nearby readings more influence and has no built-in spread. RMSE is the root mean square of withheld errors and gives more weight to large errors than MAE. Smaller errors are better on the same withheld cells.') }
            <details id="benefit"><summary>What would more sensors change?</summary><p id="benefit-text" class="note"></p></details>
            <p class="note sensor-scope">${copy.sensorScope}</p>
            <button id="export-report" class="outlined">${copy.report} ${icon('download')}</button>
          </aside>
        </div>
        <div id="research-workspace" hidden></div>
      </section>
    </div>
    <footer id="timeline" class="time-deck" aria-label="Historical timeline">
      <div class="time-top">
        <div class="date-block"><strong id="active-season">Spring</strong><time id="active-date" datetime="2024-10-18">18 October 2024</time><small id="active-weather"></small><small id="active-comparison" hidden>CHIRPS comparison unavailable</small></div>
        <div class="time-controls">
          <button class="round primary" id="play" aria-label="Pause timeline" title="Pause timeline">${icon('pause')}</button>
          <button class="round" id="previous-season" aria-label="Previous season" title="Previous season">${icon('previous')}</button>
          <button class="round" id="next-season" aria-label="Next season" title="Next season">${icon('next')}</button>
          <label class="compact" for="speed">Speed<select id="speed"><option value="1">1×</option><option value="2">2×</option><option value="5">5×</option><option value="15">15×</option></select></label>
          <label class="compact" for="year">Year<select id="year">${years.map(y=>`<option>${y}</option>`).join('')}</select></label>
          <label class="compact calendar" for="date">Date<input type="date" id="date" min="${dataset.start}" max="${dataset.end}"/></label>
        </div>
        <div class="utility">
          <button id="postcard" class="subtle">${icon('download')} ${copy.postcard}</button>
          <details id="settings"><summary>Settings</summary>
            <div class="setting-panel">
              <label class="picker" for="dataset-select">Environmental record<select id="dataset-select" autocomplete="off">${datasets.map(item=>`<option value="${item.id}"${item===dataset?' selected':''}>${item.label}</option>`).join('')}</select></label>
              <button type="button" class="chip" id="sound" aria-pressed="false">${copy.sound} off</button>
              <label class="picker">Volume<input type="range" id="volume" min="0" max="100" step="5" value="30"></label>
              <label class="check"><input type="checkbox" id="low-effects"> ${copy.reduced}</label>
              <button class="subtle" id="restart">${icon('reset')} ${copy.restart}</button>
            </div>
          </details>
        </div>
      </div>
      <div class="timeline-track">
        <div class="scrub-controls">
          <button class="round skip-day" id="previous-day" aria-label="Previous day" title="Previous day">${icon('previous')}</button>
          <input id="scrub" type="range" min="0" max="364" value="290" aria-label="Timeline date within the selected year">
          <button class="round skip-day" id="next-day" aria-label="Next day" title="Next day">${icon('next')}</button>
        </div>
        <div class="season-labels" aria-label="Jump to season">
          <button data-month="01">Summer</button><button data-month="03">Autumn</button><button data-month="06">Winter</button><button data-month="09">Spring</button><button data-month="12" aria-label="December, summer">Summer</button>
        </div>
      </div>
    </footer>
    <dialog id="model-dialog">
      <div class="modal-heading"><div><p class="eyebrow">Methods &amp; sources</p><h2>${copy.inside}</h2></div><button id="close-model" class="round" aria-label="Close Inside the Model" title="Close">${icon('close')}</button></div>
      <p>${location}. This 23.1 × 22.2 km study window covers mountain fynbos and the valleys around it. The landscape is an original illustration of the region.</p>
      <details open><summary>Weather, terrain and vegetation</summary><p>Daily ${dataset.label} replay uses ERA5 precipitation and wind, ERA5-Land temperature, humidity and shallow soil water, with CHIRPS available for rainfall comparison. They describe coarse regional conditions. Terrain and land cover shape variation within the simulation grid.</p><p>There are ${dataset.scenes} accepted satellite scenes and observations in ${dataset.opticalMonths} of ${dataset.months} calendar months. A monthly optical composite becomes usable the following month. Cloud gaps stay visible. NDVI describes greenness; NDMI is a reflectance index sensitive to moisture. These are separate from field water content.</p><p>CHIRPS comparison through ${dataset.rainThrough}, independent of the ERA5 driving series.${dataset===extendedDataset?' October and November comparison values are unavailable in this release. The extended retrospective seasonal reference changes 52 historical anomaly months. The original series remains in the 2021–2025 record. These retrospective anomalies are not causal predictors.':''}</p></details>
      <details><summary>The simulated moisture state</summary><p>Rainfall replenishes a bounded daily state. Vapour pressure deficit and gradual drying reduce it. Shallow soil water, vegetation response times, slope, elevation and north-facing solar exposure influence the response. Clearer NDMI gives a stronger constraint. Uncertainty rises when observations are sparse.</p><p>The state is dimensionless. Plant growth, flowering, weather visuals and the ambient soundscape are illustrative. No field measurements overlap the replay. The model provides no operational wildfire forecast.</p></details>
      <details><summary>Historical observations and exploratory regression</summary><p>At one Jonkershoek site, 51 published gravimetric sample means cover 14 dates from 2016 to 2018. Earlier weather matched all dates, including four source-flagged means. Only two Landsat dates and no Sentinel-2 dates met the optical threshold.</p><p>In six chronological test dates for one proteoid group, MAE / RMSE in measured LFMC percentage points was 5.190 / 5.532 for the training mean, 4.325 / 4.810 for the seasonal mean and 3.497 / 3.965 for weather-only ridge. These exploratory fits describe one site and are excluded from the landscape model.</p></details>
      <details><summary>Synthetic sensors and uncertainty</summary><p>Sensors sample a deterministic, spatially correlated reference with noise. Placement uses geometry or the public prior. IDW and GP interpolate deviations from that prior. Errors use unsampled cells, or the common holdout when comparing plans.</p><p>${copy.sensorLimit} Results vary by seed, date, placement and budget.</p></details>
      <details><summary>Original datasets and botanical sources</summary><ul>${sources.map(([s,u])=>`<li><a href="${u}" target="_blank" rel="noopener">${s} ↗</a></li>`).join('')}${species.map(s=>`<li><a href="${s.source}" target="_blank" rel="noopener">${s.scientific} · SANBI ↗</a></li>`).join('')}</ul><p><a href="./${dataset.path}/provenance.json">Data manifest</a> · <a href="./data/model/benchmark.json">Sensor benchmark</a> · <a href="https://github.com/olgaiv39/advent-of-slop-07-seasonal-foliage#readme">Reproduction and licences</a></p></details>
    </dialog>
    ${geographyMarkup}
    <dialog id="chart-dialog" aria-label="Expanded cell history">
      <div class="modal-heading"><div><p class="eyebrow">Environmental layers</p><h2>Cell history</h2><p id="expanded-caption" class="note"></p></div><button id="close-chart" class="round" aria-label="Close expanded chart" title="Close">${icon('close')}</button></div>
      ${chartPanel('wide-trend','wide-trend-readout')}
      <p class="note">Use the chart’s arrow keys or touch the plot to inspect a date. The dashed marker identifies the selected timeline date.</p>
    </dialog>
    <div id="app-status" class="sr-only" role="status"></div>
  `;
}

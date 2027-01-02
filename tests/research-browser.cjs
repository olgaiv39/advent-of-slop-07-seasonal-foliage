const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { runClipboardCases } = require('./research-clipboard-cases.cjs');
const { runNotebookCases } = require('./notebook-browser.cjs');
const { runNavigationCases } = require('./notebook-navigation-cases.cjs');
const { chromium } = require(process.env.FOREST_PLAYWRIGHT || 'playwright');

const url = process.argv[2] || 'http://127.0.0.1:4173/advent-of-slop-07-seasonal-foliage/';
const sizes = [[1440,900],[1280,800],[768,1024],[390,844],[375,667]];
const artifact = process.env.FOREST_CAPTURE === '1';
const mode = (page, id) => page.locator(`.tabs [data-mode="${id}"]`).click();
const click = (page, id) => page.locator('#' + id).click();
const openGuide = (page, id) => page.locator(`[data-guide="${id}"]`).click();
const text = (page,id) => page.locator('#'+id).textContent();

async function shot(page, name) {
  if (artifact) await page.screenshot({path:'qa-output/'+name+'.jpg',type:'jpeg',quality:84,fullPage:true,animations:'disabled'});
}
async function download(page,id,expected,captureName=expected) {
  const [file]=await Promise.all([page.waitForEvent('download'),click(page,id)]);
  assert.equal(file.suggestedFilename(),expected);
  if(artifact)await file.saveAs('qa-output/'+captureName);
  return fs.readFile(await file.path(),'utf8');
}
async function waitText(page,id,query) {
  await page.waitForFunction(([id,q])=>document.getElementById(id)?.textContent.includes(q),[id,query]);
}

(async()=>{
  if(artifact)await fs.mkdir('qa-output',{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.FOREST_CHROMIUM||undefined});
  const errors=[];
  try {
    for(const [width,height] of sizes){
      const ctx=await browser.newContext({viewport:{width,height},reducedMotion:'reduce',isMobile:width<500,hasTouch:width<500});
      const p=await ctx.newPage();
      p.on('pageerror',err=>errors.push(err.message));
      p.on('response',response=>{if(response.status()>=400&&response.url().startsWith(url)&&!response.url().endsWith('/favicon.ico'))errors.push(String(response.status())+' '+response.url());});
      await p.goto(url);
      await p.waitForSelector('#app[data-ready=true]');
      assert(await p.locator('#observe-view h1').isVisible());
      assert.equal(await p.locator('advent-badge[day="7"][name="Seasonal foliage"]').count(),1);
      await mode(p,'beneath');
      assert(await p.locator('#beneath-view h2').isVisible());
      await mode(p,'sensors');
      await click(p,'explore-experiments');
      await p.waitForSelector('#research-title');
      assert(await p.locator('#sensors-date').isHidden());
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await openGuide(p,'green');
      assert.match(await text(p,'research-guide-note'),/0\.5229 → 0\.5229.*0\.2137 → 0\.1482/s);
      await openGuide(p,'silence');
      assert.match(await text(p,'research-guide-note'),/15 → \d+ active sensors/);
      assert.match(await text(p,'research-comparison'),/fixed evaluation cells/);
      if(width===390){
        assert.equal(await p.locator('#research-failure').getAttribute('open'),null);
        await shot(p,'research-mobile');
      }
      if(width!==1440){await ctx.close();continue;}
      await shot(p,'research-reliability');
      await p.locator('#r-dropout').fill('100');
      await waitText(p,'research-comparison','No degraded map or error is estimated');
      await click(p,'research-restore-sensors');
      assert(!await p.getByText('No degraded map or error is estimated.').count());
      await openGuide(p,'budget');
      await waitText(p,'research-status','analysis complete');
      assert.equal(await p.locator('#research-result-budget tbody tr').count(),24);
      await p.locator('#research-target').fill('0.075');
      assert.match(await text(p,'research-target-result'),/Smallest tested budget|No tested combination/);
      await shot(p,'research-budget');
      await openGuide(p,'uncertainty');
      await waitText(p,'research-status','analysis complete');
      assert.match(await text(p,'research-result-calibration'),/fit and \d+ evaluation cell trials/);
      await shot(p,'research-calibration');
      await click(p,'research-tab-sensitivity');
      await click(p,'research-run-sensitivity');
      await click(p,'research-cancel-sensitivity');
      assert.match(await text(p,'research-status'),/cancelled/);
      await click(p,'research-run-sensitivity');
      await waitText(p,'research-status','analysis complete');
      assert.match(await text(p,'research-result-sensitivity'),/12 draws/);
      await shot(p,'research-sensitivity');
      await openGuide(p,'silence');
      await p.locator('.research-export summary').click();
      const config=JSON.parse(await download(p,'research-config-export','jonkershoek-experiment.json'));
      const json=JSON.parse(await download(p,'research-json','jonkershoek-results.json'));
      assert.deepEqual(config,json.configuration);
      assert.equal(json.schemaVersion,2);
      assert.match(json.provenance.manifestSha256,/^[a-f0-9]{64}$/);
      assert.match(json.provenance.coefficientsSha256,/^[a-f0-9]{64}$/);
      if (process.env.FOREST_EXPECTED_REVISION) assert.equal(json.provenance.applicationRevision,process.env.FOREST_EXPECTED_REVISION);
      assert(json.result.baseline.metrics.active>json.result.degraded.metrics.active);
      assert.equal(json.result.baseline.metrics.evaluated,json.result.degraded.metrics.evaluated);
      assert.match(await download(p,'research-csv','jonkershoek-results.csv'),/cluster dropout/);
      assert.match(await download(p,'research-report','jonkershoek-report.html'),/Print \/ save as PDF/);
      const legacy='{"date":"2024-01-05","sensors":[1,2],"budget":5,"method":"idw"}';
      await p.evaluate(s=>localStorage.setItem('jonkershoek-field-notes-v1',s),legacy);
      await p.locator('#research-file').setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from('{}')});
      await waitText(p,'research-status','unsupported schema');
      await p.locator('#research-file').setInputFiles({name:'trial.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(config))});
      await waitText(p,'research-status','unsaved draft');
      await p.evaluate(()=>{
        const original=File.prototype.text;
        File.prototype.text=function(){
          if(this.name!=='earlier.json')return original.call(this);
          return new Promise(resolve=>{window.finishEarlierImport=async()=>{
            resolve(await original.call(this));
            await Promise.resolve();
          };});
        };
      });
      const load=(name,value)=>p.locator('#research-file').setInputFiles({
        name,mimeType:'application/json',buffer:Buffer.from(JSON.stringify(value)),
      });
      await load('earlier.json',{...config,seed:42});
      await p.waitForFunction(()=>typeof window.finishEarlierImport==='function');
      const legacyExport={...json,schemaVersion:1,configuration:{...config,seed:73}};
      await load('newer.json',legacyExport);
      await p.waitForFunction(()=>document.querySelector('#r-seed').value==='73');
      await p.evaluate(async()=>{await window.finishEarlierImport();});
      assert.equal(await p.locator('#r-seed').inputValue(),'73');
      await load('trial.json',config);
      await p.waitForFunction(seed=>document.querySelector('#r-seed').value===String(seed),config.seed);
      await p.evaluate(()=>{
        delete window.finishEarlierImport;
        const set=window.setTimeout, clear=window.clearTimeout;
        let failure;
        window.setTimeout=function(callback,delay,...args){
          if(delay!==160)return set.call(this,callback,delay,...args);
          failure=()=>callback(...args);
          return -1;
        };
        window.clearTimeout=function(id){if(id===-1)failure=undefined;else clear.call(this,id);};
        window.finishFailureEdit=()=>{failure();window.setTimeout=set;window.clearTimeout=clear;};
      });
      await load('earlier.json',{...config,seed:42});
      await p.waitForFunction(()=>typeof window.finishEarlierImport==='function');
      if(await p.locator('#research-failure').getAttribute('open')===null)await p.locator('#research-failure summary').click();
      await p.locator('#r-dropout').fill('73');
      await p.evaluate(async()=>{await window.finishEarlierImport();});
      assert.equal(await p.locator('#r-dropout').inputValue(),'73');
      assert.equal(await p.locator('#r-seed').inputValue(),String(config.seed));
      await p.evaluate(()=>window.finishFailureEdit());
      const afterRace=JSON.parse(await download(p,'research-json','jonkershoek-results.json','jonkershoek-after-import-race.json'));
      assert.equal(afterRace.configuration.seed,config.seed);
      assert.equal(afterRace.configuration.failure.dropout,.73);
      assert.deepEqual(afterRace.result.withheld,config.withheld);
      await load('trial.json',config);
      await waitText(p,'research-status','unsaved draft');
      assert.equal(await p.evaluate(()=>localStorage.getItem('jonkershoek-field-notes-v1')),legacy);
      assert.equal(await p.evaluate(()=>localStorage.getItem('jonkershoek-research-notebook-v1')),null);
      await click(p,'research-tab-notebook');
      await p.locator('#research-name').fill('Outage A');
      await click(p,'research-save');
      await waitText(p,'research-status','saved');
      await click(p,'research-tab-reliability');
      await click(p,'research-restore-sensors');
      await p.locator('#research-config summary').click();
      await click(p,'research-duplicate');
      await click(p,'research-tab-notebook');
      await p.locator('#research-name').fill('Outage B');
      await click(p,'research-save');
      const entries=await p.evaluate(()=>JSON.parse(localStorage.getItem('jonkershoek-research-notebook-v1')).entries);
      assert.equal(entries.length,2);
      await p.locator('#research-first').selectOption(entries[0].id);
      await p.locator('#research-second').selectOption(entries[1].id);
      await click(p,'research-compare');
      assert.match(await text(p,'research-history-compare'),/Matched synthetic target/);
      assert.equal(JSON.parse(await download(p,'research-export-comparison','jonkershoek-notebook-comparison.json')).experiments.length,2);
      await ctx.grantPermissions(['clipboard-read','clipboard-write']);
      await click(p,'research-share');
      await p.waitForFunction(()=>/copied|selected link/.test(document.getElementById('research-status').textContent));
      const link=await p.evaluate(async()=>document.getElementById('research-share-address').hidden?navigator.clipboard.readText():document.getElementById('research-share-address').value);
      assert(link.includes('#experiment='));
      await p.goto('about:blank');
      await p.goto(link);
      await waitText(p,'research-status','Shared configuration loaded');
      assert.equal(await p.evaluate(()=>localStorage.getItem('jonkershoek-field-notes-v1')),legacy);
      assert.equal(await p.evaluate(()=>JSON.parse(localStorage.getItem('jonkershoek-research-notebook-v1')).entries.length),2);
      await click(p,'research-tab-notebook');
      p.once('dialog',d=>d.dismiss());
      await click(p,'research-clear');
      assert.equal(await p.locator('#research-notebook-list [data-note="open"]').count(),2);
      p.once('dialog',d=>d.accept());
      await click(p,'research-clear');
      await waitText(p,'research-notebook-list','No saved experiments');
      await click(p,'research-back');
      assert(await p.locator('#placement-workspace').isVisible());
      await mode(p,'observe');
      assert(await p.locator('#postcard').isVisible());
      await ctx.close();
    }
    const clipboard = await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce'});
    try {
      const p=await clipboard.newPage();
      p.on('pageerror',err=>errors.push(err.message));
      await p.goto(url);
      await p.waitForSelector('#app[data-ready=true]');
      const results=await runClipboardCases(p);
      console.log(`${results.length} controlled Clipboard ordering and ownership cases passed in Chromium.`);
    } finally {await clipboard.close();}
    assert.deepEqual(errors,[]);
    console.log('Research guides, zero-sensor behavior, workers, downloads, import, sharing and notebook passed in Chromium across all five layouts.');
    const notebookChecks=await runNotebookCases(browser,url,artifact?'qa-output/notebook':undefined);
    console.log(`Notebook cases passed across ${notebookChecks.length} native viewport sizes and both data versions.`);
    const navigation=await runNavigationCases(browser,url,{viewports:[[1440,900]]});
    console.log(`${navigation[0].checks.length} shared-link navigation controls passed in Chromium.`);
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

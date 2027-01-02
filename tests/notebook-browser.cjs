/* Native regression cases. All storage faults are confined to disposable Playwright contexts. */
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');

const KEY='jonkershoek-research-notebook-v1';
const LEGACY='jonkershoek-2021-2025-a43d211f';
const EXTENDED='jonkershoek-2021-2026-eab55525';
const click=(p,id)=>p.locator('#'+id).click();
const raw=p=>p.evaluate(k=>localStorage.getItem(k),KEY);
const entries=async p=>JSON.parse(await raw(p))?.entries??[];
const names=async p=>(await entries(p)).map(n=>n.title);
const warning=p=>p.locator('#research-storage-status').textContent();
const routing=(base,legacy)=>{const u=new URL(base);if(legacy)u.searchParams.set('dataset',LEGACY);return u.href;};

async function ready(page,url) {
  await page.goto(url);await page.locator('#app[data-ready=true]').waitFor();
}
async function notebook(page) {
  await page.locator('.tabs [data-mode=sensors]').click();await click(page,'explore-experiments');
  await click(page,'research-tab-notebook');
}
async function recovery(page) {
  const detail=page.locator('#research-storage-recovery');
  if(await detail.getAttribute('open')===null)await detail.locator('summary').click();
}
async function save(page,title) {
  await page.locator('#research-name').fill(title);await click(page,'research-save');
}
async function download(page,id,dest) {
  const [file]=await Promise.all([page.waitForEvent('download'),click(page,id)]);
  if(dest)await file.saveAs(dest);
  return JSON.parse(await fs.readFile(await file.path(),'utf8'));
}
async function caseStorage(browser,url,viewport,legacy,only) {
  const context=await browser.newContext({viewport,reducedMotion:'reduce',isMobile:viewport.width<500,hasTouch:viewport.width<500});
  const errors=[];
  async function tab(init) {
    const p=await context.newPage();p.on('pageerror',err=>errors.push(err.message));
    if(init)await p.addInitScript(init,KEY);
    await ready(p,routing(url,legacy));await notebook(p);return p;
  }
  const passed=[];
  try {
    const a=await tab(),b=await tab();
    await save(a,'First');assert.deepEqual(await names(a),['First']);
    if(!only||only==='append'){
      await save(b,'Second');assert.deepEqual(await names(b),['Second','First']);
      assert.equal((await entries(b))[0].configuration.datasetVersion,legacy?LEGACY:EXTENDED);
      passed.push('append-merge');
    }
    if(only)return passed;
    await click(a,'research-tab-notebook');await recovery(a);await click(a,'research-retry-storage');
    a.once('dialog',dialog=>dialog.accept());await click(a,'research-clear');assert.deepEqual(await names(a),[]);
    await save(b,'Potential resurrection');assert.deepEqual(await names(b),[]);
    assert.match(await warning(b),/changed in another tab/);
    assert.equal(await b.locator('#research-name').inputValue(),'Potential resurrection');
    passed.push('clear-tombstone');
    await b.close();
    await save(a,'Protected');
    const untouched=await raw(a);
    const badRead=await tab(key=>{
      const get=Storage.prototype.getItem;let first=true;
      Storage.prototype.getItem=function(k){if(k===key&&first){first=false;throw new Error('injected initial read');}return get.call(this,k);};
    });
    await save(badRead,'Held draft');assert.equal(await raw(badRead),untouched);
    assert.match(await warning(badRead),/not been reviewed/);
    await recovery(badRead);await click(badRead,'research-retry-storage');
    const rescued=await download(badRead,'research-recover-storage');
    assert.equal(rescued.reviewedRaw,untouched);assert.equal(rescued.draft.title,'Held draft');
    await save(badRead,'Held draft');assert.deepEqual(await names(badRead),['Held draft','Protected']);
    passed.push('first-read-recovery');
    await a.close();await badRead.close();
    const panel=await tab();
    await panel.evaluate(key=>{
      const set=Storage.prototype.setItem;
      Storage.prototype.setItem=function(k,v){if(k===key)throw new DOMException('injected quota','QuotaExceededError');return set.call(this,k,v);};
      let pending;
      Object.defineProperty(navigator,'clipboard',{value:{writeText:()=>new Promise((good,bad)=>{pending={good,bad};})}});
      window.finishClipboard=ok=>ok?pending.good():pending.bad(new Error('denied'));
    },KEY);
    for(const ok of [true,false]){
      await click(panel,'research-share');await save(panel,'Quota draft');
      const text=await warning(panel);assert.match(text,/kept only in this open tab/);
      await panel.evaluate(async yes=>{window.finishClipboard(yes);await Promise.resolve();},ok);
      assert.equal(await warning(panel),text);
      if(!ok){
        const field=panel.locator('#research-share-address');assert(await field.isVisible());
        assert.match(await panel.locator('#research-status').textContent(),/Copy the link in/);
        await click(panel,'research-tab-reliability');
        assert(await field.isHidden());
        assert.doesNotMatch(await panel.locator('#research-status').textContent(),/Copy the/);
        assert.equal(await warning(panel),text);
      }
    }
    await panel.close();passed.push('durable-quota-and-manual-feedback');
    const original=JSON.parse(await raw(await tab()));
    for(const [label,blocked] of [['malformed','{'],['future',JSON.stringify({...original,schemaVersion:50})],
      ['partial',JSON.stringify({...original,entries:[...original.entries,{id:'invalid'}]})],
      ['capacity',JSON.stringify({...original,entries:Array.from({length:41},(_,i)=>({...original.entries[0],id:`entry-${i}`}))})]]){
      const p=await context.newPage();
      await ready(p,routing(url,legacy));await p.evaluate(([key,bytes])=>localStorage.setItem(key,bytes),[KEY,blocked]);
      await notebook(p);await save(p,'Preserve source bytes');assert.equal(await raw(p),blocked);
      await recovery(p);
      const exported=await download(p,'research-recover-storage');assert.equal(exported.reviewedRaw,blocked);
      assert.equal(exported.draft.title,'Preserve source bytes');
      await p.close();passed.push(label+'-source-protected');
    }
    const confirming=await context.newPage();await ready(confirming,routing(url,legacy));
    await confirming.evaluate(([key,bytes])=>{
      localStorage.setItem(key,bytes);
      window.confirm=()=>{localStorage.setItem(key,JSON.stringify({schemaVersion:52,entries:[]}));return true;};
    },[KEY,JSON.stringify(original)]);
    await notebook(confirming);await click(confirming,'research-clear');
    assert.equal(JSON.parse(await raw(confirming)).schemaVersion,52);
    assert.match(await warning(confirming),/changed in another tab/);
    passed.push('confirmation-byte-revalidation');
    assert.deepEqual(errors,[]);
    return passed;
  } finally {await context.close();}
}

async function versions(browser,url,viewport,out) {
  const context=await browser.newContext({viewport,reducedMotion:'reduce',isMobile:viewport.width<500,hasTouch:viewport.width<500});
  const p=await context.newPage();
  const errors=[];p.on('pageerror',error=>errors.push(error.message));
  const external=[];
  await p.route('**/*',route=>{
    const r=route.request().url();
    if(new URL(r).origin===new URL(url).origin)return route.continue();
    external.push(r);return route.abort();
  });
  const cdp=await context.newCDPSession(p);await cdp.send('Performance.enable');
  async function sample(path) {
    const started=Date.now();await ready(p,path);
    const assets=await p.evaluate(()=>performance.getEntriesByType('resource').filter(entry=>/\/data(?:-2026)?\//.test(entry.name)).map(entry=>({url:new URL(entry.name).pathname,decoded:entry.decodedBodySize})));
    const heap=(await cdp.send('Performance.getMetrics')).metrics.find(m=>m.name==='JSHeapUsedSize').value;
    return {readyWallMs:Date.now()-started,assets,heapBytes:heap};
  }
  const view=p.locator('#dataset-select');
  try {
    const extended=await sample(routing(url,false));
    assert.equal(await view.inputValue(),EXTENDED);assert.equal(extended.assets.length,6);assert(extended.assets.every(a=>a.url.includes('/data-2026/')));
    assert.equal(await p.locator('#date').getAttribute('max'),'2026-11-30');
    await p.locator('#date').fill('2026-10-01');assert(await p.locator('#active-comparison').isVisible());
    await p.locator('#date').fill('2026-09-30');assert(await p.locator('#active-comparison').isHidden());
    for(const date of ['2021-01-01','2025-12-31','2026-01-01','2026-11-30']){
      await p.locator('#date').fill(date);
      assert.equal(await p.locator('#active-date').getAttribute('datetime'),date);
    }
    const interaction=Date.now();await notebook(p);const firstInteractionMs=Date.now()-interaction;
    await save(p,'New record');
    await p.locator('.research-export summary').click();
    const s=viewport.width+'x'+viewport.height;
    const newData=await download(p,'research-json',out?out+'/'+s+'-extended.json':null);
    assert.equal(newData.configuration.date,'2026-11-30');
    assert.equal(newData.provenance.end,'2026-11-30');
    assert.equal(newData.provenance.datasetVersion,EXTENDED);
    await p.addInitScript(()=>{
      const NativeWorker=window.Worker;
      window.Worker=class extends NativeWorker {
        postMessage(){window.workerInFlight=true;}
        terminate(){sessionStorage.setItem('test-worker-terminated','true');super.terminate();}
      };
    });
    await ready(p,url);await notebook(p);
    // Initialisation scripts run only on a fresh document. A held worker makes cancellation deterministic.
    await click(p,'research-tab-budget');await click(p,'research-run-budget');
    assert(await p.evaluate(()=>window.workerInFlight));
    await click(p,'research-back');
    assert.equal(await p.evaluate(()=>sessionStorage.getItem('test-worker-terminated')),'true');
    await p.locator('#settings summary').click();
    const switchStarted=Date.now();
    await Promise.all([p.waitForNavigation(),view.selectOption(LEGACY)]);
    await p.locator('#app[data-ready=true]').waitFor();
    const switchMs=Date.now()-switchStarted;
    assert.equal(await view.inputValue(),LEGACY);assert.equal(await p.locator('#date').getAttribute('max'),'2025-12-31');
    const legacy=await sample(p.url());assert.equal(legacy.assets.length,6);assert(legacy.assets.every(a=>a.url.includes('/data/')));
    await notebook(p);await save(p,'Legacy record');
    const ids=await entries(p);assert.equal(ids.length,2);
    const older=ids.find(i=>i.configuration.datasetVersion===LEGACY),newer=ids.find(i=>i.configuration.datasetVersion===EXTENDED);
    await p.locator('#research-first').selectOption(older.id);await p.locator('#research-second').selectOption(newer.id);
    await click(p,'research-compare');assert.match(await p.locator('#research-status').textContent(),/active environmental record/);
    await p.locator('.research-export summary').click();
    const oldData=await download(p,'research-json',out?out+'/'+s+'-legacy.json':null);
    assert.equal(oldData.provenance.end,'2025-12-31');assert.equal(oldData.provenance.datasetVersion,LEGACY);
    await p.evaluate(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:()=>Promise.reject(new Error('fixture fallback'))}}));
    await click(p,'research-share');
    const link=p.locator('#research-share-address');await link.waitFor();
    const savedLink=await link.inputValue();
    assert(!new URL(savedLink).searchParams.has('dataset'));
    await ready(p,savedLink);assert.equal(await view.inputValue(),LEGACY);
    await p.locator('#research-title').waitFor();
    await ready(p,url);await notebook(p);
    await p.evaluate(()=>{
      const read=File.prototype.text;
      File.prototype.text=function(){
        if(this.name!=='hold-legacy.json')return read.call(this);
        return new Promise(resolve=>{window.releaseLegacyImport=async()=>resolve(await read.call(this));});
      };
    });
    const file=p.locator('#research-file');
    await file.setInputFiles({name:'hold-legacy.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(oldData))});
    await p.waitForFunction(()=>typeof window.releaseLegacyImport==='function');
    await p.locator('#research-config summary').click();await click(p,'research-reset');
    await p.evaluate(()=>window.releaseLegacyImport());
    assert.equal(await view.inputValue(),EXTENDED);
    await Promise.all([p.waitForNavigation(),file.setInputFiles({name:'legacy.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(oldData))})]);
    await p.locator('#research-title').waitFor();
    assert.equal(await view.inputValue(),LEGACY);
    assert.match(await p.locator('#research-status').textContent(),/imported as an unsaved draft/);
    // An unrecognized dataset is refused before a data request.
    await p.goto(url+'?dataset=unlisted');
    assert.match(await p.locator('.failure').textContent(),/unknown environmental dataset/);
    assert.deepEqual(errors.filter(error=>!error.includes('Unsupported or unknown environmental dataset')),[]);
    assert.deepEqual(external,[]);
    if(out) {
      await ready(p,url);
      await p.locator('#date').fill('2026-11-30');
      await p.screenshot({path:out+'/'+s+'-november.png',animations:'disabled'});
    }
    return {viewport,extended,legacy,switchMs,firstInteractionMs,errors:[],externalRequests:external.length,downloads:2};
  } finally {await context.close();}
}

async function runNotebookCases(browser,url,out,only) {
  if(out)await fs.mkdir(out,{recursive:true});
  const rows=[];
  for(const [width,height] of (only?[[1440,900]]:[[1440,900],[1280,800],[390,844]])){
    const viewport={width,height};
    const extended=await caseStorage(browser,url,viewport,false,only);
    if(only){rows.push({width,height,extended});continue;}
    const legacy=await caseStorage(browser,url,viewport,true);
    rows.push({width,height,extended,legacy,routing:await versions(browser,url,viewport,out)});
  }
  return rows;
}
module.exports={runNotebookCases};

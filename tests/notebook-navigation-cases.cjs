/* Native Notebook navigation controls. The storage and clipboard faults stay in disposable contexts. */
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const KEY='jonkershoek-research-notebook-v1';
const LEGACY='jonkershoek-2021-2025-a43d211f';
const EXTENDED='jonkershoek-2021-2026-eab55525';
const click=(p,id)=>p.locator('#'+id).click();
const raw=p=>p.evaluate(k=>localStorage.getItem(k),KEY);
const direct=(base,legacy)=>base+(legacy?'?dataset='+LEGACY:'');
const turn=p=>p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>resolve())));

async function ready(page,url){await page.goto(url);await page.locator('#app[data-ready=true]').waitFor();}
async function notebook(p){
  if(await p.locator('#research-title').isHidden()){
    await p.locator('.tabs [data-mode=sensors]').click();await click(p,'explore-experiments');
  }
  await click(p,'research-tab-notebook');
}
async function save(p,title){await p.locator('#research-name').fill(title);await click(p,'research-save');}
async function recovery(p){
  await notebook(p);
  const panel=p.locator('#research-storage-recovery');
  if(await panel.getAttribute('open')===null)await panel.locator('summary').click();
  const [file]=await Promise.all([p.waitForEvent('download'),click(p,'research-recover-storage')]);
  assert.equal(file.suggestedFilename(),'jonkershoek-notebook-recovery.json');
  return JSON.parse(await fs.readFile(await file.path(),'utf8'));
}
async function activeConfiguration(p){
  const panel=p.locator('.research-export');
  if(await panel.getAttribute('open')===null)await panel.locator('summary').click();
  const [file]=await Promise.all([p.waitForEvent('download'),click(p,'research-config-export')]);
  return JSON.parse(await fs.readFile(await file.path(),'utf8'));
}
async function inspect(p){
  return p.evaluate(()=>({documentId:window.phase356TestDocument,href:location.href,dataset:document.querySelector('#dataset-select').value,
    title:document.querySelector('#research-name')?.value,warning:document.querySelector('#research-storage-status')?.textContent}));
}
async function shared(p,base,legacy,date,control){
  await ready(p,direct(base,legacy));await p.locator('#date').fill(date);await notebook(p);
  if(control)await save(p,'Persisted legacy control');
  await click(p,'research-tab-reliability');await click(p,'research-share');
  const fallback=p.locator('#research-share-address');await fallback.waitFor();
  return new URL(await fallback.inputValue()).hash;
}
async function waitExperiment(p,dataset,date){
  await p.waitForFunction(([expectedDataset,expectedDate])=>document.querySelector('#app[data-ready=true][data-research]')&&
    document.querySelector('#dataset-select')?.value===expectedDataset&&document.querySelector('#r-date')?.value===expectedDate,
    [dataset,date]);
}
async function failNextSave(p,title){
  await p.evaluate(k=>{
    const save=Storage.prototype.setItem;let first=true;
    Storage.prototype.setItem=function(name,value){if(name===k&&first){first=false;throw new DOMException('Controlled quota failure','QuotaExceededError');}return save.call(this,name,value);};
  },KEY);
  await notebook(p);await save(p,title);
  assert.match((await inspect(p)).warning,/only in this open tab/);
}
function changePayload(hash,edit){
  const value=JSON.parse(Buffer.from(hash.slice('#experiment='.length).split('&')[0],'base64url').toString());
  edit(value);return '#experiment='+Buffer.from(JSON.stringify(value)).toString('base64url');
}
function hash(p,value){return p.evaluate(fragment=>{location.hash=fragment;},value);}
function historyStep(p,direction){
  return p.evaluate(action=>new Promise(resolve=>{
    window.addEventListener('popstate',()=>queueMicrotask(resolve),{once:true});history[action]();
  }),direction);
}

async function matrix(browser,base,width,height,only){
  const context=await browser.newContext({viewport:{width,height},reducedMotion:'reduce',isMobile:width<500,hasTouch:width<500});
  await context.addInitScript(()=>{
    window.phase356TestDocument=crypto.randomUUID();
    Object.defineProperty(navigator,'clipboard',{value:{writeText:()=>Promise.reject(new Error('Controlled clipboard denial'))}});
  });
  const p=await context.newPage();
  const requests=[],dialogLog=[],errors=[],checks=[];
  let response=false,signal;
  p.on('request',req=>{if(req.isNavigationRequest()&&req.frame()===p.mainFrame())requests.push(req.url());});
  p.on('pageerror',err=>errors.push(err.message));
  p.on('dialog',async dialog=>{
    dialogLog.push({type:dialog.type(),message:dialog.message()});
    await (response?dialog.accept():dialog.dismiss());
    signal?.();
  });
  function dialogAction(accept){
    response=accept;
    return new Promise(resolve=>{signal=resolve;});
  }
  try {
    const legacy=await shared(p,base,true,'2024-01-26',!only);
    const extended=await shared(p,base,false,'2026-11-30',false);
    await ready(p,base+extended);await waitExperiment(p,EXTENDED,'2026-11-30');await notebook(p);
    const beforeBytes=await raw(p);
    if(!only)assert.deepEqual(JSON.parse(beforeBytes).entries.map(row=>row.title),['Persisted legacy control']);
    await failNextSave(p,'Unsaved November 2026');
    const before=await inspect(p),beforeDraft=await recovery(p),beforeConfig=await activeConfiguration(p);
    assert.deepEqual(beforeDraft.draft.configuration,beforeConfig);
    const n=requests.length,d=dialogLog.length;
    const prompted=dialogAction(false).then(()=> 'dialog');
    await hash(p,legacy);
    const moved=p.waitForFunction(doc=>window.phase356TestDocument!==doc&&document.querySelector('#app[data-ready=true]'),before.documentId).then(()=> 'document');
    // Both branches are observable. The second catches an unguarded incoming or mutated reload.
    const observed=await Promise.race([prompted,moved]);
    assert.equal(observed,'dialog','pending draft must show a confirmation before a cross-dataset document request');
    await turn(p);
    assert.equal((await inspect(p)).href,before.href,'rejected URL must restore the previously accepted fragment');
    assert.deepEqual(await inspect(p),before);
    assert.equal(requests.length,n);assert.equal(dialogLog.length-d,1);
    assert.match(dialogLog.at(-1).message,/Notebook recovery/);assert.match(dialogLog.at(-1).message,/discard|lost/i);
    assert.deepEqual(await recovery(p),beforeDraft);assert.deepEqual(await activeConfiguration(p),beforeConfig);
    assert.equal(await raw(p),beforeBytes);
    checks.push({name:'cancel cross-dataset link',dialogs:1,documentRequests:0,restored:before.href,
      pendingConfigurationEqual:true,persistedBytesEqual:true,draft:beforeDraft.draft});
    if(only)return {width,height,checks};

    for(const [name,value] of [
      ['malformed fragment','#experiment=!invalid'],
      ['unknown dataset',changePayload(legacy,r=>r[2]='unregistered-dataset')],
      ['invalid legacy date',changePayload(legacy,r=>r[3]='2026-01-01')],
      ['invalid extended forcing',changePayload(extended,r=>r[5].rainMm=999999)],
    ]){
      const startDialogs=dialogLog.length,startRequests=requests.length;
      await hash(p,value);
      await p.waitForFunction(href=>location.href===href&&/invalid|unsupported|forcing/i.test(document.querySelector('#app-status').textContent),before.href);
      assert.deepEqual(await inspect(p),before);assert.equal(requests.length,startRequests);assert.equal(dialogLog.length,startDialogs);
      checks.push({name,dialogs:0,documentRequests:0});
    }
    await historyStep(p,'back');await turn(p);assert.deepEqual(await inspect(p),before);
    await historyStep(p,'forward');await turn(p);assert.deepEqual(await inspect(p),before);
    assert.equal(dialogLog.length,d+1);assert.equal(requests.length,n);
    checks.push({name:'Back and Forward after rejection',dialogs:0,documentRequests:0});

    const directN=requests.length,directD=dialogLog.length;
    const dismissDirect=dialogAction(false);
    await p.goto(base+legacy,{waitUntil:'commit'});
    await dismissDirect;await turn(p);
    assert.deepEqual(await inspect(p),before);assert.deepEqual(await recovery(p),beforeDraft);
    assert.equal(requests.length,directN);assert.equal(dialogLog.length-directD,1);
    checks.push({name:'cancel direct same-document shared URL',dialogs:1,documentRequests:0,restored:before.href});

    // A held alternate manifest forces an obsolete link to finish after a newer history target.
    let release,seen;
    const caught=new Promise(resolve=>{seen=resolve;});
    const gate=new Promise(resolve=>{release=resolve;});
    await p.route('**/data/provenance.json',async route=>{seen();await gate;await route.continue();});
    await hash(p,legacy);await caught;
    await hash(p,'#timeline');await p.waitForFunction(()=>location.hash==='#timeline');await turn(p);
    const received=p.waitForResponse(r=>r.url().endsWith('/data/model/coefficients.json'));
    release();await received;await turn(p);
    assert.equal(new URL((await inspect(p)).href).hash,'#timeline');assert.equal(requests.length,n);assert.equal(dialogLog.length,d+2);
    assert.deepEqual(await recovery(p),beforeDraft);await p.unroute('**/data/provenance.json');
    checks.push({name:'superseded cross-dataset validation',dialogs:0,documentRequests:0});

    await save(p,'Unsaved November 2026');
    const written=await raw(p);const writtenEntries=JSON.parse(written).entries;
    assert.deepEqual(writtenEntries.map(row=>row.title),['Unsaved November 2026','Persisted legacy control']);
    assert.deepEqual(writtenEntries[0].configuration,beforeConfig);
    await p.reload();await p.locator('#app[data-ready=true]').waitFor();
    assert.equal((await inspect(p)).dataset,EXTENDED);assert.equal(await raw(p),written);
    assert.equal(new URL(p.url()).hash,'#timeline');
    await notebook(p);assert.deepEqual(await p.locator('#research-notebook-list strong').allTextContents(),writtenEntries.map(row=>row.title));
    checks.push({name:'subsequent save, reload and persisted byte equality'});

    const cleanN=requests.length,cleanD=dialogLog.length;
    await hash(p,legacy);await waitExperiment(p,LEGACY,'2024-01-26');
    assert.equal(requests.length-cleanN,1);assert.equal(dialogLog.length,cleanD);
    checks.push({name:'clean cross-dataset link',dialogs:0,documentRequests:1});

    const alternateLegacy=await shared(p,base,true,'2025-12-30',false);
    await ready(p,direct(base,true)+legacy);await waitExperiment(p,LEGACY,'2024-01-26');
    await failNextSave(p,'Unsaved legacy control');
    const sameBefore=await inspect(p),sameRecovery=await recovery(p),sN=requests.length,sD=dialogLog.length;
    const dismissSame=dialogAction(false);
    await hash(p,alternateLegacy);await dismissSame;await turn(p);
    assert.deepEqual(await inspect(p),sameBefore);assert.deepEqual(await recovery(p),sameRecovery);
    assert.equal(requests.length,sN);assert.equal(dialogLog.length-sD,1);assert.equal(await raw(p),written);
    checks.push({name:'cancel same-dataset legacy link',dialogs:1,documentRequests:0,restored:sameBefore.href});
    const acceptSame=dialogAction(true);
    await hash(p,alternateLegacy);await acceptSame;await waitExperiment(p,LEGACY,'2025-12-30');
    assert.equal((await inspect(p)).warning,'');assert.equal((await inspect(p)).title,'Shared experiment');
    assert.equal(requests.length,sN);assert.equal(dialogLog.length-sD,2);assert.equal(await raw(p),written);
    checks.push({name:'confirm same-dataset legacy link',dialogs:1,documentRequests:0});
    await hash(p,legacy);await waitExperiment(p,LEGACY,'2024-01-26');
    assert.equal(requests.length,sN);assert.equal(dialogLog.length-sD,2);
    checks.push({name:'clean same-dataset link',dialogs:0,documentRequests:0});

    await failNextSave(p,'Legacy draft before switch');
    const acceptedN=requests.length,acceptedD=dialogLog.length,returnUrl=p.url();
    const returnDocument=(await inspect(p)).documentId;
    const acceptCross=dialogAction(true);
    // Direct navigation to a genuine shared URL with this page's query preserved is same-document.
    await p.goto(new URL(p.url()).origin+new URL(p.url()).pathname+new URL(p.url()).search+extended,{waitUntil:'commit'});
    await acceptCross;await waitExperiment(p,EXTENDED,'2026-11-30');
    assert.equal(requests.length-acceptedN,1);assert.equal(dialogLog.length-acceptedD,1);
    assert.equal(await raw(p),written);
    checks.push({name:'confirm cross-dataset shared URL',dialogs:1,documentRequests:1});
    const destinationDocument=(await inspect(p)).documentId;
    await p.goBack();await p.waitForFunction(id=>document.querySelector('#app[data-ready=true]')&&
      document.querySelector('#dataset-select')?.value===id,LEGACY);
    assert.equal(p.url(),returnUrl);
    // Fresh deep-link documents open asynchronously. A BFCache restore uses its existing workspace.
    if((await inspect(p)).documentId!==returnDocument)await waitExperiment(p,LEGACY,'2024-01-26');
    assert.equal((await recovery(p)).draft.configuration.datasetVersion,LEGACY);
    await p.goForward();await p.locator('#app[data-ready=true]').waitFor();
    if((await inspect(p)).documentId===destinationDocument)await notebook(p);
    await waitExperiment(p,EXTENDED,'2026-11-30');
    assert.equal(dialogLog.length-acceptedD,1);assert.equal(await raw(p),written);
    checks.push({name:'Back and Forward after confirmed switch',dialogs:0});
    assert.deepEqual(errors,[]);
    return {width,height,checks};
  }finally{await context.close();}
}

async function runNavigationCases(browser,base,{viewports=[[1440,900],[1280,800],[390,844]],only}={}){
  const cases=[];
  for(const [width,height] of viewports)cases.push(await matrix(browser,base,width,height,only));
  return cases;
}
module.exports={runNavigationCases};

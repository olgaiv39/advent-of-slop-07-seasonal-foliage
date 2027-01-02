/* Native controls with an explicitly sequenced Clipboard API double. */
const assert=require('node:assert/strict');

async function install(page) {
  await page.evaluate(()=>{
    const calls=[];
    let holdFailures=false, pendingFailure;
    const set=window.setTimeout,clear=window.clearTimeout;
    window.setTimeout=function(fn,delay,...args){
      if(delay!==160||!holdFailures)return set.call(this,fn,delay,...args);
      pendingFailure=()=>fn(...args);
      return -35;
    };
    window.clearTimeout=function(id){if(id===-35)pendingFailure=undefined;else clear.call(this,id);};
    const normal={writeText(url){return new Promise((resolve,reject)=>calls.push({url,resolve,reject}));}};
    const synchronous={writeText(){throw new Error('Controlled synchronous clipboard exception');}};
    window.clipboardFixture={
      calls,
      use(mode){Object.defineProperty(navigator,'clipboard',{configurable:true,value:mode==='missing'?undefined:mode==='throw'?synchronous:normal});},
      hold(){holdFailures=true;},
      flush(){const action=pendingFailure;holdFailures=false;action?.();},
      finish(index,ok){
        const call=calls[index];
        if(!call)throw Error('The requested clipboard operation never started');
        if(ok)call.resolve();
        else call.reject(new Error('Controlled denied clipboard request'));
        // A message task runs after the complete promise/microtask queue has drained.
        return new Promise(resolve=>{
          const channel=new MessageChannel();
          channel.port1.onmessage=()=>{channel.port1.close();channel.port2.close();resolve();};
          channel.port2.postMessage(null);
        });
      }
    };
    window.clipboardFixture.use('normal');
  });
}
async function inspect(page){
  return page.evaluate(()=>{
    const input=document.querySelector('#research-share-address');
    return {hidden:input.hidden,value:input.value,focus:document.activeElement?.id||document.activeElement?.tagName,
      selection:[input.selectionStart,input.selectionEnd],status:document.querySelector('#research-status').textContent};
  });
}
const click=(page,id)=>page.locator('#'+id).click();
const use=(page,mode)=>page.evaluate(value=>window.clipboardFixture.use(value),mode);
const finish=(page,i,ok)=>page.evaluate(([index,result])=>window.clipboardFixture.finish(index,result),[i,ok]);
const showFailure=(page)=>page.locator('#research-share-address').waitFor({state:'visible'});
async function request(page){
  const i=await page.evaluate(()=>window.clipboardFixture.calls.length);
  await click(page,'research-share');
  await page.waitForFunction(count=>window.clipboardFixture.calls.length===count+1,i);
  return {i,url:await page.evaluate(index=>window.clipboardFixture.calls[index].url,i)};
}
async function dropout(page,value){
  if(await page.locator('#research-failure').getAttribute('open')===null)await page.locator('#research-failure summary').click();
  await page.locator('#r-dropout').fill(String(value));
}
function manual(state,url){
  assert.equal(state.hidden,false);
  assert.equal(state.value,url);
  assert.equal(state.focus,'research-share-address');
  assert.deepEqual(state.selection,[0,url.length]);
  assert.match(state.status,/selected link/);
}
async function reset(page){
  await use(page,'normal');
  if(await page.locator('#research-title').isHidden()){
    await click(page,'explore-experiments');
    await page.locator('#research-title').waitFor();
  }
  if(await page.locator('#research-config').getAttribute('open')===null)await page.locator('#research-config summary').click();
  await click(page,'research-reset');
  await click(page,'research-tab-reliability');
}
async function runClipboardCases(page,{observe=false,only}={}){
  await page.locator('.tabs [data-mode="sensors"]').click();
  await click(page,'explore-experiments');
  await page.locator('#research-title').waitFor();
  await install(page);
  const receipts=[];
  async function check(name,run){
    if(only&&only!==name)return;
    await reset(page);
    const result=await run();
    receipts.push({name,passed:true,...result});
  }
  for(const [name,newOK] of [['old-failure-new-success',true],['old-success-new-failure',false],['two-failures',false]]){
    await check(name,async()=>{
      const a=await request(page);
      await dropout(page,27);
      const b=await request(page);
      assert.notEqual(a.url,b.url,'The two intended URLs must differ');
      await finish(page,b.i,newOK);
      const current=await inspect(page);
      if(newOK){assert(current.hidden);assert.match(current.status,/link copied/);}
      else manual(current,b.url);
      await finish(page,a.i,name==='old-success-new-failure');
      const final=await inspect(page);
      if(!observe)assert.deepEqual(final,current,'The stale completion must leave the entire feedback snapshot untouched');
      return {requests:[a,b],beforeStale:current,afterStale:final,changed:JSON.stringify(current)!==JSON.stringify(final)};
    });
    if(observe&&receipts.length===2)return receipts;
  }
  if(observe)return receipts;
  await check('three-requests-focus',async()=>{
    const a=await request(page),b=await request(page),c=await request(page);
    await finish(page,c.i,false);
    manual(await inspect(page),c.url);
    await page.locator('#research-share-address').evaluate(input=>input.setSelectionRange(2,7));
    const selected=await inspect(page);
    await finish(page,a.i,true);
    await finish(page,b.i,false);
    assert.deepEqual(await inspect(page),selected);
    await page.locator('#research-reset').focus();
    const moved=await inspect(page);
    assert.equal(moved.focus,'research-reset');
    return {requests:[a,b,c],selected,moved};
  });
  await check('focus-left-before-current-success',async()=>{
    const a=await request(page);
    await page.locator('#research-reset').focus();
    await finish(page,a.i,true);
    const state=await inspect(page);
    assert(state.hidden);
    assert.equal(state.focus,'research-reset');
    assert.match(state.status,/link copied/);
    return {state};
  });
  await check('focus-left-before-current-failure',async()=>{
    const a=await request(page);
    await page.locator('#research-reset').focus();
    await finish(page,a.i,false);
    const state=await inspect(page);
    assert.equal(state.hidden,false);
    assert.equal(state.value,a.url);
    assert.equal(state.focus,'research-reset');
    assert.match(state.status,/Experiment link field/);
    return {state};
  });
  await check('current-failure',async()=>{
    const a=await request(page);
    await finish(page,a.i,false);
    const state=await inspect(page);
    manual(state,a.url);
    return {state};
  });
  for(const mode of ['missing','throw'])await check('clipboard-'+mode,async()=>{
    await use(page,mode);
    await click(page,'research-share');
    await showFailure(page);
    const state=await inspect(page);
    assert.match(state.value,/#experiment=/);
    manual(state,state.value);
    return {state};
  });
  await check('valid-pending-debounced-edit',async()=>{
    const a=await request(page);
    await page.evaluate(()=>window.clipboardFixture.hold());
    await dropout(page,31);
    const changed=await inspect(page);
    assert.equal(changed.focus,'r-dropout');
    await finish(page,a.i,false);
    assert.deepEqual(await inspect(page),changed);
    await page.evaluate(()=>window.clipboardFixture.flush());
    assert.match((await inspect(page)).status,/Failure settings applied/);
    return {changed};
  });
  await check('committed-draft-field',async()=>{
    const a=await request(page);
    const current=await page.locator('#r-seed').inputValue();
    await page.locator('#r-seed').fill(current==='42'?'43':'42');
    const changed=await inspect(page);
    await finish(page,a.i,false);
    assert.deepEqual(await inspect(page),changed);
    await page.locator('#research-config-form button[type=submit]').click();
    assert.match((await inspect(page)).status,/Configuration applied/);
    return {changed};
  });
  const actions={
    reset:'research-reset', restore:'research-restore', duplicate:'research-duplicate',
    restoreSensors:'research-restore-sensors', switchTab:'research-tab-notebook', close:'research-back',
  };
  for(const [name,id] of Object.entries(actions))await check(name,async()=>{
    const a=await request(page);
    await click(page,id);
    const changed=await inspect(page);
    await finish(page,a.i,false);
    assert.deepEqual(await inspect(page),changed);
    return {changed};
  });
  await check('close-and-reopen',async()=>{
    const a=await request(page);
    await click(page,'research-back');
    await click(page,'explore-experiments');
    const b=await request(page);
    await finish(page,b.i,false);
    const changed=await inspect(page);
    manual(changed,b.url);
    await finish(page,a.i,true);
    assert.deepEqual(await inspect(page),changed);
    return {requests:[a,b],changed};
  });
  await check('new-import-selection',async()=>{
    const [download]=await Promise.all([page.waitForEvent('download'),click(page,'research-config-export')]);
    const fs=require('node:fs/promises');
    const config=JSON.parse(await fs.readFile(await download.path(),'utf8'));
    const a=await request(page);
    await page.evaluate(()=>{
      const read=File.prototype.text;
      File.prototype.text=function(){
        if(this.name!=='hold-clipboard.json')return read.call(this);
        return new Promise(resolve=>{window.finishShareImport=async()=>resolve(await read.call(this));});
      };
    });
    await page.locator('#research-file').setInputFiles({name:'hold-clipboard.json',mimeType:'application/json',
      buffer:Buffer.from(JSON.stringify({...config,seed:42}))});
    await page.waitForFunction(()=>typeof window.finishShareImport==='function');
    const waiting=await inspect(page);
    await finish(page,a.i,false);
    assert.deepEqual(await inspect(page),waiting);
    await page.evaluate(()=>window.finishShareImport());
    await page.waitForFunction(()=>document.querySelector('#r-seed').value==='42');
    const imported=await inspect(page);
    assert(imported.hidden);
    assert.match(imported.status,/imported as an unsaved draft/);
    return {waiting,imported};
  });
  return receipts;
}
module.exports={runClipboardCases};

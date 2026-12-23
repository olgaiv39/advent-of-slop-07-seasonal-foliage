const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const {chromium}=require(process.env.FOREST_PLAYWRIGHT||'playwright');

const url=process.argv[2]||'http://127.0.0.1:4173/advent-of-slop-07-seasonal-foliage/';
const before=process.env.FOREST_BEFORE==='1',capture=process.env.FOREST_CAPTURE==='1';
const prefix=before?'before':'after',dir='qa-output';
const desktop={width:1440,height:900},mobile={width:390,height:844};
const mode=(page,id)=>page.locator(`.tabs [data-mode="${id}"]`).click();
const day=(page,date)=>page.locator('#date').fill(date);
async function shot(page,name,opts={}) {
  if(!capture)return;
  await page.evaluate(()=>{window.scrollTo(0,0);document.activeElement?.blur();});
  await page.screenshot({path:`${dir}/${prefix}-${name}.jpg`,type:'jpeg',quality:90,fullPage:!opts.clip,...opts});
}
async function visit(browser,viewport,extra={}){
  const c=await browser.newContext({viewport,reducedMotion:'reduce',...extra});
  const p=await c.newPage(),errors=[];
  p.on('pageerror',err=>errors.push(String(err)));
  p.on('response',resp=>{
    if(resp.status()>=400&&resp.url().startsWith(url)&&!resp.url().endsWith('/favicon.ico'))errors.push(String(resp.status())+' '+resp.url());
  });
  assert.ok((await p.goto(url)).ok());
  await p.waitForSelector('#app[data-ready=true]');
  await p.waitForLoadState('networkidle');
  assert.equal(await p.locator('advent-badge[day="7"][name="Seasonal foliage"]').count(),1);
  const badge=await p.locator('advent-badge nav').boundingBox();
  const tabs=await p.locator('.tabs').boundingBox();
  assert.ok(badge.y+badge.height<=tabs.y,'The badge must sit above the navigation');

  return {c,p,errors};
}
async function desktopFlow(browser){
  const {c,p,errors}=await visit(browser,desktop);
  await day(p,'2024-10-18');
  await shot(p,'01-opening');
  const sceneBox=await p.locator('.scene').boundingBox();
  await shot(p,'02-foreground',{clip:{x:sceneBox.width*.47,y:sceneBox.y+sceneBox.height*.58,width:sceneBox.width*.50,height:sceneBox.height*.38}});
  if(!before){
    const sample=()=>p.locator('#landscape').evaluate(canvas=>{
      const c=canvas.getContext('2d');
      return Array.from(c.getImageData(canvas.width*.53,canvas.height*.62,Math.floor(canvas.width*.39),Math.floor(canvas.height*.34)).data
        .filter((_,i)=>i%1399===0));
    });
    const spring=await sample();
    await day(p,'2024-07-08');await p.waitForTimeout(140);
    assert.notDeepEqual(await sample(),spring);
    await day(p,'2024-10-18');
    await p.locator('#previous-day').click();assert.equal(await p.locator('#date').inputValue(),'2024-10-17');
    await p.locator('#next-day').click();assert.equal(await p.locator('#date').inputValue(),'2024-10-18');
  }
  await day(p,'2024-11-18');
  await p.locator('#lens-toggle').click();
  await p.waitForLoadState('networkidle');
  await p.waitForTimeout(300);
  await day(p,'2024-11-17');
  await day(p,'2024-11-18');
  await p.waitForTimeout(100);
  await shot(p,'03-field-lens');
  for(const [id,name] of [[1,'Erica plukenetii'],[2,'Elegia capensis']]){
    await p.locator(`[data-species="${id}"]`).click();
    assert.equal(await p.locator('#species-latin').textContent(),name);
    await p.waitForLoadState('networkidle');
    await p.waitForTimeout(160);
    if(!before)await shot(p,id===1?'08-field-lens-heath':'09-field-lens-restio');
  }
  await p.locator('#lens-toggle').click();
  assert.equal(await p.locator('#lens').isVisible(),false);
  assert.equal(await p.locator('#observe-view').evaluate(node=>node.classList.contains('lensed')),false);

  await mode(p,'beneath');
  await day(p,'2023-07-31');
  await p.locator('#layer').selectOption('moisture');
  await p.locator('#sync').click();
  await p.locator('#scenario').selectOption('extended-dry');
  await p.locator('#env-map [data-cell="89"]').click();
  await shot(p,'04-environment-comparison');
  if(!before){
    assert.equal(await p.locator('#environment-legend .legend-bar span').count(),5);
    assert.ok(await p.locator('#env-map .contour-labels span').count()>=3);
    const scale=await p.locator('#env-map .map-scale').evaluate(el=>el.offsetWidth/el.parentElement.clientWidth);
    assert.ok(scale>.20&&scale<.23);
    await p.locator('#env-terrain').click();
    assert.equal(await p.locator('#environment-maps .without-terrain').count(),2);
    await p.locator('#env-terrain').click();
    assert.equal(await p.locator('#environment-maps .without-terrain').count(),0);
  }
  await p.locator('#jan-late').click();
  assert.ok(await p.locator('#trend').isVisible());
  if(!before){
    await p.locator('#trend').focus();
    await p.keyboard.press('Home');
    await p.keyboard.press('ArrowRight');
    assert.match(await p.locator('#trend-readout').textContent(),/moisture/);
    await p.locator('#enlarge-chart').click();
    assert.ok(await p.locator('#chart-dialog').isVisible());
    await p.locator('#wide-trend').focus();
    await p.keyboard.press('Home');
    await p.keyboard.press('ArrowRight');
    assert.match(await p.locator('#wide-trend-readout').textContent(),/2023/);
    if(capture)await p.locator('#chart-dialog').screenshot({path:`${dir}/after-10-expanded-chart.jpg`,type:'jpeg',quality:90});
    await p.keyboard.press('Escape');
    assert.equal(await p.locator('#chart-dialog').isVisible(),false);
    await p.locator('#environment-definitions summary').click();
    assert.match(await p.locator('#environment-definitions p').innerText(),/kilopascals/);
    await p.locator('#environment-definitions summary').click();
  }
  if(capture){
    await p.locator('#trend-detail').screenshot({path:`${dir}/${prefix}-05-scientific-chart.jpg`,type:'jpeg',quality:90});
  }
  await day(p,'2023-07-31');
  await p.locator('#scenario').selectOption('extended-dry');
  await mode(p,'sensors');
  await p.locator('#budget').selectOption('5');
  for(const n of [14,39,67,103,129])await p.locator(`#sensor-map [data-cell="${n}"]`).click();
  await p.locator('#compare-strategy').selectOption('random');
  await shot(p,'06-sensor-placement');

  if(!before){
    for(const choice of ['random','distributed','uncertainty']){
      await p.locator('#compare-strategy').selectOption(choice);
      assert.equal(await p.locator('#sensor-compare .sensor').count(),5);
      assert.match(await p.locator('#comparison-metrics').textContent(),/RMSE.*MAE.*Coverage within 3 km.*Mean GP spread/s);
      assert.match(await p.locator('#comparison-metrics').textContent(),/same \d+ withheld cells/);
    }
    await p.locator('#sensor-map [data-cell="14"]').click();
    assert.equal(await p.locator('#sensor-compare .sensor').count(),4,'Paired layouts must use equal readings even with spare budget');
    assert.match(await p.locator('#comparison-metrics').textContent(),/4 sensors each · budget 5/);
    await p.locator('#reveal-uncertainty').click();
    assert.match(await p.locator('#sensor-legend').textContent(),/spread/);
    await p.locator('#budget-benchmark summary').click();
    await p.getByText('Aggregate precomputed trials',{exact:false}).waitFor();
    assert.match(await p.locator('#benchmark-at-budget').textContent(),/At 5 sensors/);
    await shot(p,'11-sensor-uncertainty-and-benchmark');
    await p.locator('#method').selectOption('idw');
    assert.ok(await p.locator('#reveal-uncertainty').isDisabled());
    assert.match(await p.locator('#benchmark-note').textContent(),/Inverse distance weighting/);
    await p.locator('#sensor-terrain').click();
    await p.reload();await p.waitForSelector('#app[data-ready=true]');
    await mode(p,'sensors');
    assert.ok(await p.locator('#sensor-map .without-terrain').count());
    assert.equal(await p.locator('#sensor-map .sensor').count(),4);
  }
  assert.deepEqual(errors,[]);
  await c.close();
}
async function phone(browser) {
  const {c,p,errors}=await visit(browser,mobile,{isMobile:true,hasTouch:true});
  await day(p,'2024-10-18');
  await shot(p,'07-mobile');
  if(!before){
    await mode(p,'beneath');
    await p.locator('#jan-late').tap();
    const plot=await p.locator('#trend').boundingBox();
    await p.locator('#trend').tap({position:{x:plot.width*.36,y:plot.height*.42}});
    assert.match(await p.locator('#trend-readout').textContent(),/moisture/);
    await mode(p,'sensors');
    await p.locator('#sensor-map [data-cell="77"]').tap();
    await p.locator('#compare-strategy').selectOption('distributed');
    const [a,b]=await Promise.all([p.locator('#sensor-map .map-frame').boundingBox(),p.locator('#sensor-compare .map-frame').boundingBox()]);
    assert.ok(b.y>a.y+100,'Comparison maps stack at phone width');
    assert.ok(Math.abs(a.width-b.width)<1);
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
    await shot(p,'12-mobile-sensor-comparison');
  }
  assert.deepEqual(errors,[]);
  await c.close();
}
async function preview(browser){
  const {c,p}=await visit(browser,{width:1200,height:765});
  await day(p,'2024-11-10');
  await p.addStyleTag({content:'.scene{height:630px;min-height:630px;max-height:630px}.scene-actions{display:none}'});
  await p.waitForTimeout(180);
  await p.locator('.scene').screenshot({path:`${dir}/preview.png`,animations:'disabled'});
  await c.close();
}
async function cadence(browser){
  const c=await browser.newContext({viewport:desktop});
  try {
    const p=await c.newPage();
    await p.goto(url);
    await p.waitForSelector('#app[data-ready=true]');
    const sample=await p.evaluate(()=>new Promise((resolve,reject)=>{
      const app=document.querySelector('#app'),points=[];
      const timer=setTimeout(()=>{observer.disconnect();reject(new Error('Animation sample timed out'));},11000);
      const observer=new MutationObserver(()=>{
        points.push({count:Number(app.dataset.renderCount),time:performance.now()});
        if(points.length<6)return;
        observer.disconnect();clearTimeout(timer);
        const first=points[0],last=points.at(-1);
        resolve({frames:last.count-first.count,seconds:(last.time-first.time)/1000});
      });
      observer.observe(app,{attributes:true,attributeFilter:['data-render-count']});
    }));
    assert.ok(sample.frames/sample.seconds>20,'The desktop landscape should sustain at least 20 fps in Chromium CI');
    console.log('BOTANY_CADENCE',JSON.stringify({profile:prefix,fps:+(sample.frames/sample.seconds).toFixed(1),...sample}));
  } finally {await c.close();}
}
(async()=>{
  if(capture)await fs.mkdir(dir,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.FOREST_CHROMIUM || undefined});
  try{await desktopFlow(browser);await phone(browser);await cadence(browser);if(capture&&!before)await preview(browser);}
  finally{await browser.close();}
  console.log(`REFINEMENT ${prefix} passed · desktop 1440 × 900 and mobile 390 × 844`);
})().catch(err=>{console.error(err);process.exitCode=1;});

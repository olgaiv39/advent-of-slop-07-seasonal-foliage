const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {chromium} = require(process.env.FOREST_PLAYWRIGHT || 'playwright');

const site=process.argv[2]||'http://127.0.0.1:4173/advent-of-slop-07-seasonal-foliage/';
const capture=process.env.FOREST_CAPTURE==='1';
const output='qa-output';
const targetSizes=[
  {width:1440,height:900},{width:1280,height:800},{width:1024,height:768},{width:768,height:1024},{width:390,height:844},{width:375,height:667},
];
const date=(page,day)=>page.locator('#date').fill(day);
const tab=(page,mode)=>page.locator(`.tabs [data-mode="${mode}"]`).click();
async function capturePage(page,name) {
  if(!capture)return;
  await page.evaluate(()=>{window.scrollTo(0,0);document.activeElement?.blur();});
  await page.screenshot({path:`${output}/${name}.jpg`,type:'jpeg',quality:90,fullPage:true,animations:'disabled'});
}
async function loadPage(context,reduced=false) {
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(String(error)));
  page.on('response',response=>{if(response.status()>=400&&response.url().startsWith(site)&&!response.url().endsWith('/favicon.ico'))errors.push(`${response.status()} ${response.url()}`);});
  assert.ok((await page.goto(site)).ok());
  await page.waitForSelector('#app[data-ready=true]');
  await page.waitForLoadState('networkidle');
  if(!reduced&&await page.getByRole('button',{name:'Pause timeline'}).isVisible())await page.getByRole('button',{name:'Pause timeline'}).click();
  assert.equal(await page.locator('advent-badge[day="7"][name="Seasonal foliage"]').count(),1);
  return {page,errors};
}
async function dimensions(download,name) {
  const path=capture?`${output}/${name}`:await download.path();
  if(capture)await download.saveAs(path);
  const buffer=await fs.readFile(path);
  assert.equal(buffer.toString('hex',0,8),'89504e470d0a1a0a');
  return [buffer.readUInt32BE(16),buffer.readUInt32BE(20)];
}
async function controls(page){
  await page.locator('#settings summary').click();
  await page.locator('#sound').click();
  await page.waitForSelector('#sound[aria-pressed=true]');
  await page.locator('#volume').fill('40');
  await page.locator('#low-effects').check();
  await page.locator('#sound').click();
  await page.waitForSelector('#sound[aria-pressed=false]');
  await page.locator('#low-effects').uncheck();
  await page.locator('#restart').click();
  assert.equal(await page.locator('#date').inputValue(),'2024-10-18');
  await page.locator('#settings summary').click();
  await page.locator('#hide').click();
  assert.ok(await page.locator('#restore').isVisible());
  assert.equal(await page.locator('.masthead').isVisible(),false);
  await page.keyboard.press('Escape');
  assert.ok(await page.locator('.masthead').isVisible());
  await page.locator('#fullscreen').click();
  if(await page.evaluate(()=>!!document.fullscreenElement))await page.evaluate(()=>document.exitFullscreen());
  await page.locator('#inside').click();
  assert.ok(await page.locator('#model-dialog').isVisible());
  await page.locator('#model-dialog details').last().locator('summary').click();
  assert.equal(await page.getByRole('link',{name:/Globe-LFMC/}).count(),1);
  await page.locator('#close-model').click();
  await page.locator('advent-badge').getByRole('button',{name:'Share'}).click();
  assert.ok(await page.locator('advent-badge').getByText('LinkedIn').isVisible());
  await page.locator('advent-badge').getByRole('button',{name:'Share'}).click();
}
async function desktop(browser){
  const c=await browser.newContext({viewport:targetSizes[0],acceptDownloads:true});
  const {page,errors}=await loadPage(c);
  await date(page,'2024-10-18');
  await capturePage(page,'01-opening-landscape');
  const before=await page.locator('#date').inputValue();
  const canvasBefore=await page.locator('#landscape').evaluate(c=>c.toDataURL('image/jpeg',.65));
  await page.locator('#play').click();
  await page.waitForFunction(d=>document.querySelector('#date').value!==d,before);
  await page.waitForTimeout(1000);
  const first=await page.locator('#app').getAttribute('data-render-count');
  await page.waitForTimeout(2100);
  const second=await page.locator('#app').getAttribute('data-render-count');
  const canvasAfter=await page.locator('#landscape').evaluate(c=>c.toDataURL('image/jpeg',.65));
  assert.notEqual(canvasAfter,canvasBefore);
  assert.ok(Number(second)-Number(first)>15,'Landscape should render animated frames');
  console.log('FOREST_ANIMATION',JSON.stringify({windowSeconds:2.1,frames:Number(second)-Number(first),viewport:targetSizes[0]}));
  await page.locator('#play').click();
  await page.locator('#speed').selectOption('5');
  await page.locator('#year').selectOption('2023');
  await page.locator('button[data-month="06"]').click();
  assert.equal(await page.locator('#active-season').textContent(),'Winter');
  await date(page,'2023-07-08');
  await capturePage(page,'02-winter-vegetation');
  await page.locator('#next-season').click();
  assert.equal(await page.locator('#date').inputValue(),'2023-09-01');
  await page.locator('#previous-season').click();
  assert.equal(await page.locator('#date').inputValue(),'2023-06-01');
  await date(page,'2024-01-26');
  assert.equal(await page.locator('#active-season').textContent(),'Summer');
  await capturePage(page,'03-summer-vegetation');
  await date(page,'2024-11-18');
  await page.locator('#lens-toggle').click();
  assert.equal(await page.locator('#species-latin').textContent(),'Protea repens');
  await page.waitForLoadState('networkidle');
  await capturePage(page,'04-flowering-close-up');
  await page.locator('[data-species="1"]').click();
  assert.equal(await page.locator('#species-latin').textContent(),'Erica plukenetii');
  await page.locator('[data-species="2"]').click();
  assert.equal(await page.locator('#species-latin').textContent(),'Elegia capensis');
  await page.locator('#lens-toggle').click();
  const postcard=page.waitForEvent('download');
  await page.locator('#postcard').click();
  assert.deepEqual(await dimensions(await postcard,'postcard.png'),[2400,1500]);
  await controls(page);

  await tab(page,'beneath');
  assert.equal(await page.locator('#env-map .map-cell').count(),144);
  for(const key of ['ndvi','ndmi','moisture','rain','vpd','soil','optics','uncertainty']){
    await page.locator('#layer').selectOption(key);
    assert.ok((await page.locator('#environment-legend').textContent()).trim().length>8);
  }
  await page.locator('#layer').selectOption('rain');
  assert.match(await page.locator('#map-note').textContent(),/0.25°/);
  const colors=await page.locator('#env-map .map-cell').evaluateAll(cells=>new Set(cells.map(c=>c.style.getPropertyValue('--cell'))).size);
  assert.equal(colors,1,'Regional forcing should have one value');
  await page.locator('#layer').selectOption('moisture');
  await page.locator('#env-map [data-cell="89"]').click();
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  assert.ok(await page.locator('#env-map [data-cell="90"]').getAttribute('aria-pressed')==='true');
  await page.locator('#jan-early').click();
  assert.equal(await page.locator('#date').inputValue(),'2024-01-05');
  await page.locator('#jan-late').click();
  assert.equal(await page.locator('#date').inputValue(),'2024-01-26');
  assert.ok(await page.locator('#trend').isVisible());
  await capturePage(page,'05-beneath-the-green');
  await date(page,'2023-07-31');
  await page.locator('#sync').click();
  for(const key of ['delayed-rain','wet-season','higher-drying','extended-dry']){
    await page.locator('#scenario').selectOption(key);
    assert.ok(await page.locator('#env-compare-pane').isVisible());
    assert.match(await page.locator('.compare-delta').textContent(),/vs historical/);
  }
  await capturePage(page,'06-moisture-comparison');

  await tab(page,'sensors');
  assert.equal(await page.locator('#sensor-map .map-cell').count(),144);
  for(const n of [1,3,5,10,20]){
    await page.locator('#budget').selectOption(String(n));
    await page.locator('#strategy').selectOption('distributed');
    assert.equal(await page.locator('#sensor-map .sensor').count(),n);
    await page.locator('#reset-sensors').click();
  }
  await page.locator('#budget').selectOption('5');
  const cell=n=>page.locator(`#sensor-map [data-cell="${n}"]`);
  for(const n of [14,39,67,103,129])await cell(n).click();
  assert.equal(await page.locator('#sensor-map .sensor').count(),5);
  await cell(110).click();
  assert.match(await page.locator('#sensor-status').textContent(),/Budget reached/);
  await page.locator('#move').click();
  await cell(14).click();
  await cell(25).click();
  assert.equal(await cell(25).getAttribute('aria-pressed'),'true');
  assert.equal(await cell(14).getAttribute('aria-pressed'),'false');
  await cell(39).click();
  assert.equal(await page.locator('#sensor-map .sensor').count(),4);
  await cell(40).click();
  await capturePage(page,'07-sensor-placement');
  await page.locator('#benefit summary').click();
  await page.getByText(/common cells/).waitFor();
  assert.match(await page.locator('#benefit-text').textContent(),/common cells/);
  await page.locator('#compare-strategy').selectOption('uncertainty');
  assert.match(await page.locator('#comparison-metrics').textContent(),/withheld cells/);
  await page.locator('#method').selectOption('idw');
  assert.equal(await page.locator('#reveal-uncertainty').isDisabled(),true);
  await page.locator('#method').selectOption('gp');
  await page.locator('#reveal-uncertainty').click();
  assert.match(await page.locator('#sensor-legend').textContent(),/spread/);
  await capturePage(page,'08-reconstruction-uncertainty');
  const report=page.waitForEvent('download');
  await page.locator('#export-report').click();
  assert.deepEqual(await dimensions(await report,'experiment-report.png'),[1600,1100]);
  assert.match(await page.locator('#sensors-date').textContent(),/Extended dry period/);
  const saved=await page.evaluate(()=>JSON.parse(localStorage.getItem('jonkershoek-field-notes-v1')));
  await page.reload();
  await page.waitForSelector('#app[data-ready=true]');
  await tab(page,'sensors');
  const opened=await page.evaluate(()=>JSON.parse(localStorage.getItem('jonkershoek-field-notes-v1')));
  assert.deepEqual(opened.sensors,saved.sensors);
  assert.equal(opened.scenario,saved.scenario);
  assert.equal(opened.date,saved.date);
  assert.equal(opened.volume,.4);
  assert.equal(await page.locator('#sensor-map .sensor').count(),5);
  assert.deepEqual(errors,[]);
  await c.close();
}
async function layouts(browser) {
  for(const viewport of targetSizes){
    const mobile=viewport.width<641;
    const c=await browser.newContext({viewport,reducedMotion:'reduce',isMobile:mobile,hasTouch:mobile});
    const {page,errors}=await loadPage(c,true);
    assert.equal(await page.locator('#play').getAttribute('aria-label'),'Play timeline');
    assert.equal(await page.evaluate(()=>document.querySelector('h1').getBoundingClientRect().right<=innerWidth),true);
    if(viewport.width===390)await capturePage(page,'09-mobile-observe');
    for(const mode of ['observe','beneath','sensors']){
      await tab(page,mode);
      assert.ok(await page.locator('#'+mode+'-view').isVisible());
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,`Horizontal overflow ${viewport.width} ${mode}`);
      if(mode==='sensors'){
        const button=page.locator('#sensor-map [data-cell="14"]');
        if(mobile)await button.tap();else await button.click();
        assert.equal(await page.locator('#sensor-map .sensor').count(),1);
        if(viewport.width===390)await capturePage(page,'10-mobile-sensors');
      }
    }
    assert.deepEqual(errors,[]);
    console.log('FOREST_VIEWPORT',`${viewport.width}×${viewport.height} · all modes and sensor input`);
    await c.close();
  }
}
async function preview(browser){
  const c=await browser.newContext({viewport:{width:1200,height:760},reducedMotion:'reduce'});
  const {page}=await loadPage(c,true);
  await date(page,'2024-10-18');
  await page.addStyleTag({content:'.scene{height:630px;min-height:630px;max-height:630px}.scene-actions{display:none}'});
  await page.waitForTimeout(250);
  await page.locator('.scene').screenshot({path:`${output}/preview.png`,animations:'disabled'});
  await c.close();
}
(async()=>{
  if(capture)await fs.mkdir(output,{recursive:true});
  const browser=await chromium.launch({executablePath:process.env.FOREST_CHROMIUM || undefined});
  console.log('CHROMIUM',browser.version());
  try{await desktop(browser);await layouts(browser);if(capture)await preview(browser);}
  finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});

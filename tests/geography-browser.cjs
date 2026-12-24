const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { chromium } = require(process.env.FOREST_PLAYWRIGHT || 'playwright');
const site = process.argv[2];
const result = process.env.FOREST_GEO_CAPTURE || 'qa-geography';
const align=process.env.FOREST_CHECK_ALIGNMENT==='1';
const viewportSizes = [[1440,900],[1280,800],[1024,768],[768,1024],[390,844],[375,667]];

async function cadence(page) {
  return page.evaluate(()=>new Promise((resolve,reject)=>{
    const app=document.querySelector('#app');
    const points=[];
    const timer=setTimeout(()=>{
      observer.disconnect();
      reject(new Error('Animation sample timed out'));
    },11000);
    const observer=new MutationObserver(()=>{
      points.push({count:Number(app.dataset.renderCount),time:performance.now()});
      if(points.length<6)return;
      observer.disconnect();
      clearTimeout(timer);
      const first=points[0],last=points.at(-1);
      resolve({frames:last.count-first.count,seconds:(last.time-first.time)/1000});
    });
    observer.observe(app,{attributes:true,attributeFilter:['data-render-count']});
  }));
}

async function preview(browser) {
  const page = await browser.newPage({viewport:{width:1200,height:760},reducedMotion:'reduce'});
  try {
    await page.goto(site);
    await page.locator('#app[data-ready=true]').waitFor();
    await page.addStyleTag({content:'.scene{height:630px;min-height:630px;max-height:630px}.scene-actions{display:none}'});
    await page.waitForLoadState('networkidle');
    await page.locator('.scene').screenshot({path:`${result}/social-source.png`});
  } finally {await page.close();}
}


(async () => {
  await fs.mkdir(result, {recursive:true});
  const browser = await chromium.launch({executablePath:process.env.FOREST_CHROMIUM || undefined});
  console.log('GEOGRAPHY_CHROMIUM', browser.version());
  try {
    await preview(browser);
    for (const [width,height] of viewportSizes) {
      const touch=width<641;
      const context=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,reducedMotion:'reduce'});
      const page=await context.newPage();
      const errors=[];
      page.on('pageerror',error=>errors.push(String(error)));
      await page.goto(site);
      await page.locator('#app[data-ready=true]').waitFor();
      await page.waitForLoadState('networkidle');
      const plates=await page.evaluate(()=>[...new Set(performance.getEntriesByType('resource')
        .map(resource=>new URL(resource.name).pathname.split('/').at(-1))
        .filter(name=>name.startsWith('jonkershoek-refined')))]);
      assert.deepEqual(plates,[touch?'jonkershoek-refined-mobile.webp':'jonkershoek-refined.webp']);
      assert.equal(await page.locator('#geo-toggle').getAttribute('aria-expanded'),'false');
      if(width===1440){
        for(const [date,season,caption] of [
          ['2024-12-01','Summer',/Summer hold/],
          ['2024-03-01','Autumn',/Autumn transition/],
          ['2024-06-01','Winter',/Winter renewal/],
          ['2024-09-01','Spring',/Spring growth/],
        ]){
          await page.locator('#date').fill(date);
          assert.equal(await page.locator('#active-season').textContent(),season);
          assert.match(await page.locator('#ecology-caption').textContent(),caption);
        }
        await page.locator('#date').fill('2024-10-18');
      }
      await page.screenshot({path:`${result}/observe-${width}.jpg`,quality:85});
      if(align) {
        const bitmap=await page.locator('#landscape').evaluate(canvas=>canvas.toDataURL('image/png').split(',')[1]);
        await fs.writeFile(`${result}/alignment-opening-${width}.png`,Buffer.from(bitmap,'base64'));
      }
      const toggle=page.locator('#geo-toggle');
      if(touch)await toggle.tap();else {await toggle.focus();await page.keyboard.press('Enter');}
      await page.locator('#terrain-reveal').waitFor();
      await page.locator('.geo-plate img').evaluate(image=>image.decode());
      assert.match(await page.locator('.geo-caption').first().textContent(),/18\.948° E.*119° true/);
      assert.equal(await page.locator('[aria-label*="aligned to the illustrated landscape"]').count(),1);
      const reveal=page.locator('#terrain-reveal');
      const plate=page.locator('.geo-plate');
      if(align)await plate.screenshot({path:`${result}/alignment-art-${width}.png`,scale:'css'});
      await reveal.focus();
      await page.keyboard.press('End');
      assert.equal(await page.locator('.geo-horizon').evaluate(el=>getComputedStyle(el).opacity),'1');
      assert.equal(await page.locator('#terrain-reveal-value').textContent(),'100%');
      if(align)await plate.screenshot({path:`${result}/alignment-overlay-${width}.png`,scale:'css'});
      if(width===1440||width===390){
        await page.screenshot({path:`${result}/lens-${width}.jpg`,quality:87});
        await page.keyboard.press('Home');
        await page.screenshot({path:`${result}/lens-art-${width}.jpg`,quality:87});
      }
      await page.keyboard.press('Escape');
      await page.locator('#geographic-lens').waitFor({state:'hidden'});
      await page.waitForFunction(()=>document.querySelector('#geo-toggle').getAttribute('aria-expanded')==='false');
      assert.equal(await toggle.getAttribute('aria-expanded'),'false');
      assert.ok(await toggle.evaluate(el=>document.activeElement===el));
      await page.locator('#lens-toggle').click();
      await page.locator('.specimen-facts summary').click();
      for(const [index,family] of ['Proteaceae','Ericaceae','Restionaceae'].entries()){
        await page.locator(`[data-species="${index}"]`).click();
        assert.match(await page.locator('#species-text').textContent(),new RegExp(family));
        assert.ok((await page.locator('#species-facts').textContent()).length>120);
      }
      await page.locator('#lens-toggle').click();
      await page.locator('.tabs [data-mode="beneath"]').click();
      assert.equal(await page.locator('#env-map .map-cell').count(),144);
      if(width===1440) {
        await page.locator('#layer').selectOption('ndvi');
        assert.match(await page.locator('#layer-metadata').textContent(),/Sentinel-2 L2A.*Monthly composites/);
        await page.locator('#layer').selectOption('rain');
        assert.match(await page.locator('#layer-metadata').textContent(),/ERA5 reanalysis.*0.25°/);
        const cdp=await context.newCDPSession(page);
        await cdp.send('Emulation.setPageScaleFactor',{pageScaleFactor:1.5});
        assert.ok(await page.locator('#layer').isEnabled());
      }
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
      assert.deepEqual(errors,[]);
      console.log('GEOGRAPHY_VIEWPORT',width,height);
      await context.close();
    }
    const mobile={width:390,height:844};
    for (const viewport of [{width:1440,height:900},mobile]) {
      const context=await browser.newContext({viewport,hasTouch:viewport===mobile,isMobile:viewport===mobile});
      const page=await context.newPage();
      await page.goto(site);
      await page.locator('#app[data-ready=true]').waitFor();
      await page.waitForLoadState('networkidle');
      if(await page.getByRole('button',{name:'Play timeline'}).isVisible())await page.locator('#play').click();
      await page.locator('#play[aria-label="Pause timeline"]').waitFor();
      const sample=await cadence(page);
      const fps=sample.frames/sample.seconds;
      console.log('GEOGRAPHY_CADENCE',JSON.stringify({viewport,...sample,fps}));
      assert.ok(fps>15,'The landscape should continue to render during playback');
      await context.close();
    }
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

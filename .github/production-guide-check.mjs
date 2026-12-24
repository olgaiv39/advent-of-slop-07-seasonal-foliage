import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { loadModelAssets, createSimulation } from '../dist/model/index.js';
import { configuration, experimentFragment, runExperiment } from '../dist/model/research.js';
import { guides, guidedSelection } from '../dist/model/research-analysis.js';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.FOREST_PLAYWRIGHT||'playwright');
const site=process.argv[2];
const {assets,coefficients}=await loadModelAssets(new URL('../public/data/',import.meta.url),async url=>new Response(await readFile(url)));
const sim=createSimulation(assets,coefficients);
const browser=await chromium.launch({executablePath:process.env.FOREST_CHROMIUM||undefined});
const errors=[];
function compare(a,b) {
  if(typeof a==='number'&&typeof b==='number'){assert(Math.abs(a-b)<=2e-6);return;}
  if(a&&b&&typeof a==='object'&&typeof b==='object'){
    assert.deepEqual(Object.keys(a),Object.keys(b));
    for(const key of Object.keys(a))compare(a[key],b[key]);
    return;
  }
  assert.equal(a,b);
}
try {
  const ctx=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:'reduce'});
  const monitor=p=>{
    p.on('pageerror',err=>errors.push(err.message));
    p.on('response',res=>{if(res.status()>=400&&res.url().startsWith(site)&&!res.url().endsWith('/favicon.ico'))errors.push(String(res.status())+' '+res.url());});
  };
  const page=await ctx.newPage();monitor(page);
  await ctx.grantPermissions(['clipboard-read','clipboard-write'],{origin:new URL(site).origin});
  assert((await page.goto(site)).ok());
  await page.waitForSelector('#app[data-ready=true]');
  assert(await page.locator('#observe-view h1').isVisible());
  const badge=page.locator('advent-badge[day="7"][name="Seasonal foliage"]');
  await badge.getByRole('button',{name:'Share',exact:true}).click();
  assert.equal(await badge.locator('.menu a[href]').count(),4);
  await badge.getByRole('button',{name:'Copy link',exact:true}).click();
  await badge.getByRole('button',{name:'Link copied',exact:true}).waitFor();
  assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),site);
  await ctx.close();
  for(const g of guides) {
    const mobile=g.id==='silence'||g.id==='uncertainty';
    const c=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:900},isMobile:mobile,hasTouch:mobile,reducedMotion:'reduce',acceptDownloads:true});
    const p=await c.newPage();monitor(p);
    const config=configuration(sim,coefficients.sensor,guidedSelection(g.id));
    const tab=g.id==='budget'?'budget':g.id==='uncertainty'?'calibration':'reliability';
    const link=site+experimentFragment(config)+'&guide='+g.id+(tab==='reliability'?'':'&view='+tab);
    assert((await p.goto(link)).ok());
    await p.locator('#research-title').waitFor();
    assert.equal(await p.locator('#research-guide-note h4').textContent(),g.name);
    assert.equal(await p.locator('#research-tab-'+tab).getAttribute('aria-selected'),'true');
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    if(g.id==='budget'||g.id==='uncertainty')await p.waitForFunction(()=>document.getElementById('research-status').textContent.includes('analysis complete'));
    if(g.id==='green')assert.match(await p.locator('#research-guide-note').textContent(),/0\.5229 → 0\.5229.*0\.2137 → 0\.1482/s);
    if(g.id==='silence')assert.match(await p.locator('#research-guide-note').textContent(),/15 → 13 active sensors/);
    const [download]=await Promise.all([p.waitForEvent('download'),p.locator('#research-config-export').click()]);
    assert.deepEqual(JSON.parse(await readFile(await download.path(),'utf8')),config);
    if(g.id==='budget'||g.id==='uncertainty'){
      await p.locator('.research-export summary').click();
      const [result]=await Promise.all([p.waitForEvent('download'),p.locator('#research-json').click()]);
      const output=JSON.parse(await readFile(await result.path(),'utf8'));
      compare(output.result,runExperiment(sim,coefficients.sensor,config));
      if(g.id==='budget')assert.equal(output.studies.budget.points.length,24);
      else {
        const d=output.studies.calibration.diagnostics.at(-1),q=d.curve.at(-1);
        assert(Math.abs(q.raw-0.8397177419354839)<1e-10);
        assert(Math.abs(q.corrected-0.9717741935483871)<1e-10);
      }
    }
    console.log('GUIDE',g.id,link);
    await c.close();
  }
  assert.deepEqual(errors,[]);
  console.log('All four production direct links, config downloads, budget and calibration numerical checks, and Advent sharing passed.');
} finally { await browser.close(); }

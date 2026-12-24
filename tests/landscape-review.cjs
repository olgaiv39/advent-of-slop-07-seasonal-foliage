const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require(process.env.FOREST_PLAYWRIGHT || 'playwright');

const [site, output] = process.argv.slice(2);
const opened = '2024-10-18';
const seasons = [
  ['summer', '2024-01-26'],
  ['autumn', '2024-04-15'],
  ['winter', '2023-07-08'],
  ['spring', '2024-11-18'],
];

async function ready(page) {
  await page.goto(site);
  await page.locator('#app[data-ready=true]').waitFor();
  await page.waitForLoadState('networkidle');
}

async function setDate(page, date) {
  await page.locator('#date').fill(date);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function scene(page, file) {
  await page.locator('.scene').screenshot({path:path.join(output,file), animations:'disabled'});
}

(async () => {
  await fs.mkdir(output,{recursive:true});
  const browser = await chromium.launch({executablePath:process.env.FOREST_CHROMIUM || undefined});
  try {
    const desktop = await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
    await ready(desktop);
    await setDate(desktop,opened);
    await scene(desktop,'opening.jpg');
    for (const [season,date] of seasons) {
      await setDate(desktop,date);
      await scene(desktop,season+'.jpg');
      if(season==='spring'){
        const box=await desktop.locator('.scene').boundingBox();
        await desktop.screenshot({
          path:path.join(output,'foreground.jpg'),
          clip:{x:box.x+box.width*.43,y:box.y+box.height*.52,width:box.width*.55,height:box.height*.395},
        });
      }
    }
    await desktop.locator('#date').fill('2023-07-08');
    await desktop.locator('#lens-toggle').click();
    await desktop.waitForLoadState('networkidle');
    await setDate(desktop,'2023-07-09');
    await setDate(desktop,'2023-07-08');
    await scene(desktop,'botany.jpg');
    await desktop.locator('#lens-toggle').click();
    await setDate(desktop,opened);
    const postcard = desktop.waitForEvent('download');
    await desktop.locator('#postcard').click();
    await (await postcard).saveAs(path.join(output,'postcard.png'));
    if (await desktop.locator('#geo-toggle').count()) {
      await desktop.locator('#geo-toggle').click();
      await desktop.locator('#terrain-reveal').waitFor();
      await desktop.locator('.geo-plate img').evaluate(image=>image.decode());
      await desktop.locator('#geographic-lens').screenshot({path:path.join(output,'lens-art.jpg')});
      await desktop.locator('#terrain-reveal').focus();
      await desktop.keyboard.press('End');
      await desktop.locator('#geographic-lens').screenshot({path:path.join(output,'lens-profile.jpg')});
    }
    await desktop.close();
    const mobile = await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce',isMobile:true,hasTouch:true});
    await ready(mobile);
    await setDate(mobile,opened);
    await scene(mobile,'mobile.jpg');
    await mobile.close();
    const social = await browser.newPage({viewport:{width:1200,height:760},reducedMotion:'reduce'});
    await ready(social);
    await social.addStyleTag({content:'.scene{height:630px;min-height:630px;max-height:630px}.scene-actions{display:none}'});
    await setDate(social,opened);
    await scene(social,'social.png');
    const stored = await social.request.get(new URL('./preview.png',site).href);
    assert.ok(stored.ok());
    await fs.writeFile(path.join(output,'published-social.png'),await stored.body());
    await social.close();
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});

const assert = require('node:assert/strict');
const {chromium} = require(process.env.FOREST_PLAYWRIGHT || 'playwright');

const site = process.argv[2] || 'http://localhost:4173/';
const profiles = [
  {name:'desktop', viewport:{width:1440,height:900}, cpuRate:1},
  {name:'mobile emulation', viewport:{width:390,height:844}, cpuRate:4},
];

async function run() {
  const browser = await chromium.launch({executablePath:process.env.FOREST_CHROMIUM || undefined});
  try {
    console.log('CHROMIUM',browser.version());
    for(const {name,viewport,cpuRate} of profiles) {
      const samples = [];
      for(let run=0;run<5;run++) {
        const context=await browser.newContext({viewport, hasTouch:cpuRate>1, isMobile:cpuRate>1});
        try {
          const page=await context.newPage();
          const session=await context.newCDPSession(page);
          await session.send('Network.setCacheDisabled',{cacheDisabled:true});
          await session.send('Emulation.setCPUThrottlingRate',{rate:cpuRate});
          const errors=[];
          page.on('pageerror',error=>errors.push(String(error)));
          const response=await page.goto(site,{waitUntil:'load'});
          assert.ok(response.ok());
          assert.equal(await page.locator('advent-badge[day="7"]').count(),1);
          const sample=await page.evaluate(async () => {
            const start=performance.now();
            const model=await import(new URL('./model/index.js',window.location.href));
            const input=await model.loadModelAssets();
            const loaded=performance.now();
            const s=model.createSimulation(input.assets,input.coefficients);
            const historical=s.at('2023-07-31');
            const started=performance.now();
            const change=s.compare(historical.date,'extended-dry');
            const switched=performance.now();
            const timer=(count,fn)=>{
              const begin=performance.now();
              for(let i=0;i<count;i++)fn(i);
              return (performance.now()-begin)/count;
            };
            const query=timer(150,i=>s.at(s.dates[i*11]));
            const trial=model.createSensorExperiment(historical,input.coefficients.sensor,17011,20);
            const plan=timer(3,()=>trial.autoPlace('uncertainty'));
            const rebuild=timer(24,()=>trial.reconstruct('gp'));
            const score=trial.evaluate('gp');
            s.reset();
            return {load:loaded-start,init:started-loaded,scenario:switched-started,query,plan,rebuild,
              valid:s.dates.length===1826&&historical.moisture.length===144&&change.meanDelta<0&&
                trial.readings().length===20&&score.withheld===124&&Number.isFinite(score.rmse)&&
                s.at(historical.date).scenario==='historical'&&historical.evidenceType==='synthetic_simulation_state'};
          });
          assert.deepEqual(errors,[]);
          assert.ok(sample.valid);
          delete sample.valid;
          samples.push(sample);
        } finally {
          await context.close();
        }
      }
      const timings=Object.fromEntries(Object.keys(samples[0]).map(key=>{
        const values=samples.map(item=>item[key]).sort((a,b)=>a-b);
        return [key,{median:+values[2].toFixed(2),max:+values[4].toFixed(2)}];
      }));
      console.log('FOREST_BROWSER',JSON.stringify({name,viewport,cpuRate,runs:samples.length,ms:timings}));
    }
  } finally {
    await browser.close();
  }
}

run().catch(error=>{console.error(error);process.exitCode=1;});

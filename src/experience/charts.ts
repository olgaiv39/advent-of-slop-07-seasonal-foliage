import type { Method, Strategy } from '../model/index.js';
import { clamp } from '../model/data.js';
import { showDate, shortDate, value } from './copy.js';

export const chartLegend=`
  <span><i class="swatch moisture"></i>Simulated moisture · daily</span>
  <span><i class="swatch ndvi"></i>NDVI · monthly</span>
  <span><i class="swatch ndmi"></i>NDMI · monthly</span>
  <span><i class="swatch missing"></i>Optical gap</span>`;
type Daily={time:number;moisture:number};
type Monthly={time:number;month:string;ndvi:number|null;ndmi:number|null};
export type History={daily:Daily[];monthly:Monthly[];current:number};
const day=86_400_000;
const ink='#4c5c4c',moisture='#367875',ndvi='#7a7f37',ndmi='#8c5a50';
const mono='ui-monospace, SFMono-Regular, Consolas, monospace';
const dayName=(time:number)=>showDate(new Date(time).toISOString().slice(0,10));
function context(canvas:HTMLCanvasElement){
  const w=Math.round(canvas.clientWidth),h=Math.round(canvas.clientHeight);
  if(w<1||h<1)return null;
  const dpr=Math.min(devicePixelRatio||1,2),pw=Math.round(w*dpr),ph=Math.round(h*dpr);
  if(canvas.width!==pw||canvas.height!==ph){canvas.width=pw;canvas.height=ph;}
  const c=canvas.getContext('2d')!;
  c.setTransform(dpr,0,0,dpr,0,0);c.clearRect(0,0,w,h);
  c.font='11px '+mono;c.fillStyle=ink;c.strokeStyle='#c9c4af';c.lineWidth=1;
  return {c,w,h};
}
function point(c:CanvasRenderingContext2D,x:number,y:number,colour:string,diamond=false){
  c.fillStyle=colour;c.beginPath();
  if(diamond){c.moveTo(x,y-4);c.lineTo(x+4,y);c.lineTo(x,y+4);c.lineTo(x-4,y);c.closePath();}
  else c.arc(x,y,3.8,0,Math.PI*2);
  c.fill();
  c.strokeStyle='#fbf5e1';c.lineWidth=1;c.stroke();
}
export function historyChart(canvas:HTMLCanvasElement,output:HTMLElement){
  let history:History|undefined,inspect:number|null=null,scale:{left:number;right:number}|undefined;
  function paint(){
    if(!history)return;
    const sized=context(canvas);
    if(!sized)return;
    const {c,w,h}=sized;
    const {daily,monthly,current}=history;
    const left=34,right=w-17,top=23,waterEnd=Math.round(h*.46),opticsTop=waterEnd+41,bottom=h-38;
    scale={left,right};
    const min=daily[0]?.time??current,max=Math.max(min+day,current);
    const x=(t:number)=>left+clamp((t-min)/(max-min))*(right-left);
    const yWater=(n:number)=>waterEnd-n*(waterEnd-top);
    const yOptics=(n:number)=>bottom-(n+1)*.5*(bottom-opticsTop);
    function axis(ticks:number[],y:(v:number)=>number,label:string){
      c.font='11px '+mono;c.fillStyle=ink;c.textAlign='left';c.fillText(label,left,y(ticks[0]!)-8);
      c.textAlign='right';
      for(const tick of ticks){
        const yy=y(tick);
        c.strokeStyle='#d5cfbb';c.lineWidth=1;c.beginPath();c.moveTo(left,yy);c.lineTo(right,yy);c.stroke();
        c.fillText(String(tick),left-6,yy+4);
      }
    }
    axis([1,.5,0],yWater,'Daily moisture state');
    axis([1,0,-1],yOptics,'Monthly reflectance indices');
    const ticks=w<380?3:5;
    c.font='10px '+mono;c.fillStyle=ink;
    for(let i=0;i<ticks;i++){
      const t=min+Math.round((max-min)/day*i/(ticks-1))*day;
      c.textAlign=i===0?'left':i===ticks-1?'right':'center';
      c.fillText(shortDate.format(t),x(t),h-9);
    }
    c.strokeStyle=moisture;c.lineWidth=2;c.lineJoin='round';c.beginPath();
    for(const [i,d] of daily.entries()){
      if(i===0)c.moveTo(x(d.time),yWater(d.moisture));else c.lineTo(x(d.time),yWater(d.moisture));
    }
    c.stroke();
    for(const m of monthly){
      if(m.ndvi!==null)point(c,x(m.time),yOptics(m.ndvi),ndvi);
      if(m.ndmi!==null)point(c,x(m.time),yOptics(m.ndmi),ndmi,true);
      if(m.ndvi===null&&m.ndmi===null){
        const xx=x(m.time),yy=bottom+10;
        c.strokeStyle='#80705e';c.lineWidth=1.35;c.beginPath();
        c.moveTo(xx-3,yy-3);c.lineTo(xx+3,yy+3);c.moveTo(xx+3,yy-3);c.lineTo(xx-3,yy+3);c.stroke();
      }
    }
    c.strokeStyle='#8c6c4a';c.setLineDash([4,3]);c.lineWidth=1;c.beginPath();
    c.moveTo(x(current),top);c.lineTo(x(current),bottom+13);c.stroke();c.setLineDash([]);
    const d=daily[inspect??daily.length-1];
    if(!d)return;
    if(inspect!==null){
      c.strokeStyle='#243c33aa';c.lineWidth=1;c.beginPath();
      c.moveTo(x(d.time),top);c.lineTo(x(d.time),bottom+13);c.stroke();
      point(c,x(d.time),yWater(d.moisture),moisture);
    }
    const exact=monthly.find(m=>m.time===d.time);
    output.textContent=`${dayName(d.time)} · moisture ${value(d.moisture,3)} · ${exact?exact.ndvi===null&&exact.ndmi===null?
      `${exact.month} optical gap`:`${exact.month} composite · NDVI ${value(exact.ndvi,3)} · NDMI ${value(exact.ndmi,3)}`:'No monthly composite released on this date'}`;
  }
  function pointer(e:PointerEvent){
    if(!history||!scale)return;
    const x=e.clientX-canvas.getBoundingClientRect().left;
    inspect=Math.round(clamp((x-scale.left)/(scale.right-scale.left))*(history.daily.length-1));
    paint();
  }
  canvas.addEventListener('pointermove',pointer);
  canvas.addEventListener('pointerdown',pointer);
  canvas.addEventListener('pointerleave',e=>{if(e.pointerType==='mouse'){inspect=null;paint();}});
  canvas.addEventListener('keydown',e=>{
    if(!history||!['ArrowLeft','ArrowRight','Home','End'].includes(e.key))return;
    e.preventDefault();
    const last=history.daily.length-1,delta=e.key==='ArrowLeft'?-1:1;
    inspect=e.key==='Home'?0:e.key==='End'?last:clamp((inspect??last)+delta,0,last);
    paint();
  });
  new ResizeObserver(paint).observe(canvas);
  return {set(data:History){history=data;inspect=null;paint();}};
}

export type Benchmark={dates:string[];seeds:number[];rows:{method:Method;strategy:Strategy|'manual-example';budget:number;rmse:number}[]};
export const benchmarkLegend=[
  {id:'random',name:'Random',colour:'#946147',dash:[]},
  {id:'distributed',name:'Distributed',colour:'#3c7069',dash:[6,3]},
  {id:'uncertainty',name:'Uncertainty-driven',colour:'#5b7046',dash:[2,3]},
  {id:'manual-example',name:'Manual example',colour:'#725675',dash:[8,3,2,3]},
] as const;
export function drawBenchmark(canvas:HTMLCanvasElement,benchmark:Benchmark,method:Method,active:number) {
  const sized=context(canvas);
  if(!sized)return;
  const {c,w,h}=sized,l=42,r=w-14,t=26,b=h-29;
  const rows=benchmark.rows.filter(row=>row.method===method);
  if(!rows.length)return;
  const budgets=[1,3,5,10,20];
  const ceiling=Math.ceil(Math.max(...rows.map(row=>row.rmse))/.04)*.04;
  // Budgets are positioned by count. The line segments connect recorded budgets.
  const x=(n:number)=>l+(n-1)/19*(r-l),y=(n:number)=>b-n/ceiling*(b-t);
  c.fillText('Pooled RMSE',l,t-9);
  c.textAlign='right';
  for(let i=0;i<=4;i++){
    const n=ceiling*i/4, yy=y(n);
    c.strokeStyle='#d6d0bc';c.lineWidth=1;c.beginPath();c.moveTo(l,yy);c.lineTo(r,yy);c.stroke();
    c.fillStyle=ink;c.fillText(n.toFixed(2),l-7,yy+3);
  }
  c.textAlign='center';
  for(const n of budgets){
    const xx=x(n);c.fillStyle=n===active?'#293f2f':ink;c.fillText(String(n),xx,b+16);
    if(n===active){
      c.strokeStyle='#9c7d5699';c.setLineDash([3,3]);c.beginPath();c.moveTo(xx,t);c.lineTo(xx,b);c.stroke();c.setLineDash([]);
    }
  }
  for(const s of benchmarkLegend){
    const points=rows.filter(row=>row.strategy===s.id).sort((a,b)=>a.budget-b.budget);
    c.strokeStyle=s.colour;c.lineWidth=1.7;c.setLineDash([...s.dash]);c.beginPath();
    for(const [i,p] of points.entries()){if(i===0)c.moveTo(x(p.budget),y(p.rmse));else c.lineTo(x(p.budget),y(p.rmse));}
    c.stroke();c.setLineDash([]);
    for(const p of points)point(c,x(p.budget),y(p.rmse),s.colour,p.budget===active);
  }
}

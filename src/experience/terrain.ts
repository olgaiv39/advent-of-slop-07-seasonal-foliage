import type { Grid } from '../model/index.js';
import type { Terrain } from '../model/data.js';
import { northExposure } from '../model/grid.js';
import { clamp } from '../model/data.js';

type MapOptions={values?:ArrayLike<number>;range?:readonly [number,number];palette?:string;active?:number;uniform?:boolean};
const palettes:Record<string,readonly [string,string,string]>={
  green:['#d4b16a','#819355','#174a37'],water:['#d39b66','#adbb92','#397478'],
  warm:['#688e79','#d5ba76','#9b5142'],uncertainty:['#598875','#c7b38d','#9c5967'],
};
function mix(a:string,b:string,f:number){
  const aa=parseInt(a.slice(1),16),bb=parseInt(b.slice(1),16);
  return [16,8,0].map(shift=>Math.round(((aa>>shift)&255)*(1-f)+((bb>>shift)&255)*f));
}
const average=(a:number,b:number,f:number)=>a+(b-a)*f;
function relight(rgb:number[],sun:number,exposure:number) {
  return rgb.map((n,i)=>clamp((n*sun+exposure*(i===0?13:9))/255)*255);
}
export function heat(n:number,palette:string,min:number,max:number,alpha=1) {
  const values=palettes[palette]??palettes.water!;
  const f=clamp((n-min)/(max-min));
  const color=f<.5?mix(values[0],values[1],f*2):mix(values[1],values[2],f*2-1);
  return `rgba(${color.join(',')},${alpha})`;
}
export function legendStyle(palette:string) {
  const shades=palettes[palette]??palettes.water!;
  return `linear-gradient(90deg,${shades.join(',')})`;
}
function bilinear(data:Float32Array,x:number,y:number,rows:number,cols:number,missing:number) {
  const xx=clamp(x,.0,cols-1), yy=clamp(y,.0,rows-1),xi=Math.floor(xx),yi=Math.floor(yy);
  const a=yi*cols+xi,b=yi*cols+Math.min(xi+1,cols-1);
  const c=Math.min(yi+1,rows-1)*cols+xi,d=c+Number(xi<cols-1);
  const get=(i:number)=>Number.isFinite(data[i])?data[i]!:missing;
  return average(average(get(a),get(b),xx-xi),average(get(c),get(d),xx-xi),yy-yi);
}
export function makeRelief(terrain:Terrain) {
  const canvas=document.createElement('canvas'),s=384;
  canvas.width=s;canvas.height=s;
  const [rows,cols]=terrain.grid.shape_rows_cols;
  const ctx=canvas.getContext('2d')!,out=ctx.createImageData(s,s);
  const alt=Float32Array.from(terrain.elevation_m,n=>n??NaN);
  const exposure=Float32Array.from(terrain.slope_deg,(n,i)=>northExposure(n,terrain.aspect_deg[i]??null));
  for(let y=0;y<s;y++)for(let x=0;x<s;x++){
    const u=(x+.5)/s*cols-.5,v=(y+.5)/s*rows-.5;
    const elevation=bilinear(alt,u,v,rows,cols,550);
    const se=bilinear(alt,u+.20,v+.20,rows,cols,550);
    const nw=bilinear(alt,u-.20,v-.20,rows,cols,550);
    const aspect=bilinear(exposure,u,v,rows,cols,0);
    const hill=clamp(.99+(se-nw)*.009,.72,1.28);
    const green=mix('#65744e','#cbb190',clamp((elevation-210)/1400));
    const contour=Math.abs(elevation%85-42.5)<3.1 ? .84 : 1;
    const rgb=relight(green,hill*contour,aspect);
    const index=(y*s+x)*4;
    out.data[index]=rgb[0]!;out.data[index+1]=rgb[1]!;out.data[index+2]=rgb[2]!;out.data[index+3]=255;
  }
  ctx.putImageData(out,0,0);
  return canvas;
}

export function printMap(c:CanvasRenderingContext2D,relief:HTMLCanvasElement,grid:Grid,left:number,top:number,w:number,h:number,
  options:MapOptions,sites:readonly number[]) {
  const [rows,cols]=grid.shape_rows_cols;
  c.drawImage(relief,left,top,w,h);
  const width=w/cols,height=h/rows;
  for(let i=0;i<rows*cols;i++){
    const n=options.values?.[i];
    const x=left+(i%cols)*width,y=top+Math.floor(i/cols)*height;
    if(Number.isFinite(n)){
      c.fillStyle=heat(n!,options.palette??'water',options.range?.[0]??0,options.range?.[1]??1,options.uniform ? .32 : .68);
      c.fillRect(x,y,width+.2,height+.2);
    }else if(options.values){
      c.fillStyle='#ded1a23b';c.fillRect(x,y,width,height);
      c.strokeStyle='#f9ebc854';c.lineWidth=.85;c.beginPath();c.moveTo(x,y+height);c.lineTo(x+width,y);c.stroke();
    }
    c.strokeStyle='#faf0d743';c.lineWidth=.75;c.strokeRect(x,y,width,height);
    if(sites.includes(i)){
      c.fillStyle='#202e26';c.beginPath();c.arc(x+width/2,y+height/2,Math.max(3,width*.23),0,Math.PI*2);c.fill();
      c.strokeStyle='#fff0c8';c.lineWidth=1.5;c.stroke();
      c.fillStyle='#f3e7c2';c.beginPath();c.arc(x+width/2,y+height/2,Math.max(1.2,width*.07),0,Math.PI*2);c.fill();
    }
  }
}

export function mapView(grid:Grid,relief:HTMLCanvasElement,handle:(cell:number)=>void,label:string) {
  const root=document.createElement('div'), map=document.createElement('div'), base=document.createElement('canvas');
  const id=document.createElement('span'), north=document.createElement('span'), scale=document.createElement('span');
  id.className='map-coordinates';id.textContent='34° S  /  19° E';
  north.className='north';north.textContent='↑ N';
  scale.className='map-scale';scale.textContent='5 km';
  root.className='map-frame';map.className='terrain-grid';map.setAttribute('role','group');map.setAttribute('aria-label',label);
  base.className='terrain-base';base.width=relief.width;base.height=relief.height;
  base.getContext('2d')!.drawImage(relief,0,0);
  root.append(base,map,id,north,scale);
  const [rows,cols]=grid.shape_rows_cols;
  const buttons:HTMLButtonElement[]=[];
  for(let i=0;i<rows*cols;i++){
    const btn=document.createElement('button');
    btn.type='button';btn.className='map-cell';btn.dataset.cell=String(i);
    btn.tabIndex=i===65?0:-1;
    btn.addEventListener('click',()=>handle(i));
    btn.addEventListener('keydown',e=>{
      const offsets:Record<string,number>={ArrowLeft:-1,ArrowRight:1,ArrowUp:-cols,ArrowDown:cols};
      const next=offsets[e.key];
      if(next===undefined)return;
      e.preventDefault();
      const neighbor=buttons[Math.max(0,Math.min(rows*cols-1,i+next))]!;
      btn.tabIndex=-1;neighbor.tabIndex=0;neighbor.focus();
    });
    map.append(btn);buttons.push(btn);
  }
  function update(options:MapOptions,sites:readonly number[]=[],moving:number|null=null) {
    for(let i=0;i<buttons.length;i++){
      const b=buttons[i]!,n=options.values?.[i];
      const selected=i===options.active,site=sites.includes(i),row=Math.floor(i/cols)+1,col=i%cols+1;
      b.classList.toggle('selected',selected);b.classList.toggle('sensor',site);b.classList.toggle('moving',i===moving);
      b.classList.toggle('gap',!!options.values&&!Number.isFinite(n));
      b.style.setProperty('--cell',Number.isFinite(n)?heat(n!,options.palette??'water',options.range?.[0]??0,options.range?.[1]??1,options.uniform ? .29 : .65):'transparent');
      b.setAttribute('aria-pressed',String(site||selected));
      b.setAttribute('aria-label',`Cell ${row}, ${col}${site?', sensor':''}${selected?', selected':''}`);
      b.title=`Row ${row}, column ${col}${site?' · sensor':''}`;
      if(selected)b.tabIndex=0;
      else if(document.activeElement!==b)b.tabIndex=-1;
    }
  }
  return {root,update};
}

export function trend(canvas:HTMLCanvasElement,tracks:readonly {values:readonly number[];colour:string;min:number;max:number}[]) {
  const c=canvas.getContext('2d')!,w=canvas.width,h=canvas.height;
  c.clearRect(0,0,w,h);
  c.strokeStyle='#d9d4c2';c.lineWidth=1;
  for(let n=0;n<4;n++){
    const y=7+n*(h-15)/3;
    c.beginPath();c.moveTo(6,y);c.lineTo(w-7,y);c.stroke();
  }
  for(const track of tracks){
    c.strokeStyle=track.colour;c.lineWidth=2.6;c.lineJoin='round';
    c.beginPath();let started=false;
    for(const [i,n] of track.values.entries()){
      if(!Number.isFinite(n)){started=false;continue;}
      const x=7+(w-15)*i/Math.max(1,track.values.length-1);
      const y=h-8-clamp((n-track.min)/(track.max-track.min))*(h-15);
      if(started)c.lineTo(x,y);else{c.moveTo(x,y);started=true;}
    }
    c.stroke();
  }
}

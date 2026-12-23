import type { Grid } from '../model/index.js';
import type { Terrain } from '../model/data.js';
import { northExposure } from '../model/grid.js';
import { clamp } from '../model/data.js';
import { icon } from './icons.js';

type MapOptions={values?:ArrayLike<number>;range?:readonly [number,number];palette?:string;active?:number;uniform?:boolean;terrain?:boolean};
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
type ContourLabel={x:number;y:number;metres:number};
export type Relief={surface:HTMLCanvasElement; contours:HTMLCanvasElement; labels:ContourLabel[]};
const rgba=(rgb:number[],out:Uint8ClampedArray,index:number)=>{
  out[index]=rgb[0]!;out[index+1]=rgb[1]!;out[index+2]=rgb[2]!;out[index+3]=255;
};
export function makeRelief(terrain:Terrain):Relief{
  const surface=document.createElement('canvas'),s=384;
  surface.width=s;surface.height=s;
  const [rows,cols]=terrain.grid.shape_rows_cols;
  const ctx=surface.getContext('2d')!,out=ctx.createImageData(s,s);
  const alt=Float32Array.from(terrain.elevation_m,n=>n??NaN);
  const exposure=Float32Array.from(terrain.slope_deg,(n,i)=>northExposure(n,terrain.aspect_deg[i]??null));
  const elevation=(x:number,y:number)=>bilinear(alt,x*cols-.5,y*rows-.5,rows,cols,550);
  for(let y=0;y<s;y++)for(let x=0;x<s;x++){
    const u=(x+.5)/s,v=(y+.5)/s,z=elevation(u,v);
    const se=elevation(u+.25/cols,v+.25/rows),nw=elevation(u-.25/cols,v-.25/rows);
    const aspect=bilinear(exposure,u*cols-.5,v*rows-.5,rows,cols,0);
    const hill=clamp(.99+(se-nw)*.0039,.74,1.27);
    const colour=mix('#738366','#cbb598',clamp((z-180)/1440));
    rgba(relight(colour,hill,aspect),out.data,(y*s+x)*4);
  }
  ctx.putImageData(out,0,0);
  const contours=document.createElement('canvas'), pixels=576, steps=96;
  contours.width=pixels;contours.height=pixels;
  const lines=contours.getContext('2d')!;
  const bed=Array.from({length:steps+1},(_,y)=>Float32Array.from({length:steps+1},(_,x)=>elevation(x/steps,y/steps)));
  const labels:ContourLabel[]=[];
  const corners=[[0,0],[1,0],[1,1],[0,1]] as const;
  const levels=[200,400,600,800,1000,1200,1400,1600];
  const targets:Record<number,readonly [number,number]>={400:[.36,.50],800:[.67,.59],1200:[.82,.31],1600:[.49,.20]};
  for(const z of levels){
    const target=targets[z];
    let best:ContourLabel|null=null, nearest=Infinity;
    lines.strokeStyle=target?'#28372b96':'#28372b53';
    lines.lineWidth=target?1.38:.76;
    lines.beginPath();
    for(let y=0;y<steps;y++)for(let x=0;x<steps;x++){
      const values=corners.map(([dx,dy])=>bed[y+dy]![x+dx]!);
      const points:[number,number][]=[];
      for(let edge=0;edge<4;edge++){
        const next=(edge+1)%4,left=values[edge]!,right=values[next]!;
        if((left<z)===(right<z))continue;
        const t=(z-left)/(right-left),p=corners[edge]!,q=corners[next]!;
        points.push([(x+average(p[0],q[0],t))/steps,(y+average(p[1],q[1],t))/steps]);
      }
      for(let i=0;i<points.length;i+=2){
        const p=points[i]!,q=points[i+1]!;
        lines.moveTo(p[0]*pixels,p[1]*pixels);lines.lineTo(q[0]*pixels,q[1]*pixels);
        if(!target)continue;
        const cx=(p[0]+q[0])*.5,cy=(p[1]+q[1])*.5;
        const cost=Math.hypot(cx-target[0],cy-target[1]);
        if(cx>.13&&cx<.88&&cy>.13&&cy<.89&&cost<nearest&&labels.every(a=>Math.hypot(a.x-cx,a.y-cy)>.19)){
          best={x:cx,y:cy,metres:z};nearest=cost;
        }
      }
    }
    lines.stroke();
    if(best)labels.push(best);
  }
  return {surface,contours,labels};
}
export function measures(grid:Grid){
  const [west,south,east,north]=grid.bounds;
  const mid=(south+north)*.5;
  const width=111.32*(east-west)*Math.cos(mid*Math.PI/180),height=111.2*(north-south);
  return {width,height,caption:`${Math.abs(mid).toFixed(2)}° S  /  ${((west+east)/2).toFixed(2)}° E`};
}
export function legendStops(min:number,max:number) {
  const decimals=(max-min)<=2?2:1;
  return Array.from({length:5},(_,i)=>+average(min,max,i/4).toFixed(decimals));
}

export function printMap(c:CanvasRenderingContext2D,relief:Relief,grid:Grid,left:number,top:number,w:number,h:number,
  options:MapOptions,sites:readonly number[]) {
  const [rows,cols]=grid.shape_rows_cols;
  c.drawImage(relief.surface,left,top,w,h);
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
  }
  c.drawImage(relief.contours,left,top,w,h);
  c.font='17px system-ui';c.textAlign='center';c.textBaseline='middle';
  for(const point of relief.labels){
    const x=left+point.x*w,y=top+point.y*h,text=point.metres+' m';
    const width=c.measureText(text).width+11;
    c.fillStyle='#f3e8cded';c.fillRect(x-width/2,y-12,width,24);
    c.fillStyle='#293a2d';c.fillText(text,x,y);
  }
  c.textAlign='left';c.textBaseline='alphabetic';
  for(const i of sites){
      const x=left+(i%cols)*width,y=top+Math.floor(i/cols)*height;
      c.fillStyle='#202e26';c.beginPath();c.arc(x+width/2,y+height/2,Math.max(3,width*.23),0,Math.PI*2);c.fill();
      c.strokeStyle='#fff0c8';c.lineWidth=1.5;c.stroke();
      c.fillStyle='#f3e7c2';c.beginPath();c.arc(x+width/2,y+height/2,Math.max(1.2,width*.07),0,Math.PI*2);c.fill();
  }
  const span=w*5/measures(grid).width,sx=left+w-span-13,sy=top+h-21;
  c.fillStyle='#28372bec';c.fillRect(sx-8,sy-22,span+16,31);
  c.fillStyle='#fff0c8';c.font='15px system-ui';c.fillText('5 km',sx+span*.40-5,sy-7);
  c.fillRect(sx,sy,span,2);c.fillRect(sx,sy-4,2,6);c.fillRect(sx+span-2,sy-4,2,6);
}

export function mapView(grid:Grid,relief:Relief,handle:(cell:number)=>void,label:string) {
  const root=document.createElement('div'), map=document.createElement('div'), base=document.createElement('canvas');
  const id=document.createElement('span'), north=document.createElement('span'), scale=document.createElement('span');
  const geo=measures(grid);
  id.className='map-coordinates';id.textContent=geo.caption;
  north.className='north';north.innerHTML=icon('north')+' N';
  scale.className='map-scale';scale.textContent='5 km';
  root.className='map-frame';map.className='terrain-grid';map.setAttribute('role','group');map.setAttribute('aria-label',label);
  root.style.setProperty('--map-aspect',String(geo.width/geo.height));
  scale.style.setProperty('--scale-span',`${500/geo.width}%`);
  base.className='terrain-base';base.width=relief.surface.width;base.height=relief.surface.height;
  base.getContext('2d')!.drawImage(relief.surface,0,0);
  const contour=document.createElement('canvas'),notes=document.createElement('div');
  contour.className='terrain-lines';contour.width=relief.contours.width;contour.height=relief.contours.height;
  contour.getContext('2d')!.drawImage(relief.contours,0,0);
  notes.className='contour-labels';notes.setAttribute('aria-hidden','true');
  for(const p of relief.labels){
    const label=document.createElement('span');
    label.textContent=p.metres+' m';
    label.style.left=p.x*100+'%';label.style.top=p.y*100+'%';
    notes.append(label);
  }
  root.append(base,map,contour,notes,id,north,scale);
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
    root.classList.toggle('without-terrain',options.terrain===false);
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

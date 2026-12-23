import type { Frame } from '../model/index.js';
import { clamp } from '../model/data.js';
import { randomSource } from '../model/random.js';
import { copy, showDate, species, title } from './copy.js';

const artBase=new URL('./art/',document.baseURI);
function image(name:string) {
  const img=new Image();
  img.src=new URL(name+'.webp',artBase).href;
  return img;
}
const plate=image('jonkershoek');
const portraits:(HTMLImageElement|undefined)[]=[];
export const artReady=plate.decode().catch(()=>undefined);

type Plant = {x:number;y:number;size:number;type:number;jitter:number;cell:number;whorl:number;directions:number[]};
const rng=randomSource(5791);
const plants:Plant[]=[];
for(let n=0;n<61;n++){
  const x=rng(),level=rng(), type=n%6===0?0:n%5===0?1:n%3===0?2:3;
  const y=.70+.32*level+(x<.3?.025:0);
  plants.push({x,y,type,size:(.024+.072*level**1.25)*(.64+.76*rng()),jitter:rng(),cell:60+Math.min(83,Math.floor(x*12)+12*Math.floor(level*7)),
    whorl:Math.floor(4+rng()*4),directions:Array.from({length:12},()=>rng())});
}
plants.push({x:.76,y:1.04,type:0,size:.31,jitter:.24,cell:97,whorl:6,directions:[.32,.81,.56,.14,.95,.25,.49]},
  {x:.91,y:1.04,type:2,size:.255,jitter:.71,cell:110,whorl:6,directions:[.49,.21,.76,.10,.9,.13,.61]},
  {x:.6,y:1.051,type:1,size:.22,jitter:.47,cell:102,whorl:6,directions:[.6,.16,.91,.35,.72,.24,.52]});
plants.sort((a,b)=>a.y-b.y);

const green=['#788851','#87925a','#9a9d60','#6e804d','#a29d65'];
const dry=['#8c8052','#a9995e','#b1a16c','#787447','#a69159'];
const stems=['#5e6440','#787749','#858451','#626843','#8c824a'];
const wetLeaves=['#76885d','#849564','#899769','#617951','#91a06b'];
const buds=['#b17573','#d39384','#b67a79','#d8a198','#a4686c'];
const petals=['#b26f72','#d39490','#dfaaa0','#e3b2a1','#c08583','#edc4ac'];
const seeds=Array.from({length:44},()=>({x:rng(),y:rng(),speed:rng(),size:rng()}));
const blend=(a:number,b:number,f:number)=>a+(b-a)*f;
const monthFor=(date:string)=>Number(date.slice(5,7));
const isImage=(img:HTMLImageElement|undefined):img is HTMLImageElement=>!!img?.naturalWidth;

function stem(c:CanvasRenderingContext2D,x:number,y:number,weight:number,colour:string) {
  c.beginPath();c.moveTo(0,0);c.quadraticCurveTo(x*.46,y*.64,x,y);c.strokeStyle=colour;c.lineWidth=weight;c.stroke();
}
function leaf(c:CanvasRenderingContext2D,x:number,y:number,length:number,width:number,angle:number,shade:string,vein:boolean) {
  const dx=Math.cos(angle)*length, dy=Math.sin(angle)*length, ax=-dy*width/length,ay=dx*width/length;
  c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+dx*.42+ax,y+dy*.42+ay,x+dx,y+dy);
  c.quadraticCurveTo(x+dx*.39-ax,y+dy*.39-ay,x,y);c.fillStyle=shade;c.fill();
  if(vein){c.strokeStyle='#c9bf8660';c.lineWidth=.48;c.beginPath();c.moveTo(x,y);c.quadraticCurveTo(x+dx*.5+ax*.10,y+dy*.5+ay*.10,x+dx*.93,y+dy*.93);c.stroke();}
}
function sugarbush(c:CanvasRenderingContext2D,x:number,y:number,s:number,open:number,seedHead:boolean,phase:number) {
  c.save();
  c.translate(x,y);
  c.rotate(phase*.28);
  c.scale(s,s);
  const a=.27+open*.64;
  c.fillStyle=seedHead?'#79664c':'#755749';
  c.beginPath();c.ellipse(0,-2,a*13,8,0,0,Math.PI*2);c.fill();
  for(let ring=0;ring<2;ring++)for(let n=0;n<9;n++){
    const r=(n-4)/4,len=(17+ring*3)*(1-Math.abs(r)*.19);
    const shade=seedHead?dry[(n+ring)%dry.length]!:petals[(n+ring)%petals.length]!;
    leaf(c,r*3.1,-.4-ring*2,len,3.8,Math.PI*(-.5+r*a*(ring?.40:.33)),shade,ring===1);
  }
  if(open>.23&&!seedHead){
    const sw=a*10;
    c.fillStyle='#dbc393';c.beginPath();c.ellipse(0,-12,sw,4+open*2,0,0,Math.PI*2);c.fill();
    c.fillStyle='#f0dbad';
    for(let n=0;n<31;n++){
      const t=n*2.39996,r=Math.sqrt(n/32);
      c.fillRect(Math.cos(t)*r*sw,-12+Math.sin(t)*r*4.8,1.1,1.05);
    }
  }
  c.restore();
}
function renderPlant(c:CanvasRenderingContext2D,p:Plant,x:number,y:number,h:number,day:number,growth:number,drying:number,wind:number,t:number,details:boolean) {
  if(h<3)return;
  const shift=Math.sin(t*.96+p.jitter*11)+.34*Math.sin(t*1.77+p.x*25);
  const monthCycle=day/365.2425;
  const summer=Math.cos((monthCycle-.06)*Math.PI*2);
  const peak=p.type===0?326:p.type===1?258:222;
  const seasonalBloom=(.5+.5*Math.cos((day-peak-(p.jitter-.5)*68)*Math.PI*2/365.2425))**3.8;
  const renewed=(.5+.5*Math.cos((day-(190+p.jitter*66))*Math.PI*2/365.2425));
  const flower=clamp(seasonalBloom*(.72+growth*.48));
  const height=h*(.57+growth*.39+renewed*.10);
  const palette=drying>.57||summer>.74?dry:renewed>.69?wetLeaves:green;
  c.save();c.translate(x,y);
  c.rotate(shift*wind*(p.type>=2?.082:.045));
  c.lineCap='round';
  const branches=p.type>=2?p.whorl+2:p.whorl;
  for(let n=0;n<branches;n++){
    const r=p.directions[n%p.directions.length]??.4;
    const stage=clamp(growth*1.45+n*.082-.16);
    const ny=-height*(.45+r*.55)*(.42+.58*stage);
    const spread=p.type===0?.73:p.type===1?.59:1.04;
    const nx=(n-(branches-1)/2)/branches*height*spread+shift*wind*h*(r-.5)*.11;
    stem(c,nx,ny,Math.max(.58,h*(p.type===0?.019:.010)),stems[(n+p.type)%stems.length]!);
    const leafCount=p.type===0?5:p.type===1?8:4;
    for(let i=1;i<=leafCount;i++){
      const q=(i/(leafCount+1))*(.74+.26*stage);
      const ox=nx*q*(.72+.28*q),oy=ny*q, side=(i+n)%2?1:-1;
      const gust=shift*.14*wind*Math.sin(i*1.5+n);
      const shade=palette[(i+n)%palette.length]!;
      if(p.type<=1){
        const len=h*(p.type===0?.22:.14)*(.43+.48*stage)*(1-q*.22);
        if(len>.3)leaf(c,ox,oy,len,p.type===0?len*.17:len*.055,-Math.PI/2+side*(.66+r*.49)+gust,shade,details&&p.type===0);
        if(p.type===1&&q>.34&&flower>.23&&details){
          c.fillStyle=buds[(i+n)%buds.length]!;
          c.beginPath();c.ellipse(ox+side*h*.021,oy+h*.007,h*.008,h*(.012+flower*.021),side*.37+gust,0,Math.PI*2);c.fill();
        }
      } else if(p.type===2) {
        const len=h*.134*(.68+q*.4);
        for(let l=-1;l<=1;l+=2)for(let k=0;k<(details?3:2);k++){
          leaf(c,ox,oy,len*(.90+k*.12),.5,l*(.4+k*.35)+gust-Math.PI/2,shade,false);
        }
      }
    }
    if(p.type===0&&n%2===0&&h>18){
      const size=h*(.0038+r*.0022)*(.56+stage*.50);
      if(flower>.13||seasonalBloom<.07)sugarbush(c,nx,ny+1,size,flower,seasonalBloom<.07,shift*.7+r-.5);
    }
    if(p.type>=2&&(drying>.42||renewed>.6)&&n%3!==0){
      const head=h*(p.type===2?.014:.011);
      c.fillStyle=drying>.52?'#b59d64':'#888452';
      c.beginPath();c.ellipse(nx,ny-head*.55,head*.7,head*1.55,nx/h,0,Math.PI*2);c.fill();
    }
  }
  c.restore();
}

function cover(c:CanvasRenderingContext2D,img:HTMLImageElement,w:number,h:number,zoom=1,aim=.56) {
  const scale=Math.max(w/img.width,h/img.height)*zoom, iw=img.width*scale,ih=img.height*scale;
  c.drawImage(img,(w-iw)*aim,(h-ih)*.52,iw,ih);
}
const finite=(x:number|undefined,fallback:number)=>x!==undefined&&Number.isFinite(x)?x:fallback;
function grade(c:CanvasRenderingContext2D,w:number,h:number,day:number,rain:number,time:number,low:boolean) {
  const winter=.5-.5*Math.cos((day-20)*Math.PI*2/365.2425);
  c.fillStyle=`rgba(79,116,132,${winter*.17+Math.min(.15,rain*.011)})`;c.fillRect(0,0,w,h);
  c.fillStyle=`rgba(174,122,55,${(1-winter)*.13})`;c.fillRect(0,0,w,h);
  if(low)return;
  const mist=c.createRadialGradient(w*(.43+.06*Math.sin(time*.06)),h*.54,0,w*.48,h*.56,w*.43);
  mist.addColorStop(0,`rgba(218,228,215,${.038+winter*.09})`);
  mist.addColorStop(1,'rgba(215,225,222,0)');c.fillStyle=mist;c.fillRect(0,h*.23,w,h*.58);
  const shadeX=w*(.62+.19*Math.sin(time*.039)),shadeY=h*.33;
  const shade=c.createRadialGradient(shadeX,shadeY,0,shadeX,shadeY,w*.35);
  shade.addColorStop(0,'#1c342526');shade.addColorStop(1,'#1c342500');
  c.fillStyle=shade;c.fillRect(0,h*.09,w,h*.57);
  const halo=c.createRadialGradient(w*.85,h*.22,0,w*.85,h*.22,w*.47);
  halo.addColorStop(0,`rgba(248,221,160,${.05+.035*Math.sin(time*.13)})`);halo.addColorStop(1,'#e1cf9d00');
  c.fillStyle=halo;c.fillRect(0,0,w,h*.72);
}
function atmosphere(c:CanvasRenderingContext2D,w:number,h:number,time:number,low:boolean,rain:number,wind:number) {
  c.lineWidth=.8;
  const qty=low?13:44;
  if(rain>=.5){
    c.strokeStyle=`rgba(204,222,217,${Math.min(.25,rain*.015+.06)})`;
    c.beginPath();
    for(let i=0;i<qty;i++){
      const p=seeds[i]!;
      const sy=(p.y+time*(.54+p.speed*.34))%1;
      const x=((p.x+time*(.017+wind*.018))%1)*w;
      c.moveTo(x,sy*h);c.lineTo(x-(3+wind*8),sy*h-(4+p.size*15));
    }
    c.stroke();
  } else if(!low) {
    c.fillStyle='#e7d6a36e';
    for(let i=0;i<14;i++){
      const p=seeds[i]!;
      const x=(p.x+time*(.008+p.speed*.009))%1;
      const y=.46+.47*p.y+Math.sin(time*.65+i)*.021;
      c.fillRect(x*w,y*h,.6+p.size*1.6,.6+p.size*1.6);
    }
  }
}
function painting(c:CanvasRenderingContext2D,w:number,h:number,date:string,frame:Frame|null,time:number,low:boolean,lens:number|null,amounts?:Float32Array) {
  const day=(Date.parse(date+'T00:00:00Z')-Date.UTC(Number(date.slice(0,4)),0,1))/86_400_000+1;
  const rain=frame?.environment.forcingPrecipitationMm??0;
  const demand=frame?.environment.forcingVpdKpa??.75;
  const wind=clamp((frame?.environment.windMPerSecond??3)*.10);
  c.fillStyle='#29352c';c.fillRect(0,0,w,h);
  if(isImage(plate))cover(c,plate,w,h,lens===null?1:1.16,w<h?.65:.52);
  grade(c,w,h,day,rain,time,low);
  if(lens===null){
    const ground=c.createLinearGradient(0,h*.67,0,h);
    ground.addColorStop(0,'#2a342500');ground.addColorStop(1,'#222b239f');c.fillStyle=ground;c.fillRect(0,h*.67,w,h*.33);
    const span=Math.max(w,h*1.18), shift=(span-w)*.58;
    for(const [i,p] of plants.entries()){
      if(low&&i%2===1&&p.y<.98)continue;
      const x=span*p.x-shift,y=h*p.y;
      const height=h*p.size*(w<h?1.13:1);
      const growth=amounts?.[p.cell]??finite(frame?.growthPotential[p.cell],.47);
      const drying=clamp((1-finite(frame?.moisture[p.cell],.5))*.74+demand*.16);
      renderPlant(c,p,x,y,height,day,growth,drying,wind,time,height>=27);
    }
  } else {
    const veil=c.createRadialGradient(w*.69,h*.50,0,w*.69,h*.55,w*.70);
    veil.addColorStop(0,'#28382a45');veil.addColorStop(1,'#151e17b5');c.fillStyle=veil;c.fillRect(0,0,w,h);
    const growth=amounts?.[97]??.52;
    const specimen=portraits[lens],size=Math.min(h*.66,w*.54)*(.87+growth*.24);
    const x=w*(w<h?.58:.76), y=h*(w<h?.99:.96);
    const footing=c.createRadialGradient(x,y,0,x,y,size*.53);
    footing.addColorStop(0,'#1a251cdc');footing.addColorStop(1,'#18231800');
    c.save();c.translate(x,y);c.scale(1,.21);c.translate(-x,-y);
    c.fillStyle=footing;c.fillRect(x-size*.6,y-size*.6,size*1.2,size*1.2);c.restore();
    if(isImage(specimen)){
      const sway=Math.sin(time*.83)*wind*.027;
      const aspect=specimen.naturalWidth/specimen.naturalHeight;
      c.save();c.translate(x+size*.03,y);c.rotate(sway);
      c.globalAlpha=.91;
      c.drawImage(specimen,-size*aspect*.53,-size,size*aspect,size);
      c.restore();
    }
    const p:Plant={...plants[plants.length-1]!,jitter:.28,type:lens,whorl:8};
    renderPlant(c,p,x-size*.08,y,size*.57,day,amounts?.[p.cell]??.52,clamp(demand*.32+.31),wind,time,true);
  }
  atmosphere(c,w,h,time,low,rain,wind);
}

export function createLandscape(canvas:HTMLCanvasElement) {
  const c=canvas.getContext('2d',{alpha:false});
  if(!c)throw new Error('Canvas 2D unavailable');
  let date='2024-10-18',frame:Frame|null=null,elapsed=0,previous=0,w=1,h=1,dpr=1;
  let active=true, reduced=false, visible=true,lens:number|null=null,dirty=true;
  const growth=new Float32Array(144).fill(.45),target=growth.slice();
  let tick=0,rendered=0;
  function paint() {
    c!.setTransform(dpr,0,0,dpr,0,0);
    painting(c!,w,h,date,frame,elapsed,reduced,lens,growth);
    rendered++;
  }
  function size() {
    const rect=canvas.getBoundingClientRect();
    if(rect.width<1||rect.height<1)return;
    w=rect.width;h=rect.height;
    dpr=Math.min(devicePixelRatio||1,reduced?1:1.6,Math.sqrt(2_900_000/(w*h)));
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);dirty=true;
  }
  new ResizeObserver(size).observe(canvas);
  void artReady.then(()=>{dirty=true;});
  function loop(now:number){
    requestAnimationFrame(loop);
    if(document.hidden||!visible){previous=now;return;}
    if(!dirty&&(!active||now-tick<(reduced?71:31)))return;
    const dt=Math.min(.09,previous?((now-previous)/1000):.032);
    previous=now;tick=now;
    if(active)elapsed+=dt;
    for(let i=0;i<growth.length;i++)growth[i]=active?blend(growth[i]!,target[i]!,Math.min(1,dt*34/(frame?.responseDays[i]??16))):target[i]!;
    paint();dirty=false;
  }
  requestAnimationFrame(loop);
  return {
    update(next:Frame) {
      date=next.date;
      if(!frame)growth.set(next.growthPotential);
      frame=next;
      for(let i=0;i<target.length;i++)target[i]=clamp(frame.growthPotential[i]!*.80+.17+
        frame.seasonFactor*.06+finite(frame.vegetationCover[i],.45)*.11+
        finite(frame.ndvi[i],.45)*.09-(frame.environment.forcingVpdKpa??.7)*.029);
      dirty=true;
    },
    configure(options:{active:boolean;low:boolean;visible:boolean;lens:number|null}) {
      if(reduced!==options.low){reduced=options.low;size();}
      active=options.active;visible=options.visible;lens=options.lens;dirty=true;
      if(lens!==null&&!portraits[lens]){
        const img=image(species[lens]!.asset);
        portraits[lens]=img;
        void img.decode().then(()=>{dirty=true;}).catch(()=>undefined);
      }
    },
    get renderCount(){return rendered;},
    async postcard() {
      await artReady;
      if(lens!==null)await portraits[lens]?.decode().catch(()=>undefined);
      const out=document.createElement('canvas');
      out.width=2400;out.height=1500;
      const ctx=out.getContext('2d')!;
      painting(ctx,2400,1500,date,frame,elapsed,false,lens,growth);
      const tint=ctx.createLinearGradient(0,950,0,1500);
      tint.addColorStop(0,'#1b281b00');tint.addColorStop(1,'#142018e6');
      ctx.fillStyle=tint;ctx.fillRect(0,950,2400,550);
      ctx.strokeStyle='#fff9db77';ctx.lineWidth=2;ctx.strokeRect(45,45,2310,1410);
      ctx.fillStyle='#f5ecd9';ctx.font='90px Georgia';ctx.fillText(title,115,1300);
      ctx.font='25px system-ui';ctx.fillText(`JONKERSHOEK   /   ${showDate(date).toUpperCase()}   /   ${copy.plate.toUpperCase()}`,120,1375);
      return out;
    },
  };
}

export function bloomCaption(date:string) {
  const m=monthFor(date);
  if(m>=9&&m<=11)return 'Spring growth · emerging shoots and flowers';
  if(m===12||m<3)return 'Summer hold · evergreen leaves and drying stems';
  if(m<6)return 'Autumn transition · cooler days and persistent seed heads';
  return 'Winter renewal · cool air and fresh growth';
}

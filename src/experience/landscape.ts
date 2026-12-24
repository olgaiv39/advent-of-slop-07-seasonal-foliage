import type { Frame } from '../model/index.js';
import { clamp } from '../model/data.js';
import { randomSource } from '../model/random.js';
import { copy, scenarioNames, showDate, species, title } from './copy.js';
import { compactLandscape, landscapeDesktop, landscapeSource } from './landscape-art.js';
import { seasonalPalette } from './phenology.js';
import { attachAtlas, paintBotany } from './botany.js';

const artBase=new URL('./art/',document.baseURI);
function image(name:string) {
  const img=new Image();
  img.src=new URL(name+'.webp',artBase).href;
  return img;
}
function loadPlate(path:string) {
  const img=new Image();
  img.src=new URL(path,document.baseURI).href;
  return img;
}
let plate=loadPlate(landscapeSource());
let desktopExport:HTMLImageElement|undefined;
const portraits:(HTMLImageElement|undefined)[]=[];
const parts=image('botanical-parts');
let grades:CanvasImageSource[]=[];
const atlasReady=parts.decode().then(()=>{grades=attachAtlas(parts);}).catch(()=>undefined);
const rng=randomSource(5791);
const seeds=Array.from({length:44},()=>({x:rng(),y:rng(),speed:rng(),size:rng()}));
const blend=(a:number,b:number,f:number)=>a+(b-a)*f;
const monthFor=(date:string)=>Number(date.slice(5,7));
const isImage=(img:HTMLImageElement|undefined):img is HTMLImageElement=>!!img?.naturalWidth;

function cover(c:CanvasRenderingContext2D,img:HTMLImageElement,w:number,h:number,aim=.56) {
  const scale=Math.max(w/img.width,h/img.height),width=img.width*scale,height=img.height*scale;
  const left=(w-width)*aim,top=(h-height)*.52;
  c.drawImage(img,left,top,width,height);
  return {left,top,width,height};
}
const finite=(x:number|undefined,fallback:number)=>x!==undefined&&Number.isFinite(x)?x:fallback;
function grade(c:CanvasRenderingContext2D,w:number,h:number,day:number,rain:number,time:number,low:boolean) {
  const {winter,summer}=seasonalPalette(day);
  c.fillStyle=`rgba(69,105,124,${winter*.095+Math.min(.075,rain*.008)})`;
  c.fillRect(0,0,w,h);
  const groundLight=c.createLinearGradient(0,h*.38,w*.22,h);
  groundLight.addColorStop(0,'rgba(182,140,64,0)');
  groundLight.addColorStop(1,`rgba(172,134,59,${summer*.11})`);
  c.fillStyle=groundLight;c.fillRect(0,h*.38,w,h*.62);
  if(low)return;
  // A low ribbon of diffuse light follows the already illustrated valley haze.
  c.save();
  c.translate(w*.47,h*.51);
  c.scale(1,.17);
  const radius=w*.24;
  const drift=w*.02*Math.sin(time*.052);
  const mist=c.createRadialGradient(drift,0,0,drift,0,radius);
  mist.addColorStop(0,`rgba(193,211,217,${winter*.07+Math.min(.035,rain*.004)})`);
  mist.addColorStop(1,'rgba(193,211,217,0)');
  c.fillStyle=mist;c.fillRect(drift-radius,-radius,2*radius,2*radius);
  c.restore();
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
function painting(c:CanvasRenderingContext2D,w:number,h:number,date:string,frame:Frame|null,time:number,low:boolean,lens:number|null,amounts?:Float32Array,background=plate) {
  const day=(Date.parse(date+'T00:00:00Z')-Date.UTC(Number(date.slice(0,4)),0,1))/86_400_000+1;
  const rain=frame?.environment.forcingPrecipitationMm??0;
  const wind=clamp((frame?.environment.windMPerSecond??3)*.10);
  c.fillStyle='#29352c';c.fillRect(0,0,w,h);
  const ground=isImage(background)?cover(c,background,w,h,w<h?.52:.50):{left:0,top:0,width:w,height:h};
  grade(c,w,h,day,rain,time,low);
  const specimen=lens===null?undefined:portraits[lens];
  const size=Math.min(h*.70,w*(w<h?.61:.52));
  const x=w*(w<h?.61:.755),y=h*(w<h?.925:.942);
  const aspect=isImage(specimen)?specimen.naturalWidth/specimen.naturalHeight:.5;
  paintBotany(c,ground,w,h,day,frame,amounts,wind,time,low,
    grades,lens===null?undefined:{x,root:y,width:size*aspect,height:size});
  if(lens!==null){
    const veil=c.createRadialGradient(x,h*.55,0,x,h*.55,w*.68);
    veil.addColorStop(0,'#2c3b3033');veil.addColorStop(1,'#151e176e');
    c.fillStyle=veil;c.fillRect(0,0,w,h);
    if(isImage(specimen)){
      const footing=c.createRadialGradient(x,y,0,x,y,size*.32);
      footing.addColorStop(0,'#182115ac');footing.addColorStop(1,'#18231800');
      c.save();c.translate(x,y);c.scale(1,.17);c.translate(-x,-y);
      c.fillStyle=footing;c.fillRect(x-size*.32,y-size*.32,size*.64,size*.64);c.restore();
      c.save();c.translate(x,y);c.rotate(Math.sin(time*.83)*wind*.019);
      c.drawImage(specimen,-size*aspect*.49,-size,size*aspect,size);
      c.restore();
    }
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
  void atlasReady.then(()=>{dirty=true;});
  void plate.decode().then(()=>{dirty=true;}).catch(()=>undefined);
  compactLandscape.addEventListener('change',()=>{
    const source=landscapeSource();
    const next=loadPlate(source);
    void next.decode().then(()=>{
      if(landscapeSource()===source){plate=next;dirty=true;}
    }).catch(()=>undefined);
  });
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
      await atlasReady;
      const background=compactLandscape.matches?(desktopExport??=loadPlate(landscapeDesktop)):plate;
      await background.decode().catch(()=>undefined);
      if(lens!==null)await portraits[lens]?.decode().catch(()=>undefined);
      const out=document.createElement('canvas');
      out.width=2400;out.height=1500;
      const ctx=out.getContext('2d')!;
      painting(ctx,2400,1500,date,frame,elapsed,false,lens,growth,isImage(background)?background:plate);
      const tint=ctx.createLinearGradient(0,950,0,1500);
      tint.addColorStop(0,'#1b281b00');tint.addColorStop(1,'#142018e6');
      ctx.fillStyle=tint;ctx.fillRect(0,950,2400,550);
      ctx.strokeStyle='#fff9db77';ctx.lineWidth=2;ctx.strokeRect(45,45,2310,1410);
      ctx.fillStyle='#f5ecd9';ctx.font='90px Georgia';ctx.fillText(title,115,1300);
      ctx.font='25px system-ui';ctx.fillText(`JONKERSHOEK   /   ${showDate(date).toUpperCase()}   /   ${scenarioNames[frame?.scenario??'historical'].toUpperCase()}`,120,1375);
      ctx.font='20px system-ui';ctx.fillText(copy.plate.toUpperCase(),120,1417);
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

import { seasonalGrowth, seasonalPalette } from './phenology.js';
import type { Frame } from '../model/index.js';
import { clamp } from '../model/data.js';
import { randomSource } from '../model/random.js';

export type Ground = {left:number;top:number;width:number;height:number};
type Shoot={spread:number;reach:number;bend:number;birth:number;tilt:number;leaves:number[]};
type Plant={x:number;y:number;size:number;type:number;phase:number;lean:number;cell:number;shoots:Shoot[]};
const rng=randomSource(5791);
const plants:Plant[]=[];
function add(x:number,y:number,size:number,type:number){
  const count=type===0?4+Math.floor(rng()*3):5+Math.floor(rng()*4);
  const shoots=Array.from({length:count},(_,n)=>({
    spread:(n/(count-1)-.5)*(.76+.26*rng()),reach:.48+.52*rng(),
    bend:(rng()-.5)*.4,birth:rng()*.52,tilt:rng(),
    leaves:Array.from({length:type===0?6:5},()=>rng()),
  }));
  plants.push({x,y,size,type,phase:rng(),lean:(rng()-.5)*.37,
    cell:51+Math.min(92,Math.floor(x*12)+12*Math.floor(clamp((y-.61)/.34)*6)),shoots});
}
// Illustrative colonies use image coordinates so they survive viewport crops.
// Tall restios cluster toward the lower ground in the centre of the composition.
const patches=[
  [.08,.87,.14,.12,16,2],[.19,.79,.085,.065,10,1],[.38,.85,.155,.095,19,2],
  [.54,.83,.09,.055,9,1],[.66,.91,.136,.096,14,0],[.85,.85,.12,.07,19,2],
  [.96,.90,.11,.08,16,1],[.31,.924,.095,.07,12,2],[.57,.913,.12,.063,14,2],
  [.47,.76,.16,.085,18,1],[.19,.864,.12,.065,17,2],[.79,.815,.11,.068,12,0],
] as const;
for(const [x,y,dx,dy,count,type] of patches)for(let i=0;i<count;i++){
  const u=(rng()+rng()-1),v=(rng()+rng()-1),yy=y+v*dy;
  add(clamp(x+u*dx,.012,.992),yy,(.023+.099*clamp((yy-.72)/.25)**1.7)*(.48+rng()*.63),i%4===0?(type+1)%3:type);
}
add(.764,.841,.235,0);
add(.603,.825,.183,1);
add(.889,.872,.183,2);
add(.491,.868,.149,2);
add(.821,.977,.149,2);
add(.287,.894,.144,0);
add(.659,.864,.156,2);
add(.922,.886,.176,0);
// Distinct clumps root in openings between the foreground rock surfaces.
add(.637,.817,.155,1);
add(.681,.862,.143,1);
add(.564,.877,.132,1);
add(.576,.887,.152,2);
add(.715,.916,.161,0);
add(.721,.905,.115,1);
add(.334,.884,.105,2);
add(.357,.897,.083,1);
add(.584,.839,.229,1);
add(.729,.831,.273,1);
add(.813,.852,.238,1);
plants.sort((a,b)=>a.y-b.y);

const wood=['#484832','#515339','#646041','#595039','#6a6245'];
const green='#6a734d';
const shadow=document.createElement('canvas');
shadow.width=64;shadow.height=32;
const shade=shadow.getContext('2d')!;
shade.save();shade.scale(1,.5);
const dusk=shade.createRadialGradient(32,32,1,32,32,32);
dusk.addColorStop(0,'#141a10aa');dusk.addColorStop(.55,'#151c1265');dusk.addColorStop(1,'#141a1000');
shade.fillStyle=dusk;shade.fillRect(0,0,64,64);shade.restore();

const reds=['#c28279','#a87069','#c99281'];
function woody(c:CanvasRenderingContext2D,x:number,y:number,dx:number,dy:number,bend:number,width:number,seed:number){
  const curl=dx*.47+dy*bend,vy=dy*.53;
  c.fillStyle=wood[Math.floor(seed*wood.length)]!;
  c.beginPath();c.moveTo(x-width,y);
  c.quadraticCurveTo(x+curl-width*.49,y+vy,x+dx-.2,y+dy);
  c.quadraticCurveTo(x+curl+width*.52,y+vy,x+width,y);
  c.closePath();c.fill();
}
// Quadratic centreline of the tapered stroke. Organs and branches share it.
function branchPoint(end:number,other:number,bend:number,t:number,control=.47){
  return 2*(1-t)*t*(end*control+other*bend)+t*t*end;
}
function restioNode(c:CanvasRenderingContext2D,x:number,y:number,len:number,wind:number,q:number,seed:number){
  c.strokeStyle=q>.75?'#90946a':'#777f50';
  c.lineWidth=Math.max(.31,len*.06);
  c.beginPath();
  for(let i=0;i<5;i++){
    const a=(i-2)*.53+wind*.18;
    c.moveTo(x,y);
    c.quadraticCurveTo(x+a*len*.43,y-len*.38,x+a*len,y-len*(.56+.31*seed));
  }
  c.stroke();
  c.fillStyle='#b3946b';
  c.fillRect(x-len*.07,y-len*.13,len*.14,len*.26);
}
function heathTube(c:CanvasRenderingContext2D,x:number,y:number,side:number,len:number,seed:number,bloom:number){
  c.strokeStyle='#7b7656';
  c.lineWidth=Math.max(.32,len*.10);
  c.beginPath();c.moveTo(x,y);c.lineTo(x+side*len*.61,y+len*.05);c.stroke();
  c.strokeStyle=seed>.58?'#f0c3ad':seed>.29?'#e5a292':'#cf837a';
  c.lineWidth=Math.max(.55,len*.27*bloom);
  c.beginPath();c.moveTo(x+side*len*.61,y+len*.05);
  c.quadraticCurveTo(x+side*len*.83,y+len*.22,x+side*len*.85,y+len*.78);c.stroke();
  if(len>5){
    c.fillStyle='#f2cdb0';
    c.beginPath();c.ellipse(x+side*len*.85,y+len*.77,len*.13,len*.09,side*.4,0,Math.PI*2);c.fill();
  }
}
export function attachAtlas(source:HTMLImageElement){
  // Three colour grades share the generated texture. Canvas tinting happens at
  // decode, leaving animation frames to draw simple image regions.
  return [[.07,'#364c39'],[.11,'#aa8d51'],[.09,'#465858']].map(([amount,tint])=>{
    const out=document.createElement('canvas');
    out.width=source.naturalWidth;out.height=source.naturalHeight;
    const c=out.getContext('2d')!;
    c.drawImage(source,0,0);
    c.globalCompositeOperation='source-atop';c.globalAlpha=Number(amount);c.fillStyle=String(tint);
    c.fillRect(0,0,out.width,out.height);
    return out;
  });
}
type Atlas=CanvasImageSource|null;
function organ(c:CanvasRenderingContext2D,atlas:Atlas,index:number,x:number,y:number,size:number,narrow:number,angle:number,mirror:boolean){
  if(size<1.7)return;
  c.save();c.translate(x,y);c.rotate(angle);
  if(mirror)c.scale(-1,1);
  const w=size*180/188*narrow;
  if(atlas)c.drawImage(atlas,index%3*180,Math.floor(index/3)*188,180,188,-w*.5,-size*.982,w,size);
  else {
    c.fillStyle=index<3?reds[index]!:green;
    c.beginPath();c.moveTo(0,0);c.bezierCurveTo(-size*.3,-size*.47,-size*.07,-size*.89,0,-size);
    c.bezierCurveTo(size*.27,-size*.62,size*.16,-size*.22,0,0);c.fill();
  }
  c.restore();
}
function shrub(c:CanvasRenderingContext2D,p:Plant,x:number,y:number,scale:number,day:number,growth:number,drying:number,
  wind:number,time:number,atlas:Atlas,low:boolean,opacity:number){
  const {sugarbush,heath,renewal,restioHeads}=seasonalGrowth(day,p.phase);
  const blossom=p.type===0?sugarbush:heath;
  const gust=(Math.sin(time*.96+p.phase*13)+.30*Math.sin(time*1.7+p.x*25))*wind;
  const h=scale*(.60+.38*growth+.12*renewal);
  if(h<3.5)return;
  c.save();
  c.globalAlpha=opacity;
  c.translate(x,y);
  const lean=p.lean+gust*.06;
  const twig=p.type!==0;

  const trunkReach=h*lean;
  const trunkBend=p.lean*.27;
  if(!twig)woody(c,0,0,trunkReach,-h*.62,trunkBend,scale*.016,p.phase);
  for(const [n,s] of p.shoots.entries()){
    if(low&&h<32&&n%2===1)continue;
    const growthStage=clamp(.19+growth*1.13+s.birth*.70);
    const trunk=twig?0:(.24+(n%4)*.17);
    const ox=branchPoint(trunkReach,-h*.62,trunkBend,trunk);
    const oy=branchPoint(-h*.62,0,0,trunk,.53);
    const dx=h*(s.spread*(twig?1.13:.79)+lean*.48+gust*s.tilt*.065)*growthStage;
    const dy=-h*s.reach*(twig?1.05:.77)*growthStage;
    woody(c,ox,oy,dx,dy,s.bend,Math.max(.26,scale*(twig?.009:.013)),s.tilt);
    const leafCount=h>25?s.leaves.length:3;
    for(let i=0;i<leafCount;i++){
      const r=s.leaves[i]!,q=(i+.78+r*.56)/(leafCount+.31),side=(i+n)%2?1:-1;
      const ex=ox+branchPoint(dx,dy,s.bend,q);
      const ey=oy+branchPoint(dy,0,0,q,.53);
      const angle=side*(.66+r*.77)+lean+gust*(.11+r*.24);
      if(!twig){
        const len=h*(.097+r*.092)*clamp(growthStage+(1-q)*.23)*(.96-q*.23);
        if(h>58&&i===2&&r>.41)woody(c,ex,ey,side*len*.60,-len*.24,.06,scale*.006,s.tilt);
        organ(c,atlas,3,ex,ey,len,.48+r*.36,angle,side<0);
      }else if(p.type===2){
        restioNode(c,ex,ey,h*(.071+r*.106)*(1-q*.48),gust,q,r);
      }else if(i>1&&blossom>.21){
        const tube=h*(.042+r*.022);
        heathTube(c,ex,ey,side,tube,r,blossom);
        if(h>62&&i>2&&r>.24)heathTube(c,ex,ey,-side,tube*.73,.92-r,blossom);
        organ(c,atlas,5,ex,ey,h*(.071+r*.08),.38+r*.14,angle*.47,side<0);
      }else{
        organ(c,atlas,5,ex,ey,h*(.071+r*.08),.38+r*.14,angle*.48,side<0);
      }
    }
    const tx=ox+dx,ty=oy+dy;
    if(!twig&&scale>24&&s.tilt>.19){
      const size=h*(.098+s.tilt*.105),open=clamp((blossom-.31)*1.62+growth*.14-s.birth*.20);
      const old=blossom<.12&&s.tilt>.41;
      if(old)organ(c,atlas,2,tx,ty,size*.80,.94,dx/h*1.1,n%2===0);
      else if(blossom>.14){
        if(open<.88){
          c.globalAlpha=opacity*(1-clamp((open-.17)*1.3));
          organ(c,atlas,1,tx,ty,size*(.50+open*.52),.87,dx/h+.05,n%2===0);
        }
        if(open>.16){
          c.globalAlpha=opacity*clamp((open-.16)*2.1);
          organ(c,atlas,0,tx,ty,size*(.76+open*.37),.68+open*.34,dx/h*.98+gust*.12,n%2===0);
        }
        c.globalAlpha=opacity;
      }
    }else if(p.type===2&&restioHeads+drying>.84&&s.tilt>.32){
      organ(c,atlas,2,tx,ty,h*.057,.58,dx/h*.8,n%2===0);
    }
  }
  c.restore();
}

const smallPlants=new WeakMap<Plant,{key:string;canvas:HTMLCanvasElement}>();
const referenceSize=66, atlasX=47,atlasY=86;
function paintSmallPlant(c:CanvasRenderingContext2D,p:Plant,x:number,y:number,scale:number,day:number,growth:number,
  drying:number,wind:number,time:number,atlas:Atlas,low:boolean,opacity:number,grade:number){
  const progress=Math.round(growth*24),dry=Math.round(drying*10),key=`${day}:${progress}:${dry}:${grade}:${!!atlas}:${low}`;
  let sprite=smallPlants.get(p);
  if(sprite?.key!==key){
    const bitmap=sprite?.canvas??document.createElement('canvas');
    bitmap.width=94;bitmap.height=94;
    const brush=bitmap.getContext('2d')!;
    shrub(brush,p,atlasX,atlasY,referenceSize,day,progress/24,dry/10,0,0,atlas,low,1);
    sprite={key,canvas:bitmap};
    smallPlants.set(p,sprite);
  }
  c.save();
  c.translate(x,y);
  c.rotate(Math.sin(time+p.phase*13)*wind*.036);
  c.globalAlpha=opacity;
  const ratio=scale/referenceSize;
  c.drawImage(sprite.canvas,-atlasX*ratio,-atlasY*ratio,sprite.canvas.width*ratio,sprite.canvas.height*ratio);
  c.restore();
}

export function paintBotany(c:CanvasRenderingContext2D,ground:Ground,w:number,h:number,day:number,frame:Frame|null,
  amounts:Float32Array|undefined,wind:number,time:number,low:boolean,grades:CanvasImageSource[],
  excluded?:{x:number;root:number;width:number;height:number}){
  const demand=frame?.environment.forcingVpdKpa??.75;
  const {summer}=seasonalPalette(day);
  for(const [i,p] of plants.entries()){
    const x=ground.left+p.x*ground.width,y=ground.top+p.y*ground.height,s=ground.height*p.size;
    if(x+s<0||x-s>w||y-s>h||y<0||(low&&i%2===1&&s<75))continue;
    const modelGrowth=amounts?.[p.cell]??frame?.growthPotential[p.cell]??.47;
    const optical=frame?.ndvi[p.cell]??NaN;
    const green=Number.isFinite(optical)?clamp(optical):.51;
    const drying=clamp(summer*.61+demand*.11+(1-green)*.18);
    const distance=clamp((p.y-.715)/.25);
    let alpha=.50+.49*distance;
    if(excluded){
      const dx=(x-excluded.x)/(excluded.width*.64+s*.37);
      const reaches=y>excluded.root-excluded.height&&y-s*.76<excluded.root+12;
      if(reaches)alpha*=clamp((Math.abs(dx)-.78)/.48);
    }
    if(alpha<.04)continue;
    const grade=distance<.28?2:drying>.57?1:0;
    c.globalAlpha=alpha;
    c.drawImage(shadow,x-s*.25,y-s*.045,s*.54,s*.103);
    c.globalAlpha=1;
    const atlas=grades[grade]??null;
    if(s<100)paintSmallPlant(c,p,x,y,s,day,modelGrowth,drying,wind,time,atlas,low,alpha,grade);
    else shrub(c,p,x,y,s,day,modelGrowth,drying,wind,time,atlas,low,alpha);
  }
}

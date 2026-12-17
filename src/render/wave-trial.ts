import type { Point } from '../world/types.ts';
import type { trialTarget } from '../world/wave-trial.ts';
import { navigationLight } from './night-sea.ts';

type Pen=CanvasRenderingContext2D;
type Target=NonNullable<ReturnType<typeof trialTarget>>;
const ink='#312750',lilac='#e6ceff',purple='#7047ad';
export const trialCaption=(target:Target)=>target.kind==='mouth'?'逆浪'+target.label:'逆浪试航 · '+target.label;

function chevrons(c:Pen,x:number,y:number,angle:number,size:number){
  c.save();c.translate(x,y);c.rotate(angle);c.scale(size,size);
  c.lineCap='round';c.lineJoin='round';
  c.beginPath();
  for(const dx of [0,6]){
    c.moveTo(dx-5,-5);c.lineTo(dx,0);c.lineTo(dx-5,5);
  }
  c.lineWidth=4.6;c.strokeStyle=ink;c.stroke();
  c.lineWidth=2.2;c.strokeStyle=lilac;c.stroke();c.restore();
}

function caption(c:Pen,x:number,y:number,name:string){
  c.save();c.translate(x,y);
  c.font='bold 12px system-ui, sans-serif';c.textAlign='center';c.textBaseline='middle';
  const w=c.measureText(name).width+18;
  c.fillStyle=ink;c.strokeStyle=lilac;c.lineWidth=1;
  c.beginPath();c.roundRect(-w/2,-11,w,22,5);c.fill();c.stroke();
  c.fillStyle='#f8efff';c.fillText(name,0,0);
  c.restore();
}

function measuringPost(c:Pen,x:number,y:number,level:number,darkness:number){
  c.save();c.translate(x,y);
  c.beginPath();c.ellipse(0,2,10,3,0,0,Math.PI*2);
  c.fillStyle='#1b234078';c.fill();
  c.strokeStyle=ink;c.lineWidth=1;c.fillStyle=purple;
  c.beginPath();c.roundRect(-3,-14,6,15,1.5);c.fill();c.stroke();
  c.fillStyle='#fff6ff';
  for(let i=0;i<level;i++)c.fillRect(-3,-11+i*3,6,1.6);
  c.beginPath();c.roundRect(-8,-2,16,4,2);c.fillStyle=lilac;c.fill();c.stroke();
  c.beginPath();c.arc(0,-15,2.3,0,Math.PI*2);c.fillStyle='#fff9ff';c.fill();c.stroke();
  navigationLight(c,0,-15,darkness,'#c795ff',1.6);
  c.restore();
}

// Place the posts on either side of the recommended lane. The measurement
// extends across the full wave front, even if wind carries us past the posts.
export function drawWaveLine(c:Pen,target:Target,ship:Point,seconds:number,darkness:number){
  const vertical=!!target.normal[0];
  const [x,y]=target.point;
  const d=Math.abs(vertical?x-ship[0]:y-ship[1]);
  if(d>190)return;
  const offset=vertical?y-ship[1]:x-ship[0];
  c.save();c.translate(vertical?x:ship[0],vertical?ship[1]:y);
  c.save();
  if(vertical)c.rotate(Math.PI/2);
  const stripe=c.createLinearGradient(-180,0,180,0);
  stripe.addColorStop(0,lilac+'00');stripe.addColorStop(.25,lilac);
  stripe.addColorStop(.75,lilac);stripe.addColorStop(1,lilac+'00');
  c.beginPath();c.moveTo(-180,0);c.lineTo(180,0);
  c.strokeStyle=stripe;c.lineWidth=6;c.globalAlpha=.15;c.stroke();
  c.lineWidth=1.6;c.globalAlpha=1;c.setLineDash([6,5]);c.lineDashOffset=-offset;c.stroke();
  c.restore();
  for(const lateral of [offset-60,offset+60]){
    if(d<28&&Math.abs(lateral)<25)continue;
    measuringPost(c,vertical?0:lateral,(vertical?lateral:0)+Math.sin(2*seconds),target.level,darkness);
  }
  c.restore();
}

// Draw the navigational overlay above both the coastline and the bow light.
export function drawTrialGuide(c:Pen,target:Target,ship:Point,scale:number,seconds:number){
  const [x,y]=target.point,dx=x-ship[0],dy=y-ship[1],d=Math.hypot(dx,dy);
  if(d>90){
    const length=(65+1.5*Math.sin(3*seconds))/d;
    chevrons(c,ship[0]+dx*length,ship[1]+dy*length,Math.atan2(dy,dx),1);
  }
  c.save();
  if(target.kind==='line'){
    c.translate(...ship);c.scale(1/scale,1/scale);
    if(target.normal[0]){
      if(Math.abs(dx)<190)caption(c,dx*scale+(dx<0?-61:61),0,target.label);
    }else if(Math.abs(dy)<160){
      caption(c,0,dy*scale+(dy<0?-44:44),target.label);
    }
  }else if(d<190){
    c.translate(x,y);
    // Leave the existing exit / port glyph and its title unobstructed.
    c.strokeStyle=lilac;c.lineWidth=1.8;
    for(let i=0;i<4;i++){
      const a=i*Math.PI/2;
      c.beginPath();c.arc(0,0,15,a-.42,a+.42);c.stroke();
    }
  }
  c.restore();
}

export function drawTrialPin(c:Pen,target:Target,point:Point,ship:Point,mini=false):Point|undefined{
  const [x,y]=point,[cx,cy]=ship;
  const {clientWidth:width,clientHeight:height}=c.canvas;
  if(mini){
    const dx=x-cx,dy=y-cy;
    const t=Math.min(1,(cx-9)/(Math.abs(dx)||1),(cy-9)/(Math.abs(dy)||1));
    if(t<1){chevrons(c,cx+dx*t,cy+dy*t,Math.atan2(dy,dx),.8);return;}
  }
  c.save();c.translate(x,y);
  c.strokeStyle=purple;c.lineWidth=2;
  if(target.kind==='line'){
    if(target.normal[0])c.rotate(Math.PI/2);
    const length=mini?27:70;
    c.setLineDash([5,3]);c.beginPath();c.moveTo(-length,0);c.lineTo(length,0);c.stroke();
    c.fillStyle=purple;
    for(const end of [-length,length])c.fillRect(end-1.5,-4,3,8);
  }else{
    c.beginPath();c.arc(0,0,mini?8:12,0,Math.PI*2);c.stroke();
  }
  c.restore();
  if(mini||x<0||y<0||x>width||y>height)return;
  const side=x+(cx<x?56:-56);
  const beside=target.kind==='line'&&target.normal[0]&&side>54&&side<width-54;
  const tx=beside?side:Math.min(Math.max(54,x),width-54);
  const ty=beside?y:y+(y<35||cy<y&&y<height-35?24:-24);
  caption(c,tx,ty,target.label);
  return [tx,ty];
}

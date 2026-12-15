import { bearing, distance } from '../world/atlas.ts';
import { passengerGuide, requestCue, type RequestCue } from '../world/sea-requests.ts';
import type { Point, World } from '../world/types.ts';

type Pen=CanvasRenderingContext2D;
const gold='#ffdc87',mint='#9bffdc',ink='#0d393e';

function arrow(c:Pen,from:Point,to:Point,color:string){
  const gap=distance(from,to);
  if(gap<55)return;
  c.save();c.translate(...from);c.rotate(bearing(from,to));c.translate(Math.min(95,gap-26),0);
  c.beginPath();c.moveTo(6,0);c.lineTo(-5,-5);c.lineTo(-2,0);c.lineTo(-5,5);c.closePath();
  c.fillStyle=color;c.strokeStyle=ink;c.lineWidth=1.2;c.fill();c.stroke();c.restore();
}

function skiff(c:Pen,merchant:boolean){
  c.strokeStyle=ink;c.lineWidth=1.3;c.fillStyle=merchant?'#a96a38':'#1d7380';
  c.beginPath();c.moveTo(-12,-5);c.quadraticCurveTo(5,-8,14,0);c.quadraticCurveTo(5,8,-12,5);c.closePath();c.fill();c.stroke();
  c.fillStyle=merchant?'#ecc078':'#fff6d6';
  c.fillRect(-9,-3,12,6);c.beginPath();c.moveTo(-4,-3);c.lineTo(-4,3);c.stroke();
  c.fillStyle=merchant?'#553726':'#ed7656';c.fillRect(4,-2,4,4);
}

function token(c:Pen,cue:RequestCue,seconds:number){
  c.save();c.translate(0,Math.sin(seconds*2)*1.3);
  if(cue.kind==='tow'||cue.kind==='escort'){
    c.rotate(-.38);skiff(c,cue.kind==='tow');
  }else if(cue.stage==='target'&&cue.kind==='letter'){
    c.beginPath();c.arc(0,0,7,0,Math.PI*2);c.lineWidth=4;c.strokeStyle='#ec8640';c.stroke();
    c.setLineDash([4,7]);c.strokeStyle='#fff6dc';c.stroke();
  }else if(cue.stage==='target'){
    c.fillStyle='#c7884b';c.strokeStyle=ink;c.lineWidth=1.3;c.fillRect(-7,-6,14,12);c.strokeRect(-7,-6,14,12);
    c.fillStyle='#fff2c1';c.fillRect(-2,-6,4,12);c.fillRect(-7,-2,14,4);
  }else if(cue.kind==='keeper'){
    c.strokeStyle=ink;c.fillStyle=gold;c.lineWidth=1.5;c.beginPath();c.roundRect(-5,-7,10,14,3);c.fill();c.stroke();
    c.fillStyle=ink;c.fillRect(-7,-7,14,3);c.fillRect(-7,5,14,3);c.fillStyle='white';c.fillRect(-2,-3,4,6);
  }else{
    c.rotate(-.26);c.fillStyle='#ffecc1';c.strokeStyle='#5c452e';c.lineWidth=1;
    c.fillRect(-8,-6,16,12);c.strokeRect(-8,-6,16,12);
    c.beginPath();
    if(cue.kind==='chart'){c.moveTo(-4,3);c.lineTo(-1,-3);c.lineTo(5,1);c.lineTo(4,-3);}
    else {c.moveTo(-8,-5);c.lineTo(0,1);c.lineTo(8,-5);}
    c.stroke();c.fillStyle='#c0432d';c.fillRect(-2,-1,4,4);
  }
  c.restore();
}

export function drawSeaOrders(c:Pen,w:World,scale:number,seconds:number){
  const s=w.ship;
  if(!s.voyage.requests)return;
  const guide=passengerGuide(w),cue=requestCue(w);
  c.save();
  if(guide){
    if(guide.path){
      c.beginPath();c.moveTo(...guide.path[0]);c.lineTo(...guide.point);c.lineWidth=3;c.strokeStyle='#67efd580';c.stroke();
      c.setLineDash([5,7]);c.lineWidth=1.1;c.strokeStyle=mint;c.stroke();c.setLineDash([]);
    }
    arrow(c,s.point,guide.point,mint);
  }
  if(cue?.stage==='underway'&&(cue.kind==='tow'||cue.kind==='escort')){
    const tow=cue.kind==='tow',gap=s.voyage.towedSurvivor?72:tow?42:62;
    c.save();c.translate(...s.point);c.rotate(s.heading);
    if(tow){
      c.strokeStyle='#fce5a2';c.lineWidth=1;c.beginPath();c.moveTo(s.voyage.towedSurvivor?-44:-11,0);c.quadraticCurveTo(-gap+18,3*Math.sin(seconds),-gap+13,0);c.stroke();
    }
    c.translate(-gap,tow?0:10);skiff(c,tow);c.restore();
  }
  if(cue?.point){
    const [x,y]=cue.point;
    arrow(c,s.point,cue.point,gold);
    c.translate(x,y);
    if(cue.stage==='search'){
      c.strokeStyle=gold;c.fillStyle='#ffce5121';c.lineWidth=1.5;c.setLineDash([6,5]);
      c.beginPath();c.arc(0,0,cue.radius!,0,2*Math.PI);c.fill();c.stroke();
      c.setLineDash([]);c.beginPath();c.moveTo(0,-6);c.lineTo(0,6);c.moveTo(-6,0);c.lineTo(6,0);c.stroke();
    }else if(cue.stage!=='underway'){
      c.beginPath();c.arc(0,0,18,0,Math.PI*2);c.fillStyle='#113a40bb';c.fill();
      c.strokeStyle=cue.ready?mint:gold;c.lineWidth=1.3;c.stroke();token(c,cue,seconds);
      c.translate(0,-19);c.scale(1/scale,1/scale);
      c.fillStyle=ink;c.beginPath();c.roundRect(-26,-19,52,18,4);c.fill();
      c.font='bold 12px system-ui';c.textAlign='center';c.textBaseline='middle';c.fillStyle=gold;
      c.fillText(cue.stage==='offer'?'委托 G':'目标 G',0,-10);
    }
  }
  c.restore();
}

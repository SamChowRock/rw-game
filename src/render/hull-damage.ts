import { consumeHullDamage } from '../world/hull-damage.ts';
import type { Point, Ship } from '../world/types.ts';

const duration=2500;

// Render a fresh fracture only on impact. The compositor fades the finished
// layer while the ocean and helm keep updating underneath.
function paint(canvas:HTMLCanvasElement,loss:number,hit:number){
  const c=canvas.getContext('2d');
  if(!c)return;
  const w=canvas.clientWidth,h=canvas.clientHeight,dpr=Math.min(2,devicePixelRatio);
  canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
  c.scale(dpr,dpr);
  const main=new Path2D(),fine=new Path2D(),chips=new Path2D();
  const size=Math.min(w,h),strength=Math.min(1,loss/6);
  // Keep visual variation independent of the game's weather and event rolls.
  let state=hit*7919+127;
  const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  const turn=()=>random()-.5;
  function crack(start:Point,angle:number,length:number,depth:number){
    const path=depth?main:fine;
    let [x,y]=start;
    path.moveTo(x,y);
    const points:Point[]=[];
    let remaining=length;
    while(remaining>0){
      const d=Math.min(remaining,(.009+.03*random())*size);
      const a=angle+turn()*.84;
      x+=Math.cos(a)*d;y+=Math.sin(a)*d;
      path.lineTo(x,y);
      points.push([x,y]);
      remaining-=d;
      if(depth&&points.length>1&&random()<.29){
        crack([x,y],a+(random()<.5?-1:1)*(.43+random()*.9),remaining*(.15+.38*random()),0);
      }
      if(x<0||x>w||y<0||y>h)break;
    }
    return points;
  }
  function burst(x:number,y:number,angle:number,reach:number){
    const origin:Point=[w*x,h*y];
    let last:Point[]=[];
    const rays=10+Math.round(strength*4);
    for(let i=0;i<rays;i++){
      const a=angle+(i+turn()*.64)*Math.PI*2/rays;
      const length=size*reach*(i===0?1:.16+.55*random());
      const line=crack(origin,a,length,1);
      // Short, irregular cross-fractures leave small angular shards where
      // longer cracks meet. Keep most of the glass transparent.
      for(let j=0;j<Math.min(last.length,line.length,5);j++){
        if(random()>.55)continue;
        const from=last[j],to=line[j];
        const mid:Point=[(from[0]+to[0])/2+turn()*8,(from[1]+to[1])/2+turn()*8];
        fine.moveTo(...from);fine.lineTo(...mid);fine.lineTo(...to);
        if(j<2&&random()<.55){
          chips.moveTo(...origin);chips.lineTo(...from);chips.lineTo(...mid);chips.lineTo(...to);chips.closePath();
        }
      }
      last=line;
    }
  }
  // Four independent edge impacts frame a clear corridor around the ship.
  const length=.34+strength*.13;
  burst(.055,.59+turn()*.19,-.4,length);
  burst(.94,.39+turn()*.18,Math.PI-.28,length*.95);
  burst(.36+turn()*.18,.063,1.15,length*.65);
  burst(.66+turn()*.22,.935,-1.91,length*.66);
  c.fillStyle='#ecf8f42b';c.fill(chips);
  c.lineJoin='bevel';
  for(const [path,width] of [[main,1.35],[fine,.65]] as const){
    c.save();c.translate(1,1);
    c.strokeStyle='#130e1cbd';c.lineWidth=width*1.65;c.stroke(path);
    c.restore();
    c.strokeStyle=path===main?'#fff6dddf':'#e7ffffac';c.lineWidth=width;c.stroke(path);
  }
}

export function createHullDamage(canvas:HTMLCanvasElement){
  let hit=0,timer:number|undefined,fade:Animation|undefined;
  function clear(){
    window.clearTimeout(timer);
    fade?.cancel();
    canvas.hidden=true;
  }
  function sync(ship:Ship){
    const loss=consumeHullDamage(ship);
    if(!['sailing','moored','lost'].includes(ship.phase)){
      if(!canvas.hidden)clear();
      return;
    }
    if(!loss)return;
    clear();
    canvas.hidden=false;
    paint(canvas,loss,++hit);
    const peak=matchMedia('(prefers-reduced-motion: reduce)').matches ? .66 : 1;
    fade=canvas.animate([{opacity:peak},{opacity:peak*.83,offset:.43},{opacity:0}],{duration,fill:'forwards'});
    timer=window.setTimeout(clear,duration);
  }
  return {sync,clear};
}

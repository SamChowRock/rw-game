import {coastDistance,distance,fogAt,reefAt,regions,routeDistance,segmentFraction,sight} from '../src/world/atlas.ts';
import {netPoint,passageDistance,type PassageEvent} from '../src/world/passage-events.ts';
import {steer} from '../src/world/sailing.ts';
import type {Point,World} from '../src/world/types.ts';
import {cruiseHeading,windFor} from '../src/world/wind.ts';

// First positive seed per departure with clear or overcast beam or following winds
// at 33 equally spaced points on each port-to-strait leg (normal difficulty).
export const fairPassageWinds:Readonly<Record<string,number>>={
  深水渡:1,观星港:13,避礁埠:6,东望埠:35,外环埠:9,长帆渡:5,
};

// Keep the same float for this leg. On the return from a lamp the same net
// can be in the way again, this time approached from the other side.
const planned=new WeakMap<PassageEvent,{aim:Point;normal:number;to:Point}>();
function aroundNet(w:World,to:Point){
  const s=w.ship,r=regions[s.region],p=s.point;
  for(const event of s.voyage.passage?.active??[]){
    if(!event.net||event.net.hit||passageDistance(event,p)>(event.net.lookout??sight))continue;
    const {angle,halfLength}=event.net;
    let plan=planned.get(event);
    if(!plan||plan.to!==to){
      let normal=angle-Math.PI/2;
      const ahead=(q:Point)=>(q[0]-event.point[0])*Math.cos(normal)+(q[1]-event.point[1])*Math.sin(normal);
      if(ahead(p)>0)normal+=Math.PI;
      if(ahead(to)<0)continue;
      const choices=[-1,1].map(side=>{
        const tip=netPoint(event.point,angle,side*(halfLength+26));
        const aim=netPoint(tip,normal,-12);
        let cost=distance(p,aim)+distance(aim,to);
        // Check the turn back towards the lane too. A fair approach can still
        // send the ship into a bank behind the mesh when the wind is abeam.
        for(let n=1;n<=27;n++){
          let q:Point=n<=12?[p[0]+(aim[0]-p[0])*n/12,p[1]+(aim[1]-p[1])*n/12]
            :netPoint(aim,normal,(n-12)*12);
          if(n>18)q=netPoint(q,angle,(18-n)*side*12);
          if(fogAt(r,q)||reefAt(r,q)||routeDistance(r,q)>170||
             r.land.some(l=>coastDistance(r,q,l.id)<32))cost+=1000;
        }
        return {aim,normal,cost,to};
      });
      plan=choices.sort((a,b)=>a.cost-b.cost)[0];
      planned.set(event,plan);
    }
    const {aim,normal}=plan;
    const remaining=(aim[0]-p[0])*Math.cos(normal)+(aim[1]-p[1])*Math.sin(normal);
    if(remaining>6)return Math.atan2(aim[1]-p[1],aim[0]-p[0]);
    if(remaining> -12)return normal;
  }
}

// Aim half a sight radius down the line and crab into the observed crosswind.
// A distant harbor alone gives too little feedback about sideways displacement.
export function steerAlong(w:World,from:Point,to:Point,avoidNets=true){
  const here=w.ship.point,length=distance(from,to);
  const ahead=length?Math.min(1,segmentFraction(here,from,to)+sight/(2*length)):1;
  const dx=from[0]+(to[0]-from[0])*ahead-here[0],dy=from[1]+(to[1]-from[1])*ahead-here[1];
  const detour=avoidNets?aroundNet(w,to):undefined;
  steer(w,cruiseHeading(w.ship,windFor(w),detour??Math.atan2(dy,dx)));
}

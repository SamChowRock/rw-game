import { bearing, distance, lampBranch, landAt, reefAt, regions, sight, village } from './atlas.ts';
import { linkedTrunks } from './lighthouse.ts';
import type { Point, Region, World } from './types.ts';

interface Lane {
  points:Point[];
  length:number;
  lengths:number[];
}
function lane(points:Point[]):Lane {
  const lengths=points.slice(1).map((b,i)=>distance(points[i],b));
  return {points,lengths,length:lengths.reduce((a,b)=>a+b,0)};
}
interface Leg {lane:Lane; start:number; length:number; reverse:boolean}

// Mail packets call at both lighthouse bays. The two ends use a common
// timetable, so a packet leaving one side enters the other at the same tick.
const packets=new Map<string,Leg>();
for(const r of Object.values(regions)){
  if(r.id===village)continue;
  for(const e of r.exits){
    if(e.to===village||packets.has(r.id+e.id))continue;
    const other=regions[e.to],back=other.exits.find(exit=>exit.id===e.id)!;
    const a=lane([...lampBranch(r,e.id)!].reverse().concat([e.point]));
    const b=lane([back.point,...lampBranch(other,e.id)!]);
    const length=a.length+b.length;
    packets.set(r.id+e.id,{lane:a,start:0,length,reverse:false});
    packets.set(other.id+e.id,{lane:b,start:a.length,length,reverse:false});
  }
}
export interface PassingShip {
  kind:'mail'|'merchant';
  point:Point;
  heading:number;
  opacity:number;
}
function position(path:Lane,along:number,returning:boolean,off:number){
  for(let i=0;i<path.lengths.length;i++){
    const span=path.lengths[i];
    if(along>span){along-=span;continue;}
    const a=path.points[i],b=path.points[i+1],angle=bearing(a,b);
    const shift=(returning?-1:1)*off*Math.min(1,along/26,(span-along)/26);
    const point:Point=[a[0]+along*Math.cos(angle)-shift*Math.sin(angle),a[1]+along*Math.sin(angle)+shift*Math.cos(angle)];
    return {point,heading:angle+(returning?Math.PI:0)};
  }
}
export function passingShips(w:World,seconds:number){
  const {ship:s,progress:p}=w,r=regions[s.region],ships:PassingShip[]=[];
  const traffic=(leg:Leg,kind:PassingShip['kind'],index:number)=>{
    const mail=kind==='mail',span=2*leg.length;
    const count=Math.max(1,Math.round(span/(mail?355:730)));
    const step=span/count;
    for(let i=0;i<count;i++){
      const run=((seconds*(mail?20:15))+(i+.24+index*.19)*step)%span;
      const along=run<=leg.length?run:span-run;
      if(along<leg.start||along>leg.start+leg.lane.length)continue;
      const local=along-leg.start;
      const ship=position(leg.lane,leg.reverse?leg.lane.length-local:local,(run>leg.length)!==leg.reverse,mail?14:21);
      if(!ship)continue;
      const gap=distance(s.point,ship.point);
      if(gap<26||gap>sight||landAt(r,ship.point)||reefAt(r,ship.point))continue;
      // Retain clear space around the helm, interactive places and other boats.
      if(ships.some(other=>distance(other.point,ship.point)<27)||
        r.places.some(place=>place.kind!=='reef'&&distance(place.point,ship.point)<21)||
        s.voyage.passage?.active.some(event=>distance(event.point,ship.point)<24))continue;
      const opacity=Math.min(1,(gap-26)/24,(sight-gap)/22,along/28,(leg.length-along)/28);
      if(opacity>0)ships.push({...ship,kind,opacity});
    }
  };
  for(const e of r.exits){
    if(!p.lights[e.id])continue;
    const packet=packets.get(r.id+e.id);
    if(packet)traffic(packet,'mail',e.id.charCodeAt(0)%7);
  }
  // Merchant services run through the central junction of each linked sea.
  const trunks=linkedTrunks(r,p.lights);
  for(let i=0;i<(trunks.length===2?1:trunks.length);i++){
    const a=lane(trunks[i].lane),b=lane(trunks[(i+1)%trunks.length].lane);
    const length=a.length+b.length;
    traffic({lane:a,start:0,length,reverse:true},'merchant',i);
    traffic({lane:b,start:a.length,length,reverse:false},'merchant',i);
  }
  return ships;
}

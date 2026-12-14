import { actionRadius, distance, inPolygon, segmentFraction, segmentsTouch, sight, village } from './atlas.ts';
import type { Point, Region, Ship } from './types.ts';

export interface Driftwood {angle:number;startedAt:number;offset:number}
export const woodRadius=16,woodSpacing=72,woodSpeed=8,woodLifetimeMs=14000;

export function driftwoodVelocity(drift:Driftwood,ms:number):Point {
  if(ms<drift.startedAt||ms>=drift.startedAt+woodLifetimeMs)return [0,0];
  return [Math.cos(drift.angle)*woodSpeed,Math.sin(drift.angle)*woodSpeed];
}

export function driftwoodPositions(point:Point,drift:Driftwood,ms:number):[Point,Point] {
  const elapsed=Math.max(0,Math.min(woodLifetimeMs,ms-drift.startedAt));
  const center=drift.offset+woodSpeed*elapsed/1000;
  const at=(d:number):Point=>[point[0]+Math.cos(drift.angle)*d,point[1]+Math.sin(drift.angle)*d];
  return [at(center-woodSpacing/2),at(center+woodSpacing/2)];
}

function gap(p:Point,a:Point,b:Point){
  const t=segmentFraction(p,a,b);
  return Math.hypot(p[0]-a[0]-t*(b[0]-a[0]),p[1]-a[1]-t*(b[1]-a[1]));
}

// In the logs' moving frame the two circles stand still. Sweep the whole
// relative segment, including a hull that was stationary in world coordinates.
export function driftwoodHit(point:Point,drift:Driftwood,from:Point,to:Point,previous:number,now:number):boolean {
  if(now<previous||now<drift.startedAt||previous>=drift.startedAt+woodLifetimeMs)return false;
  const start=Math.max(drift.startedAt,previous),end=Math.min(drift.startedAt+woodLifetimeMs,now);
  const [vx,vy]=driftwoodVelocity(drift,start),seconds=(end-start)/1000;
  const hullAt=(ms:number):Point=>{
    const t=now===previous?1:(ms-previous)/(now-previous);
    return [from[0]+t*(to[0]-from[0]),from[1]+t*(to[1]-from[1])];
  };
  const a=start===previous?from:hullAt(start),b=hullAt(end);
  b[0]-=vx*seconds;b[1]-=vy*seconds;
  return driftwoodPositions(point,drift,start).some(center=>gap(center,a,b)<=woodRadius);
}

// Reject even a thin headland between sample points, or one that grazes a rim.
function clearWater(r:Region,a:Point,b:Point,margin:number){
  if([a,b].some(([x,y])=>Math.min(x,y,r.width-x,r.height-y)<margin))return false;
  const blocked=(poly:Point[])=>inPolygon(a,poly)||poly.some((p,i)=>{
    const q=poly[(i+1)%poly.length];
    return segmentsTouch(a,b,p,q)||gap(p,a,b)<=margin||gap(a,p,q)<=margin||gap(b,p,q)<=margin;
  });
  return !r.land.some(coast=>blocked(coast.polygon))&&!r.fog.some(fog=>blocked(fog.polygon))&&
    !r.places.some(p=>p.reef&&blocked(p.reef.polygon));
}

export function validDriftwood(value:unknown,point:Point,r:Region,expiresAt:number):boolean {
  if(!value||typeof value!=='object'||Array.isArray(value)||r.id===village||!point.every(Number.isFinite))return false;
  const drift=value as Driftwood;
  if(!Number.isFinite(drift.angle)||Math.abs(drift.angle)>Math.PI||!Number.isFinite(drift.offset)||Math.abs(drift.offset)>11||
    !Number.isFinite(drift.startedAt)||drift.startedAt<0||expiresAt>Number.MAX_SAFE_INTEGER||
    drift.startedAt+woodLifetimeMs!==expiresAt)return false;
  // The distance travelled exceeds the spacing, so the two swept paths overlap.
  const [a]=driftwoodPositions(point,drift,drift.startedAt),[,b]=driftwoodPositions(point,drift,expiresAt);
  return clearWater(r,a,b,woodRadius+4)&&!r.places.some(site=>
    gap(site.point,a,b)<=(site.kind==='raft'?actionRadius+woodRadius:48));
}

export function planDriftwood(r:Region,ship:Ship,point:Point,course:number):Driftwood|undefined {
  const {ms,velocity}=ship.voyage,dx=Math.cos(course),dy=Math.sin(course);
  const x=point[0]-ship.point[0],y=point[1]-ship.point[1];
  const ahead=x*dx+y*dy,side=y*dx-x*dy;
  const speed=velocity?Math.hypot(...velocity):ship.speed;
  if(ship.boostUntil>ms||ahead<Math.max(100,woodRadius+2*speed))return;
  // Use the existing roll's lateral variation. Avoid spending another draw on
  // the initial direction, and try the opposite bank if that side is blocked.
  const first=(ship.seed^Math.floor(ms/1000))&1?1:-1;
  for(const sign of [first,-first]){
    const drift={angle:Math.atan2(sign*dx,-sign*dy),offset:-sign*side/4,startedAt:ms};
    if(!validDriftwood(drift,point,r,ms+woodLifetimeMs))continue;
    if(driftwoodPositions(point,drift,ms).some(center=>distance(center,ship.point)>sight))continue;
    // Keep an open run through the gap at a typical four-second approach.
    const [a,b]=driftwoodPositions(point,drift,ms+4000);
    const middle:Point=[(a[0]+b[0])/2,(a[1]+b[1])/2];
    const past:Point=[middle[0]+dx*36,middle[1]+dy*36];
    if(clearWater(r,ship.point,middle,woodRadius)&&clearWater(r,middle,past,woodRadius))return drift;
  }
}

import { aids } from '../game/campaign.ts';
import { harborReef, inPolygon, regions, segmentFraction, segmentsTouch } from './atlas.ts';
import { harborReefOpen } from './passage-gear.ts';
import type { Point, Ship, World } from './types.ts';

export const soundingRadius=120, soundingHalfAngle=Math.PI/4;
const angleCos=Math.cos(soundingHalfAngle);

export function activeSounding(s:Ship) {
  const scan=s.voyage.sounding;
  if(scan?.region===s.region&&scan.until>s.voyage.ms)return scan;
}

export function soundReefs(w:World):boolean {
  const s=w.ship;
  if(s.phase!=='sailing')return false;
  const origin:Point=[...s.point],heading=s.heading;
  const bowX=Math.cos(heading),bowY=Math.sin(heading);
  const endOfRay=(angle:number):Point=>[origin[0]+soundingRadius*Math.cos(angle),origin[1]+soundingRadius*Math.sin(angle)];
  const left=endOfRay(heading-soundingHalfAngle),right=endOfRay(heading+soundingHalfAngle);
  function edgeInSector(a:Point,b:Point) {
    if(segmentsTouch(a,b,origin,left)||segmentsTouch(a,b,origin,right))return true;
    // An edge can dip through the outer arc with both vertices beyond reach.
    // If its nearest point is outside the cone, it must cross a side to enter.
    const t=segmentFraction(origin,a,b);
    const dx=a[0]+t*(b[0]-a[0])-origin[0],dy=a[1]+t*(b[1]-a[1])-origin[1];
    const gap=Math.hypot(dx,dy);
    return gap<=soundingRadius+1e-8 && dx*bowX+dy*bowY>=gap*angleCos-1e-8;
  }
  const reefIds:string[]=[];
  for(const {id,reef} of regions[s.region].places){
    if(!reef||s.voyage.cleared.includes(id)||(id===harborReef.id&&harborReefOpen(w.progress)))continue;
    const polygon=reef.polygon;
    if(inPolygon(origin,polygon)||polygon.some((a,i)=>edgeInSector(a,polygon[(i+1)%polygon.length])))reefIds.push(id);
  }
  s.voyage.sounding={region:s.region,origin,heading,reefIds,until:s.voyage.ms+aids.soundReefs.duration};
  s.message=reefIds.length?'投锤探礁 · 探到 '+reefIds.length+' 片暗礁，橙线标出了礁缘。':'投锤探礁 · 水深充足。';
  return true;
}

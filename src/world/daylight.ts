import { distance, regions, sight, village } from './atlas.ts';
import { onLinkedLane } from './lighthouse.ts';
import { matchesWildlifeTime } from './wildlife.ts';
import type { Point, Progress, World } from './types.ts';

const dusk=210000,night=255000,dawn=435000,cycle=480000;
export const lampHalfAngle=38*Math.PI/180;
export const lightReach=240,nightSight=90;
export type Period='day'|'dusk'|'night'|'dawn';

export function restoreDaylight(p:Progress){
  if(p.sunMs!==undefined&&(!Number.isFinite(p.sunMs)||p.sunMs<0||p.sunMs>=cycle))delete p.sunMs;
  if(p.lampOff!==true)delete p.lampOff;
}

// Travel, not time spent in port or reading a chart, moves the sun.
export function advanceSun(w:World,elapsed:number){
  if(w.ship.region!==village)w.progress.sunMs=((w.progress.sunMs??0)+elapsed)%cycle;
}

export function daylight(w:World){
  const {progress:p,ship:s}=w;
  const time=s.region===village?0:p.sunMs??0;
  const period:Period=time<dusk?'day':time<night?'dusk':time<dawn?'night':'dawn';
  const start=time<dusk?0:time<night?dusk:time<dawn?night:dawn;
  const end=time<dusk?dusk:time<night?night:time<dawn?dawn:cycle;
  const progress=(time-start)/(end-start);
  const smooth=progress*progress*(3-2*progress);
  const darkness=period==='day'?0:period==='night'?1:period==='dusk'?smooth:1-smooth;
  const lamp=period!=='day'&&!p.lampOff;
  const lit=period!=='day'&&(regions[s.region].places.some(site=>site.kind==='beacon'&&
    p.lights[site.id]&&distance(site.point,s.point)<=lightReach)||onLinkedLane(w));
  const radius=lit?sight:Math.round(sight-(sight-nightSight)*darkness);
  return {period,night:period==='night',darkness,progress,lamp,radius,lit,remaining:end-time};
}

export function canSeeAtSea(w:World,point:Point,light=daylight(w)){
  const s=w.ship,dx=point[0]-s.point[0],dy=point[1]-s.point[1],d2=dx*dx+dy*dy;
  if(d2<=light.radius**2)return true;
  if(!light.lamp||d2>sight*sight)return false;
  return dx*Math.cos(s.heading)+dy*Math.sin(s.heading)>=Math.cos(lampHalfAngle)*Math.sqrt(d2)-1e-8;
}

export function toggleBowLamp(w:World){
  const {progress:p,ship:s}=w;
  if(s.phase!=='sailing'||daylight(w).period==='day')return false;
  if(p.lampOff)delete p.lampOff;
  else p.lampOff=true;
  s.message=p.lampOff?'船头灯已熄。留意海面水迹，按 L 可再点亮。':'船头灯亮起，照向船头前方 '+sight+' 单位。';
  return true;
}

export function waitForLight(w:World){
  const {ship:s,progress:p}=w;
  if(s.region===village||s.phase!=='port'&&s.phase!=='ashore')return false;
  const towardsNight=daylight(w).period==='day';
  p.sunMs=towardsNight?night:0;
  // Waiting on an island changes the light without advancing the voyage.
  const passage=s.voyage.passage;
  if(passage)passage.active=passage.active.filter(event=>matchesWildlifeTime(event.kind,towardsNight?'night':'day'));
  s.message=towardsNight?'夜幕降临。出航后按 L 开关船头灯。':'天已放亮，海面视野恢复。';
  return true;
}

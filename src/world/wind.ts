import { worldGearTuning } from '../game/campaign.ts';
import { conditions, weatherAt } from '../game/weather.ts';
import { windHeading, windSections, windSpeed } from '../game/wind.ts';
import { regions } from './atlas.ts';
import { hazardousSeas } from './hazardous-seas.ts';
import { moonCurrent, onLinkedLane } from './lighthouse.ts';
import { cruisingSpeed, fastSail } from './ship-upgrades.ts';
import type { Point, Ship, World } from './types.ts';

export function windAt(s:Ship,point:Point) {
  const r=regions[s.region],index=Object.keys(regions).indexOf(r.id)+1;
  const fraction=Math.min(.999999,Math.max(0,(point[0]/r.width+point[1]/r.height)*.5));
  const reach=Math.floor(s.berthMs/12000),hazard=hazardousSeas[r.id];
  const bands=hazard?.kind==='wind-bands'?hazard.headings:undefined;
  const position=bands?Math.min(.999999,Math.max(0,point[0]/r.width)):fraction;
  const sections=bands?.length??windSections,edge=Math.round(position*sections)/sections;
  // Convert 12 chart units perpendicular to the front into sampling coordinates.
  const halfBand=bands?12/r.width:12*Math.hypot(.5/r.width,.5/r.height),offset=position-edge;
  const turning=edge>0&&edge<1&&Math.abs(offset)<halfBand;
  const headingAt=(p:number)=>bands?bands[Math.floor(p*sections)]:windHeading(s.seed,index,reach,p);
  let heading:number;
  if(turning){
    const before=headingAt(edge-.5/sections),after=headingAt(edge+.5/sections);
    // Interpolate the angle so opposite winds retain their drift. A half turn
    // always follows the same arc regardless of which side the ship enters from.
    const turn=(after-before+540)%360-180;
    const t=(offset+halfBand)/(2*halfBand);
    heading=(before+turn*t*t*(3-2*t)+360)%360;
  }else heading=headingAt(position);
  const forecast=hazard?.kind==='storm'?'storm':weatherAt(s.seed,index,Math.floor(s.berthMs/20000),s.difficulty,fraction).type;
  const type=bands&&forecast==='clear'?'overcast':forecast;
  const speed=bands&&type==='overcast'?conditions.overcast.windSpeed[1]:windSpeed(s.seed,index,reach,fraction,type);
  const band=bands?{number:Math.floor(position*sections)+1,total:sections,turning}:undefined;
  // The four fixed wind bands each get their own clear-weather draw, including at the turning edges.
  const clearSpeed=type==='clear'?speed:windSpeed(s.seed,index,reach,band?(band.number-.5)/windSections:fraction,'clear');
  return {heading,bearing:(heading-90)*Math.PI/180,type,speed,force:speed/conditions.storm.windSpeed[1],band,clearSpeed};
}

export function windFor(w:World) {
  const s=w.ship;
  const rigSpeed=cruisingSpeed(w.progress);
  const cruiseSpeed=s.voyage.towedSurvivor?rigSpeed*(1-worldGearTuning.towPenalty/100):rigSpeed;
  const fullDrive=cruiseSpeed*(s.boostUntil>s.voyage.ms?fastSail.multiplier:1);
  const wind=windAt(s,s.point);
  const calmSpeed=(s.voyage.calmUntil??0)>s.voyage.ms?wind.clearSpeed:undefined;
  return {...wind,current:moonCurrent(w),rigSpeed,cruiseSpeed,fullDrive,linked:onLinkedLane(w),calmSpeed};
}

type Wind=ReturnType<typeof windFor>;
const driftSpeed=(s:Ship,wind:Wind)=>s.anchorUntil>s.voyage.ms?0:(wind.calmSpeed??wind.speed)/4;

// Full ordinary propulsion along the bow, after removing the wind's own
// movement. Wind and current continue to carry a hull with its helm released.
function sailThrust(wind:Wind,heading:number,drift:number) {
  if(!drift)return wind.cruiseSpeed;
  const relative=wind.bearing-heading,alignment=Math.cos(relative);
  const following=Math.max(0,alignment);
  const localSpeed=wind.calmSpeed??wind.speed;
  const aided=wind.rigSpeed+localSpeed*following;
  const headLoss=localSpeed*Math.min(0,alignment)**2;
  const speed=wind.linked?aided*(1+.2*following)-.75*headLoss:aided-headLoss;
  const across=drift*Math.sin(relative);
  const thrust=Math.sqrt(speed*speed-across*across)-drift*alignment;
  return thrust*(wind.cruiseSpeed/wind.rigSpeed);
}

export function openWaterMotion(s:Ship,wind:Wind,drive:number) {
  const freeDrift=driftSpeed(s,wind);
  const fullDrift=wind.linked?freeDrift*2/3:freeDrift;
  const power=Math.min(1,drive/wind.cruiseSpeed);
  const drift=freeDrift+(fullDrift-freeDrift)*power;
  const ordinary=sailThrust(wind,s.heading,fullDrift);
  const forward=ordinary*power+Math.max(0,drive-wind.cruiseSpeed);
  const top=ordinary+(wind.fullDrive-wind.cruiseSpeed);
  const cos=Math.cos(s.heading),sin=Math.sin(s.heading);
  const dx=drift*Math.cos(wind.bearing)+(wind.current?.[0]??0);
  const dy=drift*Math.sin(wind.bearing)+(wind.current?.[1]??0);
  const velocity:Point=[forward*cos+dx,forward*sin+dy];
  const topSpeed=Math.hypot(top*cos+dx+(fullDrift-drift)*Math.cos(wind.bearing),top*sin+dy+(fullDrift-drift)*Math.sin(wind.bearing));
  return {velocity,speed:Math.hypot(...velocity),topSpeed};
}

// A blocked or sliding hull travels only the displacement the coast allows.
// Each new sailing position is a fresh point, so this reading expires on movement.
const coastalVelocities=new WeakMap<Point,Point>();
export function recordCoastalMotion(from:Point,to:Point,milliseconds:number) {
  const velocity:Point=[(to[0]-from[0])*1000/milliseconds,(to[1]-from[1])*1000/milliseconds];
  coastalVelocities.set(to,velocity);
  return velocity;
}
export function windMotion(s:Ship,wind:Wind) {
  const motion=openWaterMotion(s,wind,s.speed);
  const actual:Point|undefined=s.phase==='sailing'?coastalVelocities.get(s.point):[0,0];
  return actual?{velocity:actual,speed:Math.hypot(...actual),topSpeed:motion.topSpeed}:motion;
}

export function cruiseHeading(s:Ship,wind:Wind,course:number) {
  const drift=driftSpeed(s,wind)*(wind.linked?2/3:1);
  const crossCurrent=wind.current?wind.current[1]*Math.cos(course)-wind.current[0]*Math.sin(course):0;
  const cross=drift*Math.sin(wind.bearing-course)+crossCurrent;
  if(Math.abs(cross)<1e-8)return course;
  // Turning into the drift changes the sail's thrust. Find the heading at
  // which sideways propulsion cancels both wind and current along the route.
  const side=Math.sign(cross),extra=wind.fullDrive-wind.cruiseSpeed;
  let lo=0,hi=Math.PI/2;
  for(let i=0;i<16;i++){
    const angle=(lo+hi)/2,heading=course-side*angle;
    if((sailThrust(wind,heading,drift)+extra)*Math.sin(angle)<Math.abs(cross))lo=angle;
    else hi=angle;
  }
  return course-side*(lo+hi)/2;
}

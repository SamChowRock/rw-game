import { conditions, weatherAt } from '../game/weather.ts';
import { windHeading, windSections } from '../game/wind.ts';
import { regions } from './atlas.ts';
import { moonCurrent, onLinkedLane } from './lighthouse.ts';
import { cruisingSpeed, fastSail } from './ship-upgrades.ts';
import type { Point, Ship, World } from './types.ts';

// World units per second. Each rig keeps its rated speed in a beam wind.
const sailingSpeeds={
  clear:    {drift:2,   tailGain:.2,  headLoss:3},
  overcast: {drift:4.5, tailGain:.5,  headLoss:6},
  storm:    {drift:7.5, tailGain:.72, headLoss:9.5},
} as const;

export function windFor(w:World) {
  const s=w.ship,r=regions[s.region],index=Object.keys(regions).indexOf(r.id)+1;
  const fraction=Math.min(.999999,Math.max(0,(s.point[0]/r.width+s.point[1]/r.height)*.5));
  const reach=Math.floor(s.berthMs/12000),edge=Math.round(fraction*windSections)/windSections;
  // Convert 12 chart units perpendicular to the front into sampling coordinates.
  const halfBand=12*Math.hypot(.5/r.width,.5/r.height),offset=fraction-edge;
  let heading:number;
  if(edge>0&&edge<1&&Math.abs(offset)<halfBand){
    const before=windHeading(s.seed,index,reach,edge-.5/windSections);
    const after=windHeading(s.seed,index,reach,edge+.5/windSections);
    // Interpolate the angle so opposite winds retain their drift. A half turn
    // always follows the same arc regardless of which side the ship enters from.
    const turn=(after-before+540)%360-180;
    const t=(offset+halfBand)/(2*halfBand);
    heading=(before+turn*t*t*(3-2*t)+360)%360;
  }else heading=windHeading(s.seed,index,reach,fraction);
  const type=weatherAt(s.seed,index,Math.floor(s.berthMs/20000),s.difficulty,fraction).type;
  const cruiseSpeed=cruisingSpeed(w.progress);
  const fullDrive=cruiseSpeed*(s.boostUntil>s.voyage.ms?fastSail.multiplier:1);
  return {heading,bearing:(heading-90)*Math.PI/180,type,force:conditions[type].force,current:moonCurrent(w),cruiseSpeed,fullDrive,linked:onLinkedLane(w)};
}

type Wind=ReturnType<typeof windFor>;
const driftSpeed=(s:Ship,wind:Wind)=>s.anchorUntil>s.voyage.ms?0:sailingSpeeds[wind.type].drift;

// Full ordinary propulsion along the bow, after removing the wind's own
// movement. Wind and current continue to carry a hull with its helm released.
function sailThrust(wind:Wind,heading:number,drift:number) {
  if(!drift)return wind.cruiseSpeed;
  const relative=wind.bearing-heading,alignment=Math.cos(relative),profile=sailingSpeeds[wind.type];
  const following=Math.max(0,alignment);
  const aided=wind.cruiseSpeed+profile.tailGain*following;
  const headLoss=profile.headLoss*Math.min(0,alignment)**2;
  const speed=wind.linked?aided*(1+.2*following)-.75*headLoss:aided-headLoss;
  const across=drift*Math.sin(relative);
  return Math.sqrt(speed*speed-across*across)-drift*alignment;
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

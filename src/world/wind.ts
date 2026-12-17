import { conditions, weatherAt } from '../game/weather.ts';
import { wrapBearing } from '../game/helm.ts';
import { windHeading, windSections, windSpeed } from '../game/wind.ts';
import { actionRadius, regions, startPort, village } from './atlas.ts';
import { hazardousSeas } from './hazardous-seas.ts';
import { moonCurrent, onLinkedLane } from './lighthouse.ts';
import { trappedNet } from './passage-events.ts';
import { cruisingSpeed, fastSail, towingSpeed } from './ship-upgrades.ts';
import type { Point, Ship, World } from './types.ts';

export function seaBrakeActive(s:Ship){
  return (s.voyage.seaBrakeUntil??0)>s.voyage.ms;
}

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

const firstRaft=regions[village].places.find(place=>place.id==='西湾救生圈0')!;

// The pilot trims the sail on the approach to the first lifebuoy. This
// changes only the wind acting on this hull, never the forecast or sea.
export function firstSailWindLimit({ship:s,progress:p}:World){
  if(p.firstSailLesson!=='rescue'||p.tutorial||s.difficulty==='hard'||s.phase!=='sailing'||s.region!==village||
    s.lastPort!==startPort||s.voyage.keeper||s.point[0]>firstRaft.point[0]+actionRadius||
    Math.abs(s.point[1]-firstRaft.point[1])>actionRadius)return;
  return s.difficulty==='easy'?4:6;
}

export function windFor(w:World) {
  const s=w.ship;
  const rigSpeed=cruisingSpeed(w.progress);
  const cruiseSpeed=towingSpeed(rigSpeed,s.voyage);
  const fullDrive=cruiseSpeed*(s.boostUntil>s.voyage.ms?fastSail.multiplier:1);
  const wind=windAt(s,s.point);
  const calmSpeed=(s.voyage.calmUntil??0)>s.voyage.ms?wind.clearSpeed:undefined;
  return {...wind,current:moonCurrent(w),rigSpeed,cruiseSpeed,fullDrive,linked:onLinkedLane(w),calmSpeed,lessonLimit:firstSailWindLimit(w)};
}

type Wind=ReturnType<typeof windFor>;

// Angles are measured from the direction the wind comes FROM. Either
// 45-degree diagonal can be held with the keyboard as well as the helm.
export const tackAngle=Math.PI/4,tackTolerance=Math.PI/18,tackHoldMs=1000;
function tackSide(s:Ship,wind:Wind){
  if(s.helm===null||s.cruise||s.region===village||s.voyage.turnabout||s.boostUntil>s.voyage.ms||
     s.anchorUntil>s.voyage.ms||trappedNet(s)||seaBrakeActive(s))return 0;
  const offset=wrapBearing(s.heading-wind.bearing-Math.PI);
  if(Math.abs(Math.abs(offset)-tackAngle)>tackTolerance+1e-10)return 0;
  return offset<0?-1:1;
}
export function resetTack(s:Ship){
  const trim=s.voyage.trim;
  if(trim){trim.side=0;trim.heldMs=0;}
}
export function advanceTack(s:Ship,wind:Wind,dt:number){
  const trim=s.voyage.trim;
  if(!trim)return;
  const side=tackSide(s,wind);
  if(!side){resetTack(s);return;}
  trim.heldMs=Math.min(tackHoldMs,(side===trim.side?trim.heldMs:0)+dt);
  trim.side=side;
}
export function tackProgress(s:Ship,wind:Wind){
  const trim=s.voyage.trim;
  return trim?.side&&trim.side===tackSide(s,wind)?trim.heldMs/tackHoldMs:0;
}
function localWind(s:Ship,wind:Wind){
  if(s.anchorUntil>s.voyage.ms)return 0;
  const air=Math.min(wind.calmSpeed??wind.speed,wind.lessonLimit??Infinity);
  return s.voyage.trim?air*(1-2*tackProgress(s,wind)/3):air;
}

// A filled sail combines the boat's propulsion with the complete wind vector.
// With the helm released the bare hull drifts at a quarter of local wind speed.
// Taking the helm trims away adverse free drift as the sails fill; existing
// momentum is handled separately by advanceMotion, including when reversing.
function targetVelocity(wind:Wind,heading:number,drive:number,air:number,steering:boolean):Point {
  const power=Math.min(1,drive/wind.cruiseSpeed);
  const alignment=Math.cos(wind.bearing-heading);
  const following=Math.max(0,alignment);
  const windage=air*power*wind.cruiseSpeed/wind.rigSpeed;
  let downwind=windage,forward=drive;
  if(wind.linked&&air){
    // The lane shelters a third of the crosswind, recovers a quarter of
    // headwind loss and adds up to 20% to the ordinary following speed.
    downwind*=2/3;
    const alongFactor=alignment<0 ? .75 : 1;
    forward+=windage*alignment*(alongFactor-2/3)
      +.2*following*(power*wind.cruiseSpeed+windage*following);
  }
  downwind+=air/4*(1-power)*(steering?following:1);
  return [
    forward*Math.cos(heading)+downwind*Math.cos(wind.bearing)+(wind.current?.[0]??0),
    forward*Math.sin(heading)+downwind*Math.sin(wind.bearing)+(wind.current?.[1]??0),
  ];
}

export function openWaterMotion(s:Ship,wind:Wind,drive:number) {
  if(seaBrakeActive(s))return {velocity:[0,0] as Point,speed:0,topSpeed:0};
  const air=localWind(s,wind);
  const velocity=targetVelocity(wind,s.heading,drive,air,s.helm!==null||!!s.cruise);
  const topSpeed=Math.hypot(...targetVelocity(wind,s.heading,wind.fullDrive,air,true));
  return {velocity,speed:Math.hypot(...velocity),topSpeed};
}

// Bound both the change in speed and the change of velocity vector. A hull
// already under way can carve a turn, but cannot gain a gale's worth of
// speed just by swinging the bow or crossing a weather front.
export function advanceMotion(s:Ship,wind:Wind,initial:Point,initialDrive:number,meanDrive:number,dt:number):Point {
  const air=localWind(s,wind),steering=s.helm!==null||!!s.cruise;
  const target=targetVelocity(wind,s.heading,s.speed,air,steering);
  const before=Math.hypot(...initial),desired=Math.hypot(...target);
  const fast=s.boostUntil>s.voyage.ms||s.speed>wind.cruiseSpeed;
  // Ordinary 30-unit rigs can gain at most 9.6 units/s per second. The
  // higher fast-sail limit lets the two-second boost ramp take precedence.
  const acceleration=wind.cruiseSpeed*(fast?fastSail.multiplier:.32);
  const braking=fast||!air?wind.cruiseSpeed*2:22;
  const seconds=dt/1000;
  // Turning at speed needs more lateral force than braking in a straight
  // line. Once released, let the last few units of speed decay more gently.
  const turnRate=Math.max(braking,1.65*before);
  const coastRate=Math.max(6,Math.min(32,before*2));
  const limit=steering||fast||!air?turnRate:coastRate;
  const dx=target[0]-initial[0],dy=target[1]-initial[1];
  const distance=Math.hypot(dx,dy);
  const speedChange=desired-before;
  const maxChange=seconds*(speedChange>0?acceleration:braking);
  if(distance<=limit*seconds&&Math.abs(speedChange)<=maxChange){
    s.voyage.velocity=target;
    // Integrate uninterrupted straight-line propulsion exactly, including a
    // frame straddling the end of a ramp. Otherwise integrate both endpoints.
    const start=targetVelocity(wind,s.heading,initialDrive,air,steering);
    if(Math.hypot(start[0]-initial[0],start[1]-initial[1])<1e-8)
      return targetVelocity(wind,s.heading,meanDrive,air,steering);
  }else{
    const fraction=Math.min(limit*seconds/distance,speedChange===0?1:maxChange/Math.abs(speedChange));
    s.voyage.velocity=[initial[0]+dx*fraction,initial[1]+dy*fraction];
  }
  const next=s.voyage.velocity;
  return [(initial[0]+next[0])/2,(initial[1]+next[1])/2];
}

// A blocked or sliding hull travels only the displacement the coast allows.
// Each new sailing position is a fresh point, so this reading expires on movement.
const coastalVelocities=new WeakMap<Point,Point>();
export function recordCoastalMotion(from:Point,to:Point,milliseconds:number) {
  const velocity:Point=milliseconds>0?[(to[0]-from[0])*1000/milliseconds,(to[1]-from[1])*1000/milliseconds]:[0,0];
  coastalVelocities.set(to,velocity);
  return velocity;
}
export function windMotion(s:Ship,wind:Wind) {
  const motion=openWaterMotion(s,wind,s.speed);
  const underway=s.phase==='sailing'&&!trappedNet(s)&&!seaBrakeActive(s);
  const coast=underway?coastalVelocities.get(s.point):undefined;
  const velocity:Point=underway?coast??s.voyage.velocity??motion.velocity:[0,0];
  const coasting=underway&&!coast&&s.helm===null&&!s.cruise&&
    (s.speed>.05||Math.hypot(velocity[0]-motion.velocity[0],velocity[1]-motion.velocity[1])>.05);
  return {velocity,speed:Math.hypot(...velocity),topSpeed:motion.topSpeed,blocked:!!coast,coasting};
}

export function cruiseHeading(s:Ship,wind:Wind,course:number) {
  const air=localWind(s,wind),cos=Math.cos(course),sin=Math.sin(course);
  const crossCurrent=wind.current?wind.current[1]*cos-wind.current[0]*sin:0;
  const crossWind=air*wind.cruiseSpeed/wind.rigSpeed*Math.sin(wind.bearing-course);
  const cross=(wind.linked?crossWind*2/3:crossWind)+crossCurrent;
  if(Math.abs(cross)<1e-8)return course;
  if(!wind.linked)return course-Math.asin(Math.max(-1,Math.min(1,cross/wind.fullDrive)));
  // The lane's tailwind bonus depends on the corrected heading itself.
  const side=Math.sign(cross);
  let lo=0,hi=Math.PI/2;
  for(let i=0;i<18;i++){
    const angle=(lo+hi)/2;
    const [x,y]=targetVelocity(wind,course-side*angle,wind.fullDrive,air,true);
    if((y*cos-x*sin)*side>0)lo=angle;
    else hi=angle;
  }
  return course-side*(lo+hi)/2;
}

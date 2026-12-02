import {distance,segmentFraction,sight} from '../src/world/atlas.ts';
import {steer} from '../src/world/sailing.ts';
import type {Point,World} from '../src/world/types.ts';
import {cruiseHeading,windFor} from '../src/world/wind.ts';

// First positive seed per departure with clear or overcast beam or following winds
// at 33 equally spaced points on each port-to-strait leg (normal difficulty).
export const fairPassageWinds:Readonly<Record<string,number>>={
  深水渡:1,观星港:13,避礁埠:6,东望埠:35,外环埠:9,长帆渡:5,
};

// Aim half a sight radius down the line and crab into the observed crosswind.
// A distant harbor alone gives too little feedback about sideways displacement.
export function steerAlong(w:World,from:Point,to:Point){
  const here=w.ship.point,length=distance(from,to);
  const ahead=length?Math.min(1,segmentFraction(here,from,to)+sight/(2*length)):1;
  const dx=from[0]+(to[0]-from[0])*ahead-here[0],dy=from[1]+(to[1]-from[1])*ahead-here[1];
  steer(w,cruiseHeading(w.ship,windFor(w),Math.atan2(dy,dx)));
}

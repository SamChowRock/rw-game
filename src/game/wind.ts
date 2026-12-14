import { conditions, type Weather } from './weather.ts';

export const windSections=5;
export const trimLimit=.032;
export type Trim=-1|0|1;

// Only hide a component when the relative angle rounds to an exact axis on the compass.
export function relativeWindLabel(angle:number) {
  const along=Math.cos(angle), across=Math.sin(angle);
  const threshold=Math.sin(Math.PI/360);
  if (Math.abs(across)<threshold) return along>0 ? '顺风助推' : '逆风受阻';
  const effect=Math.abs(along)<threshold ? '横风' : along>0 ? '助推' : '受阻';
  return effect+(across>0 ? ' · 偏向右舷' : ' · 偏向左舷');
}

export function mixWindSeed(n:number) {
  n=Math.imul(n^(n>>>16),0x21f0aaad);
  n=Math.imul(n^(n>>>15),0x735a2d97);
  return (n^(n>>>15))>>>0;
}

function windSample(seed:number,level:number,reach:number,f:number) {
  const sector=Math.max(0,Math.min(windSections-1,Math.floor((f+1e-10)*windSections)));
  return mixWindSeed(seed^Math.imul(level,0x85ebca77)^Math.imul(reach+1,0xc2b2ae3d)^Math.imul(sector+1,0x9e3779b1));
}

// Bearings point downwind. A separate draw keeps wind speed independent of direction.
export function windHeading(seed:number,level:number,reach:number,f:number) {
  return (windSample(seed,level,reach,f)&7)*45;
}

export function windSpeed(seed:number,level:number,reach:number,f:number,weather:Weather) {
  const [min,max]=conditions[weather].windSpeed;
  return min+windSample(seed^0x6d2b79f5,level,reach,f)%(max-min+1);
}

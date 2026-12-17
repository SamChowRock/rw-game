import { regions } from './atlas.ts';
import type { Exit, Point, Progress, Ship } from './types.ts';

// Distance travelled into oncoming waves per extra point of provisions.
// The same water affects every ship, whatever fittings it carries.
const waters:Readonly<Partial<Record<string,number>>>={
  裂冰峡:20,黑帆海峡:20,碎浪群礁:20,长雷洋:12,回风海:8,
};
export const entryInset=8,headSeaDepth=720,crossSeaUnits=100;
export const unitsPerSupply=(sea:string)=>waters[sea]??0;
export function headSea(s:Ship){
  const id=s.voyage.headSea;
  if(!id)return;
  const mouth=regions[s.region].exits.find(exit=>exit.id===id),units=unitsPerSupply(s.region);
  if(!mouth||!units)return;
  const remaining=Math.max(0,headSeaDepth-headSeaProgress(mouth,s.point));
  return {mouth,units,remaining,minimum:remaining/units};
}

export function headSeaProgress(mouth:Exit,p:Point){
  const [nx,ny]=mouth.normal;
  return (mouth.point[0]-p[0])*nx+(mouth.point[1]-p[1])*ny-entryInset;
}
function cost(mouth:Exit,units:number,dx:number,dy:number){
  const [nx,ny]=mouth.normal;
  return Math.max(0,-nx*dx-ny*dy)/units+Math.abs(ny*dx-nx*dy)/crossSeaUnits;
}
export function headSeaRate(s:Ship){
  const band=headSea(s),v=s.voyage.velocity;
  return band&&v?cost(band.mouth,band.units,...v):0;
}

// Only charge the portion of this displacement inside the wave front.
// Steering back toward the entrance avoids fighting the current.
export function headSeaCost(mouth:Exit,units:number,a:Point,b:Point){
  const before=headSeaProgress(mouth,a),after=headSeaProgress(mouth,b);
  if(before>=headSeaDepth)return 0;
  const fraction=after>headSeaDepth?(headSeaDepth-before)/(after-before):1;
  return fraction*cost(mouth,units,b[0]-a[0],b[1]-a[1]);
}

export function hasSailed(p:Progress,id:string){
  return p.visited.includes(id)&&!p.unfinishedSeas?.includes(id);
}

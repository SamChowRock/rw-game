import type { Point } from './waters.ts';
import type { Contact, Site } from './enemies.ts';
export const reloadTime=8000, roundsPerCrate=3, shotSpeed=.22, shotLife=1050, netLife=7000;
export const shipTier=(level:number)=>level<=3?1:level<=7?2:3;
export const snareTime=(tier:number)=>[0,3600,2400,1200][tier];
export type Shot={origin:Point;direction:Point;at:number};
export type FishingState={shots:Shot[]; rounds:[number,number]; reloadAt:number; pirateHits:number;
  net:{point:Point;at:number}|null; snaredUntil:number; escaped:boolean; evadedShell:boolean};
export function fishingState():FishingState {
  return {shots:[],rounds:[0,0],reloadAt:0,pirateHits:0,net:null,snaredUntil:0,escaped:false,evadedShell:false};
}
export function shotPoint(shot:Shot,time:number):Point {
  const distance=Math.max(0,time-shot.at)*shotSpeed;
  return [shot.origin[0]+distance*shot.direction[0],shot.origin[1]+distance*shot.direction[1]];
}
function touches(a:Point,b:Point,radius:number) {
  const dx=b[0]-a[0],dy=b[1]-a[1],length=dx*dx+dy*dy;
  const t=length ? Math.max(0,Math.min(1,-(a[0]*dx+a[1]*dy)/length)) : 0;
  return (a[0]+dx*t)**2+(a[1]+dy*t)**2<=radius**2;
}
const relative=(p:Point,q:Point):Point=>[p[0]-q[0],p[1]-q[1]];
export function fishTick(state:Pick<FishingState,'shots'|'pirateHits'|'net'|'snaredUntil'>, site:Site|null, contact:Contact|null, next:Contact|null, tier:number, now:number,previous:number) {
  let {pirateHits,net,snaredUntil}=state;
  if (net && now-net.at>netLife) net=null;
  const before=contact?.position ?? site?.home, after=next?.position ?? site?.home;
  const target=site?.kind==='pirate' && before && after && pirateHits<tier;
  if (target && net && contact && touches(relative(before,net.point),relative(after,net.point),25)) {
    snaredUntil=now+snareTime(tier);net=null;
  }
  const shots=state.shots.filter(shot=>{
    if (shot.at>now) return true;
    if (target && pirateHits<tier &&
        touches(relative(shotPoint(shot,Math.max(previous,shot.at)),before),
          relative(shotPoint(shot,Math.min(now,shot.at+shotLife)),after),13)) {
      pirateHits++;return false;
    }
    return now<shot.at+shotLife;
  });
  return {pirateHits,net,snaredUntil,shots};
}

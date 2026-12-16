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
export interface FishingTarget {
  before:Point; after:Point; atSea:boolean; hits:number; snaredUntil:number; maxHp?:number; tier?:number;
}

// First intersection along the relative motion of a projectile and a moving hull.
function firstTarget(targets:FishingTarget[],maxHits:number,from:Point,to:Point,radius:number,start=0,end=1) {
  let first:FishingTarget|undefined, earliest=Infinity;
  for(const target of targets){
    if(target.hits>=(target.maxHp??maxHits))continue;
    const vx=target.after[0]-target.before[0],vy=target.after[1]-target.before[1];
    const x=from[0]-target.before[0]-vx*start,y=from[1]-target.before[1]-vy*start;
    const dx=to[0]-from[0]-vx*(end-start),dy=to[1]-from[1]-vy*(end-start);
    const outside=x*x+y*y-radius*radius;
    let t=0;
    if(outside>0){
      const dot=x*dx+y*dy,length=dx*dx+dy*dy,disc=dot*dot-length*outside;
      if(dot>=0||disc<0)continue;
      t=(-dot-Math.sqrt(disc))/length;
    }
    if(t<=1 && t<earliest){first=target;earliest=t;}
  }
  return first;
}

// Resolve all hulls together so a fish or a single-use net can catch just one.
export function resolveFishingGear(state:Pick<FishingState,'shots'|'net'>,targets:FishingTarget[],tier:number,now:number,previous:number) {
  let net=state.net;
  if(net && now-net.at>netLife)net=null;
  if(net){
    const caught=firstTarget(targets.filter(t=>t.atSea),tier,net.point,net.point,25);
    if(caught){caught.snaredUntil=now+snareTime(caught.tier??tier);net=null;}
  }
  const shots=state.shots.filter(shot=>{
    if(shot.at>now)return true;
    const start=Math.max(previous,shot.at),end=Math.min(now,shot.at+shotLife);
    if(end<start)return false;
    const span=now-previous||1;
    const hit=firstTarget(targets,tier,shotPoint(shot,start),shotPoint(shot,end),13,
      (start-previous)/span,(end-previous)/span);
    if(hit){hit.hits++;return false;}
    return now<shot.at+shotLife;
  });
  return {net,shots};
}

export function fishTick(state:Pick<FishingState,'shots'|'pirateHits'|'net'|'snaredUntil'>, site:Site|null, contact:Contact|null, next:Contact|null, tier:number, now:number,previous:number) {
  const target=site?.kind==='pirate'?{before:contact?.position??site.home,after:next?.position??site.home,
    atSea:!!contact,hits:state.pirateHits,snaredUntil:state.snaredUntil}:undefined;
  const gear=resolveFishingGear(state,target?[target]:[],tier,now,previous);
  return {...gear,pirateHits:target?.hits??state.pirateHits,snaredUntil:target?.snaredUntil??state.snaredUntil};
}

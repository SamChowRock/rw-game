import { fish, type Skill } from '../game/campaign.ts';
import { distance, harborReef, sight, startPort } from './atlas.ts';
import type { Progress, World } from './types.ts';

export const reefBeacon='双帆灯';
export const chargedBeacon='帆羽灯';
export const breakerPorts:Readonly<Record<string,string>>={浪齿灯:'珊瑚港',回声灯:'鹰嘴渡'};
const breakerBerths=new Set(Object.values(breakerPorts));
export const atBreakerPort=({ship:s}:World)=>s.phase==='port'&&!!s.berth&&breakerBerths.has(s.berth);

export function harborReefOpen(p:Progress){
  return p.harborReefCleared===true||p.ports.includes(harborReef.port);
}

export function sightedHarborReef(w:World){
  if(w.ship.region!==harborReef.region||harborReefOpen(w.progress))return;
  const gap=distance(w.ship.point,harborReef.point);
  if(gap<=sight)return gap;
}

export function firstOutfitDue(w:World){
  const p=w.progress;
  // Saves that finished the old tour may still need their original post-acceptance lesson.
  return !!p.pilotLessons&&!p.pilotLessons.outfit&&!p.tutorial&&w.ship.phase==='port'&&w.ship.berth===startPort&&
    (p.pilotIntroPending==='outfit'||!p.pilotIntroPending&&p.quests['main-first']==='active');
}

export function passageSpare(w:World):Skill|undefined {
  const {ship:s,progress:p}=w;
  if(firstOutfitDue(w)&&!s.inventory.turtle)return 'turtle';
  if(s.phase==='port'&&(s.berth==='南帆港'||s.berth==='浮标站')&&
    p.quests['main-first']==='claimed'&&!p.lights[reefBeacon]&&!s.inventory.turtle)return 'turtle';
  if(atBreakerPort(w)&&
    p.quests['main-shoal-marks']==='claimed'&&!harborReefOpen(p)&&!s.inventory.breaker)return 'breaker';
  if((s.phase==='port'&&s.berth==='弦月渡'||s.phase==='ashore'&&s.berth==='弦沙岛')&&
    p.quests['main-thunder']==='claimed'&&!p.lights[chargedBeacon]&&!s.charge&&!s.inventory.ray)return 'ray';
}

export function takePassageSpare(w:World){
  const id=passageSpare(w);
  if(!id)return false;
  w.ship.inventory[id]++;
  w.ship.message='已补领'+fish[id].name+' ×1。可在背包装配。';
  return true;
}

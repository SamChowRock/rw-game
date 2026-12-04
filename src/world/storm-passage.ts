import { mixWindSeed } from '../game/wind.ts';
import { distance, regions, village, westBayLamp } from './atlas.ts';
import { hazardousSeas } from './hazardous-seas.ts';
import { litTideGate } from './lighthouse.ts';
import type { Exit, Ship, World } from './types.ts';
import { windAt } from './wind.ts';

// Percent chance of a damaging wave at the mouth on the departing side.
export function stormPassageRisk(w:World,mouth:Exit) {
  const wind=windAt(w.ship,mouth.point);
  if(wind.type!=='storm')return 0;
  const [nx,ny]=mouth.normal;
  const following=nx*Math.cos(wind.bearing)+ny*Math.sin(wind.bearing);
  const lamp=mouth.id==='引航水道'?westBayLamp.id:mouth.id;
  return Math.round(40-15*following)-(w.progress.lights[lamp]?10:0);
}

export function nearbyPassage(w:World) {
  const s=w.ship,r=regions[s.region];
  if(s.region===village&&w.progress.quests['main-first']!=='claimed')return;
  const gate=litTideGate(r,w.progress.lights);
  const mouths=gate?[...r.exits,gate.mouth]:r.exits;
  let nearest:Exit|undefined,gap=200;
  for(const mouth of mouths){
    const d=distance(s.point,mouth.point);
    if(d<=gap){nearest=mouth;gap=d;}
  }
  if(nearest)return {mouth:nearest,name:gate&&nearest===gate.mouth?gate.mark.name:nearest.id};
}

export function stormPassageWarning(w:World,approach=nearbyPassage(w)) {
  if(!approach)return '';
  const risk=stormPassageRisk(w,approach.mouth);
  if(!risk)return '';
  const permanent=hazardousSeas[w.ship.region]?.kind==='storm';
  return approach.name+' · '+(permanent?'常年暴雨':'峡口暴雨')+'，遇浪风险 '+risk+'%，可能沉船。'+
    (permanent?'可靠岸等顺风再过峡。':'可继续过峡或靠岸等风。');
}

// Only an actual storm crossing consumes a draw. Waiting, warnings and
// rendering never advance the sequence kept in the voyage snapshot.
export function stormWaveDamage(s:Ship,risk:number) {
  if(!risk)return 0;
  const crossing=(s.voyage.stormPassages??0)+1;
  s.voyage.stormPassages=crossing;
  const roll=mixWindSeed(s.seed^Math.imul(crossing,0x9e3779b1)^0xa511e9b3)/0x100000000*100;
  if(roll<risk/5)return 12;
  return roll<risk?6:0;
}

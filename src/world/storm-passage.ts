import { aids } from '../game/campaign.ts';
import { mixWindSeed } from '../game/wind.ts';
import { distance, regions, village, westBayLamp } from './atlas.ts';
import { hazardousSeas } from './hazardous-seas.ts';
import { litTideGate } from './lighthouse.ts';
import { holdShortfall } from './ship-upgrades.ts';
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

// A tidal shortcut and its ordinary strait share a beacon, but have separate mouths.
function mouthId(s:Ship,mouth:Exit){
  const gate=regions[s.region].tideGate;
  return gate?.mouth===mouth?gate.mark.id:mouth.id;
}

export function braceForPassage(w:World){
  const s=w.ship,approach=nearbyPassage(w);
  const shortage=approach&&holdShortfall(w,approach.mouth.to);
  if(shortage){s.message=shortage;return false;}
  if(!approach||!stormPassageRisk(w,approach.mouth)){
    s.message='驶近出现暴雨警报的峡口后可压舱。';
    return false;
  }
  s.voyage.ballastGuard={region:s.region,mouth:mouthId(s,approach.mouth),until:s.voyage.ms+aids.ballast.duration};
  s.message='已压舱，6 秒内穿过'+approach.name+'可减半浪击伤害。';
  return true;
}

// Only an actual storm crossing consumes a draw. Waiting, warnings and
// rendering never advance the sequence kept in the voyage snapshot.
export function passageBraced(s:Ship,mouth:Exit){
  const guard=s.voyage.ballastGuard;
  return !!guard&&guard.region===s.region&&guard.mouth===mouthId(s,mouth)&&s.voyage.ms<=guard.until;
}
export function stormWaveDamage(s:Ship,mouth:Exit,risk:number) {
  const braced=passageBraced(s,mouth);
  delete s.voyage.ballastGuard;
  if(!risk)return 0;
  const crossing=(s.voyage.stormPassages??0)+1;
  s.voyage.stormPassages=crossing;
  const roll=mixWindSeed(s.seed^Math.imul(crossing,0x9e3779b1)^0xa511e9b3)/0x100000000*100;
  const damage=roll<risk/5?12:roll<risk?6:0;
  return braced?damage/2:damage;
}

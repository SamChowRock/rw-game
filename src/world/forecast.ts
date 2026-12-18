import { gear, isAid, type Gear } from '../game/campaign.ts';
import { conditions } from '../game/weather.ts';
import { bearing, distance, harborReef, regions, routeRadius, segmentFraction, village } from './atlas.ts';
import { waveSupplyWarning } from './hazardous-seas.ts';
import { trackedItinerary } from './itineraries.ts';
import { compassName } from './labels.ts';
import { litTideGate } from './lighthouse.ts';
import { atBreakerPort, chargedBeacon, harborReefOpen, passageSpare, reefBeacon } from './passage-gear.ts';
import { recommendedHold, shipLimit } from './ship-upgrades.ts';
import { stormPassageRisk } from './storm-passage.ts';
import { chartShowsPlace, destinationRoute } from './survey.ts';
import type { Exit, Point, World } from './types.ts';
import { windAt } from './wind.ts';

function describe(wind:ReturnType<typeof windAt>){
  return conditions[wind.type].name+' · 风吹向'+compassName(wind.heading)+' · 风速 '+wind.speed;
}

function knownMouths(w:World){
  const {ship:s,progress:p}=w,r=regions[s.region],known=p.charts[s.region]?.places??[];
  const navigation=destinationRoute(p,s),destination=navigation?.marker;
  const local=destination?.region===s.region?destination.point:undefined;
  const beacon=local&&r.places.find(place=>place.kind==='beacon'&&distance(local,place.point)<1e-6);
  const first=navigation?navigation.exit?.id??beacon?.id:trackedItinerary(w)?.nextStop;
  const mouths:{exit:Exit;name:string}[]=[];
  for(const exit of r.exits){
    if(exit.id==='引航水道'&&p.quests['main-first']!=='claimed')continue;
    if(known.includes('航口/'+exit.id)||p.crossings.includes(exit.id))
      mouths.push({exit,name:exit.id});
  }
  const gate=litTideGate(r,p.lights);
  if(gate&&known.includes(gate.mark.id))mouths.push({exit:gate.mouth,name:gate.mark.name});
  const order=(e:Exit)=>e.id===first||local&&distance(local,e.point)<1?-1:distance(s.point,e.point);
  mouths.sort((a,b)=>order(a.exit)-order(b.exit));
  return {local,mouths};
}

// Crossings reset the berth clock and place the hull eight units inside
// the opposite end. A pilot can report that coast only after visiting it.
function across(w:World,exit:Exit){
  const {ship:s,progress:p}=w,r=regions[exit.to];
  if(!p.visited.includes(r.id)||!p.crossings.includes(exit.id))return [];
  const other=regions[s.region].tideGate?.mouth===exit?r.tideGate?.mouth:r.exits.find(e=>e.id===exit.id);
  if(!other)return [];
  const point:Point=[other.point[0]-8*other.normal[0],other.point[1]-8*other.normal[1]];
  return [r.id+'入口 · '+describe(windAt({...s,region:r.id,berthMs:0},point))];
}

function suggest(w:World,target:Point|undefined,storm:boolean,wind:ReturnType<typeof windAt>){
  const {ship:s,progress:p}=w,r=regions[s.region];
  const pair=(advice:string,...items:[Gear,Gear])=>({advice,items});
  const spareHammer=p.quests['main-shoal-marks']==='claimed'&&atBreakerPort(w);
  if(!harborReefOpen(p)&&(s.region===harborReef.region||p.quests['main-breakers']==='active'||spareHammer))
    return pair('浪齿埠封港礁未清，先带破礁锤。','breaker','soundReefs');
  if(!p.lights[chargedBeacon]&&!s.charge&&(p.quests['main-return-lamps']==='active'||
    p.quests['main-thunder']==='claimed'&&(r.id==='月牙环礁'||r.id==='回风海')))
    return pair('帆羽灯首次发信需要蓄能。','ray','seaBrake');
  if(p.quests['main-first']==='claimed'&&!p.lights[reefBeacon]&&p.quests['main-inner']!=='claimed')
    return pair('双帆灯的浮台搁礁，须展开龟甲护板才能点灯。','turtle','cruise');
  if(s.region===village&&!p.lights['湾口灯'])
    return pair('哨岛航段可用护板挡下首轮。','turtle','sailfish');
  if(storm&&s.voyage.headSea)return pair('逆浪中无法集雨。返航过峡前可压舱减伤。','ballast','windlass');
  if(storm)return pair('峡口暴雨，入峡前集雨补给，过峡时压舱减伤。','ballast','waterBag');
  if(target&&wind.speed>=18&&Math.cos(wind.bearing-bearing(s.point,target))<-.5)
    return pair('起航遇强逆风，可抵消风力或加速。','windlass','sailfish');
  // Only use charted features for the corridor. Hidden reefs and castaways
  // stay hidden even when the player asks the pilot about equipment.
  const along=r.places.filter(place=>{
    if(!['reef','raft','port'].includes(place.kind)||!chartShowsPlace(p,r.id,place))return false;
    if(!target)return distance(s.point,place.point)<=1500;
    const t=segmentFraction(place.point,s.point,target);
    return distance(place.point,[s.point[0]+t*(target[0]-s.point[0]),s.point[1]+t*(target[1]-s.point[1])])<=routeRadius;
  });
  if(along.filter(place=>place.kind==='reef'&&(s.phase==='port'||!s.voyage.cleared.includes(place.id))).length>=2)
    return pair('已测航段礁石密集，先探礁再清礁。','soundReefs','breaker');
  if(target&&distance(s.point,target)>=1800&&!along.some(place=>place.kind==='port'&&
    distance(s.point,place.point)>routeRadius&&distance(target,place.point)>routeRadius))
    return pair('长航段中途未见已知港口，预留补给修船。','cruise','patchHull');
  if(along.filter(place=>place.kind==='raft').length>=2)
    return pair('附近有多位遇险者，可远接或满舱放艇。','dolphin','rescueBoat');
  return pair('沿线巡航，开阔处可用快帆。','cruise','sailfish');
}

function gearLabel(w:World,id:Gear){
  const {ship:s,progress:p}=w,slot=s.loadout.indexOf(id);
  const status=slot>=0?'槽'+(slot+1):passageSpare(w)===id?'可补领':
    isAid(id)?p.aids.includes(id)?'已学':'未学':s.inventory[id]?'×'+s.inventory[id]:'未持有';
  return gear[id].name+'（'+status+'）';
}

export function sailingForecast(w:World,adjacent=false){
  const s=w.ship,wind=windAt(s,s.point);
  const {local,mouths}=knownMouths(w);
  const details=mouths.slice(0,2).map(({exit,name})=>{
    const risk=stormPassageRisk(w,exit);
    const text=name+' · '+describe(windAt(s,exit.point))+(risk?' · 遇浪 '+risk+'%':'');
    return {risk,text};
  });
  // Show hold advice for every charted mouth, even beyond the two weather reports.
  const capacity=shipLimit(w,'supplies');
  const holds=mouths.flatMap(({exit,name})=>{
    const recommended=recommendedHold(exit.to);
    if(!recommended)return [];
    const warning=capacity>=recommended?waveSupplyWarning(w,exit.to):'';
    return [{name,recommended,capacity,warning}];
  });
  const target=local??mouths[0]?.exit.point;
  const storm=!!details[0]?.risk&&(!local||distance(local,mouths[0].exit.point)<=routeRadius);
  const {advice,items}=suggest(w,target,storm,wind);
  return {weather:describe(wind),heading:wind.heading,passages:details.map(detail=>detail.text),holds,
    adjacent:adjacent?mouths.flatMap(({exit})=>across(w,exit)).slice(0,2):[],
    gear:items.map(id=>gearLabel(w,id)),items,advice};
}

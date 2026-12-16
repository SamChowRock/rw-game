import { damageHull } from './hull-damage.ts';
import { enemyTick, enemyUpdate, type Contact, type EnemyState, type Site } from '../game/enemies.ts';
import { resolveFishingGear } from '../game/fishing.ts';
import { distance, regions, westBayLamp, westBayLookout } from './atlas.ts';
import { pirateCombat, pirateRange } from './pirates.ts';
import type { Region, Ship, Point, World } from './types.ts';

export const shellFuseMs=1800;
export const shellRadius=12;
export const lookoutRules={
  range:150,warningRange:250,radius:11,splashMs:600,coverMs:1000,
  dense:{name:'密集齐射',rounds:8,trackingMs:400,flightMs:900,reloadMs:600,offsets:[[-16,-10],[0,0],[16,10]]},
  sparse:{name:'零星单发',rounds:3,trackingMs:1400,flightMs:2600,reloadMs:1400,offsets:[[0,0]]},
  damage:{easy:{opening:1,dense:2,sparse:1},normal:{opening:2,dense:3,sparse:2},hard:{opening:3,dense:4,sparse:3}},
} as const;
interface VolleyPattern {
  name:string; rounds:number; trackingMs:number; flightMs:number; reloadMs:number;
  offsets:readonly (readonly [number,number])[];
}
interface Battery {
  range:number; fire:VolleyPattern; damage:{easy:number;normal:number;hard:number};
}
const outerVolley:VolleyPattern={
  name:'交替齐射',rounds:6,trackingMs:600,flightMs:1400,reloadMs:800,offsets:lookoutRules.dense.offsets,
};
const heavy={easy:3,normal:4,hard:5};
const batteries:Readonly<Partial<Record<string,Battery>>>={
  冰壁炮台:{range:180,fire:{...outerVolley,name:'重炮连射',trackingMs:0,flightMs:shellFuseMs,offsets:[[0,0]]},damage:heavy},
  白礁炮台:{range:180,fire:outerVolley,damage:{easy:2,normal:3,hard:4}},
  雷岬炮台:{range:185,fire:outerVolley,damage:heavy},
  双岬炮台:{range:180,fire:outerVolley,damage:heavy},
};
const enemyRanges=new Map<string,number>();
const volleyForts=new Map<string,Region['places'][number]>();
for(const r of Object.values(regions)){
  for(const p of r.places){
    if(p.kind==='pirate')enemyRanges.set(p.id,pirateRange);
    if(p.kind==='fort'&&(p.id===westBayLookout||batteries[p.id])){
      enemyRanges.set(p.id,batteries[p.id]?.range??lookoutRules.range);
      volleyForts.set(r.id,p);
    }
  }
}
export const enemyRange=(id:string)=>enemyRanges.get(id)??90;

function volleyRound(w:World,id:string,round:number) {
  const battery=batteries[id];
  if(battery){
    const fire=battery.fire;
    // Alternate the hull and its projected course. The ice gun leads with a ranging shot.
    const lead=round%2===(id==='冰壁炮台'?1:0);
    return {fire,covering:false,fuse:fire.trackingMs+fire.flightMs,damage:battery.damage[w.ship.difficulty],lead};
  }
  const dark=!w.progress.lights[westBayLamp.id];
  const fire=dark?lookoutRules.dense:lookoutRules.sparse;
  const covering=dark&&round===1;
  const fuse=covering?lookoutRules.coverMs:fire.trackingMs+fire.flightMs;
  const damage=lookoutRules.damage[w.ship.difficulty][covering?'opening':dark?'dense':'sparse'];
  return {fire,covering,fuse,damage,lead:false};
}
function volleyTargets([x,y]:Point,fire:VolleyPattern):Point[] {
  return fire.offsets.map(([dx,dy])=>[x+dx,y+dy]);
}
export function approachingBattery(w:World) {
  const s=w.ship;
  const p=volleyForts.get(s.region);
  if(!p||s.voyage.enemies[p.id]?.confronted||p.id===westBayLookout&&w.progress.lights[westBayLamp.id])return;
  const warningRange=p.id===westBayLookout?lookoutRules.warningRange:enemyRange(p.id)+100;
  if(distance(s.point,p.point)<=warningRange)return p.name;
}

export function batteryShot(w:World) {
  const s=w.ship,id=s.enemyId;
  if(!id)return;
  const c=s.contact,volley=s.voyage.enemies[id]?.volley;
  if(!c||!volley)return;
  const {fire,covering,fuse,damage}=volleyRound(w,id,volley.round);
  const elapsed=Math.max(0,s.voyage.ms-c.since);
  const phase=c.phase==='impact'?'impact':covering?'covering':elapsed<fire.trackingMs?'tracking':'locked';
  return {source:id===westBayLookout?'哨岛':id,phase,fire,contact:c,round:volley.round,damage,targets:volleyTargets(c.target,fire),elapsedMs:elapsed,
    progress:Math.min(1,elapsed/fuse),remainingMs:Math.max(0,fuse-elapsed)} as const;
}

// The tutorial also queries the west-bay encounter independently of outer-sea artillery.
export function approachingLookout(w:World){
  return approachingBattery(w)===westBayLookout;
}
export function lookoutShot(w:World){
  if(w.ship.enemyId===westBayLookout)return batteryShot(w);
}

export function quietWestBayLookout(s:Ship) {
  const c=s.contact,volley=s.voyage.enemies[westBayLookout]?.volley;
  if(s.enemyId!==westBayLookout||!c||!volley)return;
  const spent=c.phase==='impact'&&volley.round>=lookoutRules.dense.rounds;
  if(spent||distance(s.point,c.position)>lookoutRules.range){
    s.contact=null;s.enemyId=null;
    return;
  }
  volley.round=1;
  s.contact={phase:'warning',position:c.position,target:[...s.point],since:s.voyage.ms};
}

function cannonHit(s:Ship,damage:number,attack:string) {
  if(s.shield){
    s.shield=false;
    s.message='龟甲护板挡住'+attack+'，免受 '+damage+' 点船体伤害。';
    return;
  }
  const loss=damageHull(s,damage);
  s.message=attack+'命中，船体损失 '+loss+' 点。';
}

function advanceVolley(w:World,id:string,site:Site,now:number,velocity:Point):Contact|null {
  const s=w.ship;
  const record=s.voyage.enemies[id]??={confronted:true,hits:[]};
  const volley=record.volley??={round:0};
  record.confronted=true;
  const c=s.contact;
  const round=!c||c.phase==='impact'?volley.round+1:volley.round;
  const {fire,covering,fuse,damage,lead}=volleyRound(w,id,round);
  const aim=():Point=>lead?[s.point[0]+velocity[0]*fire.flightMs/1000,s.point[1]+velocity[1]*fire.flightMs/1000]:[...s.point];
  if(!c||c.phase==='impact') {
    if(c) {
      const last=volley.round>=fire.rounds;
      if(now-c.since<(last?lookoutRules.splashMs:fire.reloadMs))return c;
      if(last)return null;
      if(distance(s.point,site.home)>site.radius) {
        s.message='已驶离'+id+'，炮声渐远。';
        return null;
      }
    }
    volley.round++;
    return {phase:'warning',position:site.home,target:aim(),since:now};
  }
  const elapsed=now-c.since;
  if(elapsed<fuse){
    if(covering||elapsed<=fire.trackingMs)return {...c,target:aim()};
    return c;
  }
  const target:Point=covering?[...s.point]:c.target;
  if(volleyTargets(target,fire).some(p=>distance(s.point,p)<=lookoutRules.radius)) {
    cannonHit(s,damage,(id===westBayLookout?'哨岛':id)+fire.name);
  }else{
    s.voyage.evadedShell=true;
    s.message='已驶出红圈，炮弹落空。';
  }
  if(volley.round>=fire.rounds)s.message+=id+'炮声停了。';
  return {...c,target,phase:'impact',since:now};
}

function fortUpdate(state:EnemyState,site:Site,now:number,ship:Point,projected:Point,damage:number):EnemyState {
  const c=state.contact;
  if(c?.phase==='warning') {
    if(now-c.since<shellFuseMs) return state;
    const hit=distance(ship,c.target)<=shellRadius;
    return {...state,enemyDamage:hit?damage:0,contact:{...c,phase:'impact',since:now}};
  }
  return enemyUpdate(state,site,now,ship,projected);
}

// Enemy movement uses the original game's fixed 100 ms clock. Shot sweeps
// and lock-on outcomes share that clock regardless of the render frame rate.
export function combat(w:World, region:Region, previous:number, velocity:Point) {
  const s=w.ship;
  const now=Math.floor((s.voyage.ms+1e-8)/enemyTick)*enemyTick;
  if (now<=previous+1e-8) return;
  const place=region.places.find(p=>p.kind==='pirate'||p.kind==='fort');
  if(place?.kind==='pirate'){
    pirateCombat(s,region,place,now);
    return;
  }
  if(s.net || s.shots.length)Object.assign(s,resolveFishingGear(s,[],0,now,now-enemyTick));
  if(!place)return;
  const site:Site={kind:'fort',at:0,lane:0,home:place.point,radius:enemyRange(place.id)};
  const record=s.voyage.enemies[place.id];
  if(!s.contact && (record?.confronted || distance(s.point,site.home)>site.radius))return;
  let next=s.contact, damage=0;
  if (place.id===westBayLookout||batteries[place.id]) {
    next=advanceVolley(w,place.id,site,now,velocity);
  } else {
    const projected:Point=[s.point[0]+velocity[0]*shellFuseMs/1000,s.point[1]+velocity[1]*shellFuseMs/1000];
    const moved=fortUpdate({contact:s.contact,confronted:!!record?.confronted,enemyDamage:0},site,now,s.point,projected,2);
    next=moved.contact;
    damage=moved.enemyDamage;
    if (s.contact?.phase==='warning' && next?.phase==='impact' && !damage) s.voyage.evadedShell=true;
    if(!record?.confronted)s.voyage.enemies[place.id]={confronted:true,hits:[]};
  }
  s.contact=next;
  s.enemyId=next?place.id:null;
  if(damage)cannonHit(s,damage,place.name+'炮击');
}

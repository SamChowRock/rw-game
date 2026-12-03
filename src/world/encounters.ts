import { chaseDuration, chaseRange, enemyTick, enemyUpdate, type Contact, type EnemyState, type Site } from '../game/enemies.ts';
import { fishTick } from '../game/fishing.ts';
import { distance, westBayLookout } from './atlas.ts';
import type { Region, Ship, Point, World } from './types.ts';

export const shellFuseMs=1800;
export const shellRadius=12;
export const lookoutRules={
  range:150,radius:11,splashMs:600,coverMs:1000,
  dense:{name:'密集齐射',rounds:8,trackingMs:400,flightMs:900,reloadMs:600,offsets:[[-16,-10],[0,0],[16,10]]},
  sparse:{name:'零星单发',rounds:3,trackingMs:1400,flightMs:2600,reloadMs:1400,offsets:[[0,0]]},
} as const;
type LookoutFire=typeof lookoutRules.dense|typeof lookoutRules.sparse;
export const enemyRange=(id:string)=>id===westBayLookout?lookoutRules.range:90;
const chaseSpeed=23.4;

function lookoutRound(w:World,round:number) {
  const fire=w.progress.lights['湾口灯']?lookoutRules.sparse:lookoutRules.dense;
  const covering=fire===lookoutRules.dense&&round===1;
  const fuse=covering?lookoutRules.coverMs:fire.trackingMs+fire.flightMs;
  return {fire,covering,fuse};
}
function lookoutTargets([x,y]:Point,fire:LookoutFire):Point[] {
  return fire.offsets.map(([dx,dy])=>[x+dx,y+dy]);
}
export function lookoutShot(w:World) {
  const s=w.ship;
  const c=s.contact,volley=s.voyage.enemies[westBayLookout]?.volley;
  if(s.enemyId!==westBayLookout||!c||!volley)return;
  const {fire,covering,fuse}=lookoutRound(w,volley.round);
  const elapsed=Math.max(0,s.voyage.ms-c.since);
  const phase=c.phase==='impact'?'impact':covering?'covering':elapsed<fire.trackingMs?'tracking':'locked';
  return {phase,fire,contact:c,round:volley.round,targets:lookoutTargets(c.target,fire),elapsedMs:elapsed,
    progress:Math.min(1,elapsed/fuse),remainingMs:Math.max(0,fuse-elapsed)} as const;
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

function advanceLookout(w:World,site:Site,now:number):Contact|null {
  const s=w.ship;
  const record=s.voyage.enemies[westBayLookout]??={confronted:true,hits:0};
  const volley=record.volley??={round:0,grazed:false};
  record.confronted=true;
  const c=s.contact,{fire,covering,fuse}=lookoutRound(w,volley.round);
  if(!c||c.phase==='impact') {
    if(c) {
      const last=volley.round>=fire.rounds;
      if(now-c.since<(last?lookoutRules.splashMs:fire.reloadMs))return c;
      if(last)return null;
      if(distance(s.point,site.home)>site.radius) {
        s.message='已驶离西湾哨岛，炮声渐远。';
        return null;
      }
    }
    volley.round++;
    return {phase:'warning',position:site.home,target:[...s.point],since:now};
  }
  const elapsed=now-c.since;
  if(elapsed<fuse){
    if(covering||elapsed<=fire.trackingMs)return {...c,target:[...s.point]};
    return c;
  }
  const target:Point=covering?[...s.point]:c.target;
  if(lookoutTargets(target,fire).some(p=>distance(s.point,p)<=lookoutRules.radius)) {
    const damage=!volley.grazed&&s.hp>1;
    if(damage)s.hp--;
    volley.grazed=true;
    s.message=damage?'炮弹擦中船侧，船体损失 1 点。':'炮弹擦过船舷，船体仍可航行。';
  }else{
    s.voyage.evadedShell=true;
    s.message='已驶出红圈，炮弹落空。';
  }
  if(volley.round>=fire.rounds)s.message+='哨岛炮声停了。';
  return {...c,target,phase:'impact',since:now};
}

function openWaterUpdate(state:EnemyState,site:Site,now:number,ship:Point,projected:Point):EnemyState {
  const c=state.contact;
  if(c?.phase==='warning') {
    if(now-c.since<shellFuseMs) return state;
    const hit=distance(ship,c.target)<=shellRadius;
    return {...state,enemyDamage:hit?2:0,contact:{...c,phase:'impact',since:now}};
  }
  if(c?.phase==='chase') {
    const gap=distance(c.position,ship);
    if(now-c.since>=chaseDuration || distance(ship,site.home)>chaseRange || gap>110)
      return {...state,contact:{...c,phase:'return'}};
    const f=gap===0?1:Math.min(1,chaseSpeed*enemyTick/1000/gap);
    const position:Point=[c.position[0]+f*(ship[0]-c.position[0]),c.position[1]+f*(ship[1]-c.position[1])];
    const hit=distance(position,ship)<15;
    return {...state,enemyDamage:hit?1:0,contact:{...c,position,target:ship,phase:hit?'return':'chase'}};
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
  const site:Site|null=place ? {kind:place.kind==='pirate'?'pirate':'fort',at:0,lane:0,home:place.point,radius:enemyRange(place.id)} : null;
  const tier=place?.tier??1;
  let record=place && s.voyage.enemies[place.id];
  const active=site && (s.contact || !record?.confronted && distance(s.point,site.home)<=site.radius);
  let next=s.contact, damage=0;
  if (site && active && place?.id===westBayLookout) {
    next=advanceLookout(w,site,now);
  } else if (site && active && s.snaredUntil<=now) {
    const projected:Point=[s.point[0]+velocity[0]*shellFuseMs/1000,s.point[1]+velocity[1]*shellFuseMs/1000];
    const moved=openWaterUpdate({contact:s.contact,confronted:!!record?.confronted,enemyDamage:0},site,now,s.point,projected);
    next=moved.contact;
    damage=moved.enemyDamage;
    if (s.contact?.phase==='warning' && next?.phase==='impact' && !damage) s.voyage.evadedShell=true;
    if (moved.confronted && place) {
      record=s.voyage.enemies[place.id]??={confronted:true,hits:0};
      record.confronted=true;
    }
  }
  if (s.net || s.shots.length) {
    const state=fishTick({shots:s.shots,pirateHits:record?.hits??0,net:s.net,snaredUntil:s.snaredUntil},
      site,s.contact,next,tier,now,now-enemyTick);
    if (state.pirateHits>(record?.hits??0) && place) {
      record=s.voyage.enemies[place.id]??={confronted:false,hits:0};
      record.hits=state.pirateHits;
      if (record.hits>=tier) {
        record.confronted=true;next=null;damage=0;
        s.message='海盗船已沉，泊地恢复中立。';
      }
    }
    if (state.snaredUntil>s.snaredUntil && next) {
      next=s.contact;damage=0;
    }
    s.net=state.net;s.shots=state.shots;s.snaredUntil=state.snaredUntil;
  }
  if (s.contact?.phase==='chase' && next?.phase==='return' && !damage) s.voyage.escaped=true;
  s.contact=next;
  s.enemyId=next && place ? place.id:null;
  s.hp=Math.max(0,s.hp-damage);
  if (damage) s.message='船体遭袭，损失 '+damage+' 点生命。';
}

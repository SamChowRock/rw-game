import { courseSampleMs, courseRank, onCourse, timeUntilCourseDamage } from './offcourse.ts';
import { turnHull, wrapBearing } from './helm.ts';
import {allegiance, friendlyIsland} from './factions.ts';
import {forkAt,forks} from './forks.ts';
import { fishingState,fishTick,roundsPerCrate,reloadTime,shipTier,type FishingState } from './fishing.ts';
import { enemySite, enemyTick, enemyUpdate, fuse, type EnemyState } from './enemies.ts';
import { reachCount, mapId, voyageTimeScale } from './atlas.ts';
import { conditions, weatherAt, voyageSeed } from './weather.ts';
import { trimLimit, windHeading, windSections, type Trim } from './wind.ts';
import { aligned, channel, channelName } from './channels.ts';
import { blankChart, observeCourse, charted, sightRadius, tracks } from './exploration.ts';
import { waters } from './waters.ts';
import { reaches, stages, legacyGear as gear, surveyRadius, type LegacyGear as Gear, type Loadout, type Slot, emptyInventory, type Inventory, skillIds, type Encounter, type Lane, type Skill } from './campaign.ts';
import { NEVER, concat, defer, distinctUntilChanged, map, merge, of, scan, startWith, switchMap, takeUntil, takeWhile } from 'rxjs';
import type { Observable } from 'rxjs';

export const gates = waters[0].gates;
export function voyageGates(s: State) {
  return s.mode==='rescue' ? waters[mapId(s)-1].gates : gates;
}
export const voyages = {
  rescue: { duration: 45000*voyageTimeScale, window: 1100, perfect: 360, damageLimit: 3 },
  calm: { duration: 22500*voyageTimeScale, window: 590, perfect: 195, damageLimit: 3 },
  swift: { duration: 15800*voyageTimeScale, window: 365, perfect: 120, damageLimit: 3 },
};
export const difficulties = {
  easy: { name:'简单', duration:54000*voyageTimeScale, window:1200, perfect:460, damageLimit:4 },
  normal: { name:'普通', ...voyages.rescue },
  hard: { name:'困难', duration:36000*voyageTimeScale, window:650, perfect:210, damageLimit:2 },
};
export type Difficulty = keyof typeof difficulties;
export function isDifficulty(value:unknown):value is Difficulty {
  return typeof value==='string'&&Object.hasOwn(difficulties,value);
}
export function voyageRules(s: State) {
  return s.mode==='rescue' ? difficulties[s.difficulty] : voyages[s.mode];
}
export type Mode = keyof typeof voyages;
export type { Lane } from './campaign.ts';
function branchStations(level:number,at:number,primary:number,offset:number) {
  const lanes=channel(level,at).lanes;
  const choices=lanes.filter((_,i)=>i%3===offset%3);
  const inner=(offset%3-1)*.24;
  const near=lanes.reduce((a,b)=>Math.abs(a-inner)<Math.abs(b-inner)?a:b);
  return [...new Set([primary,near,...choices])];
}
export function lightLanes(s:State,index:number) {
  const primary=reaches[mapId(s)-1].lights[index];
  return branchStations(mapId(s),voyageGates(s)[index],primary,index);
}
export function lightLane(s:State,index:number) {
  const actual=steering(s).position;
  return lightLanes(s,index).reduce((a,b)=>Math.abs(actual-a)<=Math.abs(actual-b)?a:b);
}
export function encounterLanes(s:State,event:Encounter) {
  return event.kind==='raft' ? branchStations(mapId(s),event.at,event.lane,Math.floor(event.at*100)) : [event.lane];
}
export const maxHealth = 12;
export function health(s: State) {
  const fogHits = s.marks.slice(0, s.nextFog).filter(mark => mark === 'miss').length;
  return Math.max(0, maxHealth - s.offCourseDamage - s.shoreDamage - s.enemyDamage - (fogHits+s.priorFog) * (maxHealth / 3) - s.groundings * (maxHealth / voyageRules(s).damageLimit));
}

// 雾区入口在点灯窗口之后，规则与海图使用同一航程比例。
export function fogEntry(s: State, index: number) {
  const gate = voyageGates(s)[index];
  return gate === undefined ? Infinity : gate + voyageRules(s).window / voyageRules(s).duration + .009;
}
export type Mark = 'perfect' | 'lit' | 'miss';
export type Phase = 'idle' | 'sailing' | 'moored' | 'ashore' | 'paused' | 'arrived' | 'lost';
export type State = EnemyState & FishingState & {
  mode: Mode; difficulty: Difficulty; phase: Phase; elapsed: number; last: number; marks: Mark[];
  cruise:{rank:number; tolerance:number}|null; helmHeld:boolean; maneuverSince:number; nudgeUntil:number;
  courseDirection:[number,number]; yawRate:number; targetBearing:number|null;
  offCourseMs:number; offCourseDamage:number;
  vouchers:number; islandWork:Record<string,{mail:boolean; signals:number}>;
  shoreDamage:number; berth:string|null; shoreLatch:boolean; islandSides:Record<number,number>;branchSide:number; lane: number; turn: { at: number; position: number; velocity: number; speed?:number };
  doubleDelivery: boolean; shield: boolean; escort: boolean; charge: boolean;
  nextFog: number; nextEncounter: number; aboard: number; delivered: number; groundings: number;
  level: number; chart: number[]; inventory: Inventory; cleared: number[];
  weatherSeed:number; windSeed:number; berthTime:number; pausedAtBerth:boolean; reach:number;
  sectorCharts:Record<number,number[]>; completedLights:number; priorFog:number; priorDelivered:number; pendingSeals:Skill[]; cameraLead:number; trimOffset:number; trim:Trim;
  motionTime:number; anchorLeft:number; loadout: Loadout; bearingUntil: number; readyAt: Record<Gear, number>; boostUntil: number;
  cast: { skill: Gear; at: number; target: number } | null;
  score: number; message: string; flashAt: number; feedbackAt: number;
};
export type MoorCommand={type:'moor'};
export type SkillCommand = { type:'cast'; slot:Slot };
export type HelmInput = number | {lane:number; held:boolean} | {bearing:number};
type Action = {type:'aim'; bearing:number; now:number} | {type:'helmRelease'; now:number} | {type:'trim'; direction:Trim; now:number} | (SkillCommand & { now:number }) | { type: 'resume' | 'pause' | 'frame' | 'flash' | 'moor' | 'land' | 'board'; now: number } | { type: 'helm'; lane: number; held?:boolean; now: number };

export function initial(mode: Mode, level = 1, inventory: Inventory = emptyInventory(), difficulty: Difficulty = 'normal', chart = blankChart(), loadout: Loadout = [null,null]): State {
  return { ...fishingState(), mode, difficulty, level, loadout:[...loadout], weatherSeed:0, windSeed:0, reach:0, contact:null,confronted:false,enemyDamage:0, sectorCharts:{}, completedLights:0, priorFog:0, priorDelivered:0, pendingSeals:[], cameraLead:0, trimOffset:0, trim:0, motionTime:0, anchorLeft:0, bearingUntil:0, chart:observeCourse(level,chart,0,0,()=>0), inventory:{...inventory}, cleared:[], readyAt:{cruise:0,breaker:0,sailfish:0,turtle:0,dolphin:0,ray:0,windlass:0,flyingfish:0,net:0,survey:0,bearing:0}, boostUntil:0, cast:null, phase: 'idle', elapsed: 0, last: 0, marks: [], score: 0,
    cruise:null,helmHeld:false,nudgeUntil:0,maneuverSince:0,courseDirection:[1,0],yawRate:0,targetBearing:null,offCourseMs:0,offCourseDamage:0,shoreDamage:0,berth:null,shoreLatch:false,islandSides:{},branchSide:0,lane: 0, turn: { at: 0, position: 0, velocity: 0 }, doubleDelivery:false, shield:false, escort:false, charge:false, nextFog: 0, nextEncounter: 0, aboard: 0, delivered: 0, groundings: 0,
    berthTime:0, pausedAtBerth:false, vouchers:0, islandWork:{}, message: '船头进入绿色光圈时点灯。', flashAt: -Infinity, feedbackAt: -Infinity };
}
// The helm sets a bearing in world space. The lane is only a coordinate used
// to place the hull on a navigable cross-section and resolve encounters.
export const cruiseTolerance=60;
export const maxHelmAngle=.42*Math.PI;
export function steering(s:State) {
  return s.turn;
}

export const cameraTime=(s:State)=>s.elapsed+s.cameraLead;
export const retreatFraction=(s:State)=>Math.min(trimLimit,85/tracks[mapId(s)-1].total);
export const shipTime=(s:State)=>cameraTime(s)+s.trimOffset;
const cameraFollowDistance=120; // World units of visible water the hull can cross before the camera follows.

// Time spent tied up advances the forecast without moving any sailing encounters.
function berthSeed(seed:number,ms:number,period:number) {
  return (seed ^ Math.imul(Math.floor(ms/period),0x9e3779b1))>>>0;
}
export function weather(s:State) {
  return weatherAt(berthSeed(s.weatherSeed,s.berthTime,20000),s.level,s.reach,s.difficulty,shipTime(s)/voyageRules(s).duration);
}
export function wind(s:State, front=weather(s)) {
  const f=shipTime(s)/voyageRules(s).duration;
  const tangent=Math.atan2(s.courseDirection[1],s.courseDirection[0]);
  const heading=windHeading(berthSeed(s.windSeed,s.berthTime,12000),s.level,s.reach,f);
  const bearing=(heading-90)*Math.PI/180;
  return {heading,bearing,tangent,angle:bearing-tangent,type:front.type,force:conditions[front.type].force};
}

export function inLane(s: State, lane: Lane) {
  return aligned(mapId(s),voyageGates(s)[s.marks.length] ?? 1,steering(s).position,lane);
}

export function visibility(s: State) {
  const track=tracks[mapId(s)-1],p=track.lanePosition(shipTime(s)/voyageRules(s).duration,steering(s).position);
  return (at:number,lane:number)=>{
    if(charted(s.chart,at,lane,mapId(s)))return true;
    const q=track.lanePosition(at,lane);
    return Math.hypot(q[0]-p[0],q[1]-p[1])<=sightRadius;
  };
}

export function offset(s: State) {
  const gate = voyageGates(s)[s.marks.length];
  return gate === undefined ? Infinity : shipTime(s) - gate * voyageRules(s).duration;
}
export const rescueGoal=(s:State,count=s.reach+1)=>Array.from({length:count},(_,reach)=>reaches[mapId({level:s.level,reach})-1].goal).reduce((sum,goal)=>sum+goal,0);
export function passed(s:State) {
  return s.mode==='rescue' && s.phase==='arrived' && s.delivered+s.priorDelivered>=rescueGoal(s);
}
export function voyageAchievements(s:State):Skill[] {
  if (!passed(s)) return [];
  return [...new Set([...s.pendingSeals,...reachAchievements(s)])];
}
function reachAchievements(s:State):Skill[] {
  const perfect = s.marks.filter(mark => mark === 'perfect').length;
  const missed = s.marks.filter(mark => mark === 'miss').length;
  const rafts = reaches[mapId(s)-1].route.filter(event => event.kind === 'raft').length;
  const met: Record<Skill, boolean> = {
    flyingfish:s.escaped, net:s.evadedShell, breaker: s.doubleDelivery,
    sailfish: perfect === 5,
    turtle: s.groundings > 0 && missed === 0 && perfect >= 3,
    dolphin: s.delivered === rafts && s.groundings === 0,
    windlass: perfect === 4 && missed === 0 && s.groundings === 0,
    ray: missed === 1 && perfect === 4
  };
  return skillIds.filter(id => met[id]);
}

function mark(s: State, result: Mark, message: string): State {
  const marks = [...s.marks, result];
  const landed = result === 'miss' ? 0 : s.aboard;
  const bonus = s.charge && result !== 'miss' ? 150 : 0;
  return { ...s, marks, doubleDelivery: s.doubleDelivery || landed === 2, charge: s.charge && !bonus, aboard: s.aboard - landed, delivered: s.delivered + landed,
    score: s.score + bonus + landed * 200 + (result === 'perfect' ? 150 : result === 'lit' ? 100 : 0), message: landed ? message + ' · 交接 ' + landed + ' 人' : message, feedbackAt: s.elapsed };
}

// 每次向前推进时依次结算经过的位置。低帧率下也不能跳过暗礁或重复接人。
function crossEncounter(s: State, event: Encounter, position:number): State {
  const next = { ...s, nextEncounter: s.nextEncounter + 1 };
  const escorted = event.kind === 'raft' && s.escort;
  if (s.cleared.includes(s.nextEncounter) || !escorted && !encounterLanes(s,event).some(lane=>aligned(mapId(s),event.at,position,lane))) return next;
  if (event.kind === 'raft') {
    const full = s.aboard === 2;
    return { ...next, escort:false, aboard: full ? 2 : s.aboard + 1, feedbackAt: s.elapsed,
      message: full ? '救援舱已满' : '接到一人 · 前往下一座航标交接' };
  }
  if (s.shield) return { ...next, shield:false, message:'海龟挡下了暗礁', feedbackAt:s.elapsed };
  return { ...next, groundings: s.groundings + 1, feedbackAt: s.elapsed,
    phase: health(s) <= maxHealth / voyageRules(s).damageLimit ? 'lost' : 'sailing', message: '触礁 · 船体受损' };
}

export function landedLoadout(s:State):Loadout {
  return [s.rounds[0]>0 ? null : s.loadout[0],s.rounds[1]>0 ? null : s.loadout[1]];
}
export function bow(s:State) {
  const f=shipTime(s)/voyageRules(s).duration, track=tracks[mapId(s)-1];
  return {point:track.lanePosition(f,steering(s).position),direction:s.courseDirection};
}

export function useSkill(s: State, command: SkillCommand): State {
  const skill = s.loadout[command.slot];
  if (!skill || s.mode !== 'rescue' || s.phase !== 'sailing' || (skill==='cruise'?s.motionTime:s.elapsed) < s.readyAt[skill]) return s;
  const activation = { cast:{skill, at:s.elapsed, target:-1}, readyAt:{...s.readyAt,[skill]:s.elapsed+gear[skill].cooldown},
    message:gear[skill].name+' · '+gear[skill].effect, feedbackAt:s.elapsed };
  if (skill==='cruise') {
    const point=bow(s).point;
    const rank=courseRank(mapId(s),point);
    if (rank===null) return {...s,message:'靠近航线后才能巡航',feedbackAt:s.elapsed};
    const f=shipTime(s)/voyageRules(s).duration;
    const center=channel(mapId(s),f).centers[rank];
    const gap=Math.abs(point[1]-tracks[mapId(s)-1].lanePosition(f,center)[1]);
    const cruise=s.cruise ? null : {rank,tolerance:gap+cruiseTolerance};
    return {...s,...activation,readyAt:{...s.readyAt,cruise:s.motionTime+gear.cruise.cooldown},cruise,lane:cruise ? 0 : Math.max(-1,Math.min(1,Math.atan2(s.courseDirection[1],s.courseDirection[0])/maxHelmAngle)),helmHeld:false,nudgeUntil:0,
      message:cruise ? '自动巡航 · 正在寻迹' : '已切回手动操舵'};
  }
  if (skill==='flyingfish') {
    const slot=command.slot, opened=s.rounds[slot]>0;
    if (s.motionTime<s.reloadAt || (!opened && !s.inventory.flyingfish)) return s;
    const {point,direction}=bow(s);
    const rounds:[number,number]=[...s.rounds];
    rounds[slot]=(opened ? rounds[slot] : roundsPerCrate)-1;
    const loadout:Loadout=[...s.loadout];
    if (!rounds[slot]) loadout[slot]=null;
    return {...s,rounds,loadout,inventory:opened ? s.inventory : {...s.inventory,flyingfish:s.inventory.flyingfish-1},
      cast:{skill,at:s.elapsed,target:-1},reloadAt:s.motionTime+reloadTime,
      shots:[0,180,360].map(delay=>({origin:point,direction,at:s.motionTime+delay}))};
  }
  if (skill === 'survey') {
    const f = shipTime(s) / voyageRules(s).duration;
    const chart = observeCourse(mapId(s),s.chart,f,f,()=>steering(s).position,surveyRadius);
    return {...s,...activation,chart};
  }
  if (skill === 'bearing') return {...s,...activation,bearingUntil:s.elapsed+5000};
  if (s.inventory[skill] <= 0) return s;
  const route = reaches[mapId(s)-1].route;
  if ((skill === 'turtle' && s.shield) || (skill === 'ray' && s.charge) ||
      (skill === 'dolphin' && (s.escort || s.aboard === 2))) return s;
  if (skill === 'dolphin' && !route.slice(s.nextEncounter).some(event => event.kind === 'raft')) return s;
  if (skill === 'windlass' && s.anchorLeft > 0) return s;
  if (skill === 'ray' && s.marks.length === gates.length) return s;
  const target = skill === 'breaker'
    ? route.findIndex((event,i)=>i>=s.nextEncounter && event.kind==='reef' && !s.cleared.includes(i) && visibility(s)(event.at,event.lane)) : -1;
  if (skill === 'breaker' && target < 0) return { ...s, message:'前方已无暗礁', feedbackAt:s.elapsed };
  const loadout: Loadout = [...s.loadout];
  loadout[command.slot] = null;
  return { ...s, ...activation, loadout, inventory:{...s.inventory, [skill]:s.inventory[skill]-1}, cast:{skill, at:s.elapsed,target},
    anchorLeft:skill==='windlass' ? 1500 : s.anchorLeft,
    boostUntil:skill==='sailfish' ? s.elapsed+3600 : s.boostUntil,
    net:skill==='net' ? {point:bow(s).point,at:s.motionTime} : s.net,
    shield:s.shield || skill==='turtle', escort:s.escort || skill==='dolphin', charge:s.charge || skill==='ray',
    cleared:skill==='breaker' ? [...s.cleared,target] : s.cleared };
}

// Sweep each stretch of hull travel for encounters. The camera follows the result.
function step(state:State, remaining:number) {
  const rules=voyageRules(state), duration=rules.duration;
  const camera=cameraTime(state), from=shipTime(state);
  const anchored=state.anchorLeft>0;
  const front=weather(state);
  const {force,bearing:windAngle,tangent:heading}=wind(state,front);
  const map=mapId(state), track=tracks[map-1], startF=from/duration;
  const nudging=state.trim!==0 || state.helmHeld || state.nudgeUntil>state.motionTime;
  const tracking=state.cruise!==null && !nudging;
  const origin=bow(state).point;
  const centerAt=(f:number)=>channel(map,f).centers[state.cruise!.rank];
  let target=state.targetBearing;
  if (tracking) {
    const ahead=Math.min(1,startF+100/track.total);
    const aim=track.lanePosition(ahead,centerAt(ahead));
    target=Math.atan2(aim[1]-origin[1],aim[0]-origin[0]);
  }
  const rotating=state.yawRate!==0 || target!==null && Math.abs(wrapBearing(target-heading))>1e-8;
  const orientation=(ms:number)=>turnHull(heading,state.yawRate,target,ms);
  const pressure=state.weatherSeed && !anchored ? force*.35 : 0;
  const boosting=state.boostUntil>state.elapsed;
  const power=boosting ? 2 : 1;
  const holding=state.helmHeld || state.trim!==0;
  const heldTime=holding ? Math.max(0,state.motionTime-state.maneuverSince) : 0;
  // Sample the small throttle ramp on the motion clock, independent of frames.
  const throttleStep=Math.min(8,Math.floor((heldTime+1e-7)/250));
  const throttle=1+throttleStep*.01;
  const windRate=anchored ? 0 : Math.max(.08,1+pressure*Math.cos(windAngle-heading))*power;
  const speed=holding ? (anchored ? 1 : power)+throttle : anchored ? 0 : power;
  const followOffset=cameraFollowDistance/track.total*duration;
  let dt=rotating ? Math.min(remaining,20) : remaining;
  // End a long frame at the earliest possible penalty so encounters stay in time order.
  const sampledAt=Math.floor((state.motionTime+1e-7)/courseSampleMs)*courseSampleMs;
  dt=Math.min(dt,sampledAt+timeUntilCourseDamage(state.offCourseMs)-state.motionTime);
  const site=state.mode==='rescue' && (!state.confronted || state.contact) ? enemySite(mapId(state)) : null;
  const nextEnemyTick=(Math.floor((state.motionTime+1e-7)/enemyTick)+1)*enemyTick;
  dt=Math.min(dt,sampledAt+courseSampleMs-state.motionTime);
  if (holding && throttleStep<8) dt=Math.min(dt,(throttleStep+1)*250-heldTime);
  if (state.nudgeUntil>state.motionTime+1e-7) dt=Math.min(dt,state.nudgeUntil-state.motionTime);
  const nearSite=site && Math.abs(from/duration-site.at)*track.total<1100;
  if(site && !state.confronted && !nearSite && from/duration<site.at) {
    const approach=(site.at-1000/track.total)*duration-from;
    if (approach>0) dt=Math.min(dt,approach/5);
  }
  const combat=Boolean(nearSite || state.contact || state.shots.length || state.net);
  if (combat) dt=Math.min(dt,nextEnemyTick-state.motionTime);
  if (anchored) dt=Math.min(dt,state.anchorLeft);
  if (!anchored && boosting) dt=Math.min(dt,(state.boostUntil-state.elapsed)/windRate);
  const bearing=rotating ? orientation(dt/2).angle : heading;
  // Project wind along and across the hull. Water resists sideways drift more
  // than forward motion, without changing the helm's target bearing.
  const alongWind=pressure*Math.cos(windAngle-bearing);
  const crossWind=.5*pressure*Math.sin(windAngle-bearing);
  const windX=alongWind*Math.cos(bearing)-crossWind*Math.sin(bearing);
  const windY=alongWind*Math.sin(bearing)+crossWind*Math.cos(bearing);
  const rate=(tracking ? 1 : Math.cos(bearing))*speed+windX;
  const scrollRate=anchored ? 1 : (tracking ? 1 : Math.cos(bearing))*power+windX;
  const sector=Math.floor((startF+1e-10)*windSections);
  const edge=rate>=0 ? Math.min(1,(sector+1)/windSections,front.until)
    : Math.max(0,sector/windSections-2e-10,front.from-2e-10);
  const crossingTime=(edge*duration-from)/rate;
  if (crossingTime>1e-7) dt=Math.min(dt,crossingTime);
  // Resolve an island tip at its exact crossing time, including while backing up.
  const projected=Math.max(0,Math.min(duration,from+dt*rate));
  const boundaries=[...track.tips,...forks(mapId(state)).flatMap(k=>[k.start,k.end])].map(f=>f*duration);
  if(projected<from)boundaries.sort((a,b)=>b-a);else boundaries.sort((a,b)=>a-b);
  for (const edge of boundaries) {
    const fraction=(edge-from)/(projected-from);
    if (fraction>1e-8 && fraction<1) {dt*=fraction;break;}
  }
  const to=Math.max(0,Math.min(duration,from+dt*rate));
  const cameraAt=(ms:number,ship:number)=>Math.max(0,ship-followOffset,
    Math.min(duration,ship+followOffset,camera+ms*scrollRate));
  const nextCamera=cameraAt(dt,to);
  const timeAt=(t:number)=>state.motionTime+(to===from ? 0 : dt*(t-from)/(to-from));
  const sampleEnd=Math.min(1,startF+.00001), sampleStart=Math.max(0,startF-.00001);
  const worldSpeed=(track.position(sampleEnd)[0]-track.position(sampleStart)[0])/((sampleEnd-sampleStart)*duration);
  const lateral=worldSpeed*(Math.sin(bearing)*speed+windY);
  const startGap=tracking ? origin[1]-track.lanePosition(startF,centerAt(startF))[1] : 0;
  function laneAtTime(f:number,ms:number) {
    const gain=Math.max(0,ms-state.motionTime);
    let y=origin[1]+lateral*gain;
    if (tracking) {
      const center=centerAt(f);
      const gap=Math.max(0,Math.abs(startGap)-worldSpeed*gain);
      if (!gap && !state.branchSide && !Object.keys(state.islandSides).length) return center;
      y=track.lanePosition(f,center)[1]+Math.sign(startGap)*gap;
    }
    let lane=track.laneAtY(f,y,state.branchSide);
    if (Object.keys(state.islandSides).length) for (const bank of track.islandCuts(f)) {
      if (state.islandSides[bank.id]<0) lane=Math.min(lane,bank.cut-.00005);
      if (state.islandSides[bank.id]>0) lane=Math.max(lane,bank.cut+.00005);
    }
    return Math.max(-1,Math.min(1,lane));
  }
  const laneAt=(f:number)=>laneAtTime(f,timeAt(f*duration));
  let s={...state,last:state.last+dt,elapsed:state.elapsed+dt*windRate,motionTime:state.motionTime+dt,
    anchorLeft:Math.max(0,state.anchorLeft-dt),cameraLead:nextCamera-(state.elapsed+dt*windRate),trimOffset:to-nextCamera};
  let reached=to;
  while (s.phase === 'sailing') {
    const event = s.mode === 'rescue' ? reaches[mapId(s)-1].route[s.nextEncounter] : undefined;
    const crossing = event ? event.at * rules.duration : Infinity;
    const gate = voyageGates(s)[s.marks.length];
    const expiry = gate === undefined ? Infinity : gate * rules.duration + rules.window;
    const fog = fogEntry(s, s.nextFog) * rules.duration;
    if (fog <= to && fog <= crossing && fog < expiry) {
      const unlit = s.marks[s.nextFog] === 'miss';
      s = { ...s, nextFog: s.nextFog + 1 };
      if (unlit) {
        s = { ...s, message: '驶入浓雾 · 生命 −4', feedbackAt: s.elapsed,
          phase: health(s) === 0 ? 'lost' : 'sailing' };
        if (s.phase==='lost') reached=fog;
      }
    } else if (event && crossing <= to && crossing <= expiry) {
      s = crossEncounter(s,event,laneAt(event.at));
      if (s.phase === 'lost') reached=crossing;
    } else if (to > expiry) {
      s = mark(s, 'miss', '错过航标');
    } else break;
  }
  if (s.phase==='lost') {
    const used=Math.max(0,Math.min(dt,timeAt(reached)-state.motionTime));
    const finalCamera=cameraAt(used,reached);
    s={...s,last:state.last+used,motionTime:state.motionTime+used,elapsed:state.elapsed+used*windRate,
      cameraLead:finalCamera-(state.elapsed+used*windRate),trimOffset:reached-finalCamera};
  }
  const here=reached/duration;
  const lane=laneAtTime(here,s.motionTime);
  for (let stamp=sampledAt+courseSampleMs;stamp<=s.motionTime+1e-7;stamp+=courseSampleMs) {
    const f=(from+(to-from)*(stamp-state.motionTime)/dt)/duration;
    const position=laneAtTime(f,stamp);
    if (onCourse(mapId(state),track.lanePosition(f,position))) {
      s.offCourseMs=0;
    } else {
      const due=timeUntilCourseDamage(s.offCourseMs)<=courseSampleMs;
      s.offCourseMs+=courseSampleMs;
      if (due && s.phase==='sailing') {
        s.offCourseDamage++;
        s.message='持续偏航 · 生命 −1';
        s.feedbackAt=s.elapsed;
        if (!health(s)) { s.phase='lost'; s.message='持续偏航，生命耗尽'; }
      }
    }
  }
  s.chart=observeCourse(mapId(state),state.chart,from/duration,here,to===from ? ()=>lane : laneAt,
    sightRadius,steering(state).position);
  const point=track.lanePosition(here,lane);
  if (rotating) {
    const hull=orientation(s.motionTime-state.motionTime);
    s.courseDirection=[Math.cos(hull.angle),Math.sin(hull.angle)];
    s.yawRate=hull.yaw;
  }
  s.turn={at:s.motionTime,position:lane,velocity:(lane-state.turn.position)*1000/Math.max(dt,1e-8)};
  if (s.cruise) {
    const gap=Math.abs(point[1]-track.lanePosition(here,centerAt(here))[1]);
    if (nudging && gap>s.cruise.tolerance) {
      s.cruise=null;
      s.message='已偏离巡航航线 · 手动操舵';
      s.feedbackAt=s.elapsed;
    } else if (tracking && gap+cruiseTolerance<s.cruise.tolerance) {
      s.cruise={...s.cruise,tolerance:gap+cruiseTolerance};
    }
  }
  const fork=forkAt(mapId(s),here+Math.sign(to-from)*1e-9);
  const side=fork ? (state.branchSide || (lane<fork.cut?-1:1)) : 0;
  const cuts=track.islandCuts(here+Math.sign(to-from)*1e-8);
  const nextSides:Record<number,number>={};
  for(const bank of cuts)nextSides[bank.id]=state.islandSides[bank.id] ?? (lane<bank.cut?-1:1);
  s.islandSides=nextSides;
  s.branchSide=side;
  if (s.phase==='sailing' && combat && Math.abs(s.motionTime-nextEnemyTick)<1e-6) {
    const track=tracks[mapId(s)-1], p=track.lanePosition(here,lane);
    const aim=track.lanePosition(Math.min(1,here+windRate*fuse/duration),lane);
    const tier=shipTier(s.level), previous=s.contact;
    const frozen=s.snaredUntil>nextEnemyTick && site?.kind==='pirate';
    const moved=site && !frozen ? enemyUpdate(s,site,nextEnemyTick,p,aim) : s;
    const gear=fishTick(s,site,previous,moved.contact,tier,nextEnemyTick,nextEnemyTick-enemyTick);
    const sunk=gear.pirateHits>=tier;
    const newlyTrapped=gear.snaredUntil>s.snaredUntil;
    // Resolve an interception before boarding damage on the same combat tick.
    const damage=sunk || newlyTrapped ? s.enemyDamage : moved.enemyDamage;
    s={...s,...gear,contact:sunk ? null : newlyTrapped ? previous : moved.contact,
      confronted:s.confronted || moved.confronted || sunk,enemyDamage:damage,
      escaped:s.escaped || previous?.phase==='chase' && moved.contact?.phase==='return' && moved.enemyDamage===s.enemyDamage && !newlyTrapped && !sunk,
      evadedShell:s.evadedShell || previous?.phase==='warning' && moved.contact?.phase==='impact' && damage===s.enemyDamage};
    if (!health(s)) s={...s,phase:'lost',message:'船体受损，无法继续航行',feedbackAt:s.elapsed};
  }
  if(s.mode==='rescue' && s.phase==='sailing') {
    const position=steering(s).position;
    if(s.shoreLatch && nearbyShore(s,70)!==s.berth){s.shoreLatch=false;s.berth=null;}
    const across=s.courseDirection[1]*Math.sign(speed);
    const intoBank=(cut:number,side:number)=>Math.abs(position-cut)<.003 && across*side<-.06;
    const pressing=!tracking && (Math.abs(position)>.99 && across*position>.9 ||
      Boolean(fork && intoBank(fork.cut,s.branchSide)) || cuts.some(bank=>intoBank(bank.cut,nextSides[bank.id])));
    const shore=!s.shoreLatch && pressing ? nearbyShore(s,17) : null;
    if(shore)return moor(s,shore);
  }
  if (s.phase==='sailing' && reached>=duration-1e-7)
    return {...s,phase:'arrived' as const,message:'邮船已靠岸'};
  return s;
}

export function nearbyShore(s:State,range=45) {
  if (s.mode!=='rescue')return null;
  const f=shipTime(s)/voyageRules(s).duration;
  if(f<.006 || f>.994)return null;
  return tracks[mapId(s)-1].shoreAt(f,steering(s).position,range);
}
function moor(s:State,shore:string):State {
  const side=allegiance(mapId(s),shore,s.level,s.pirateHits);
  const hostile=side==='enemy';
  const damage=hostile ? health(s) : side==='ally' ? 0 : 2;
  const lost=health(s)<=damage;
  return {...s,shoreDamage:s.shoreDamage+damage,phase:lost?'lost':'moored',trim:0,lane:0,helmHeld:false,yawRate:0,targetBearing:null,nudgeUntil:0,cruise:null,shoreLatch:true,berth:shore,
    message:hostile?'登上敌占岛 · 生命耗尽':side==='ally'?'友岛安全停泊':'提前靠岸 · 生命 −2',feedbackAt:s.elapsed};
}
function waitAtBerth(s:State,now:number):State {
  return now>s.last ? {...s,last:now,berthTime:s.berthTime+(now-s.last)} : s;
}
export function castOff(s:State,now=s.last):State {
  if(s.phase!=='moored')return s;
  const lane=steering(s).position;
  return {...waitAtBerth(s,now),phase:'paused',trim:0,lane:0,targetBearing:-Math.sign(lane)*.25*maxHelmAngle,turn:{at:s.motionTime,position:lane,velocity:0}};
}

export function advance(state:State, action:Action):State {
  if ((state.phase==='moored' || state.phase==='ashore') && action.type==='frame') return waitAtBerth(state,action.now);
  if (state.phase==='moored' && action.type==='pause') {
    return {...waitAtBerth(state,action.now),phase:'paused',pausedAtBerth:true};
  }
  if (action.type==='land') {
    if (state.phase!=='moored' || state.mode!=='rescue' || !friendlyIsland(mapId(state),state.berth)) return state;
    return {...waitAtBerth(state,action.now),phase:'ashore',message:'邮船已系稳。'};
  }
  if (action.type==='board') return state.phase==='ashore' ? {...waitAtBerth(state,action.now),phase:'moored',message:'已回到船上休息'} : state;
  if (action.type==='resume') {
    if (state.phase==='paused' && state.pausedAtBerth) return {...state,phase:'moored',pausedAtBerth:false,last:action.now};
    if (state.phase==='moored' || state.phase==='ashore') return state;
    if (state.phase==='idle' && state.elapsed===0) {
      const track=tracks[mapId(state)-1], port=track.position(0), exit=track.position(.00001);
      const angle=Math.atan2(exit[1]-port[1],exit[0]-port[0]);
      return {...state,phase:'sailing',last:action.now,courseDirection:[Math.cos(angle),Math.sin(angle)],targetBearing:0};
    }
    return {...state,phase:'sailing',last:action.now};
  }
  if (state.phase!=='sailing') return state;
  let s=state;
  while (s.phase==='sailing' && action.now-s.last>1e-7) s=step(s,action.now-s.last);
  if (s.phase!=='sailing') return s.phase==='moored' ? waitAtBerth(s,action.now) : s;
  const rules=voyageRules(s), elapsed=s.elapsed;
  if (action.type==='pause') return {...s,phase:'paused',trim:0,lane:0,helmHeld:false,nudgeUntil:0,
    targetBearing:s.trim || s.helmHeld ? null : s.targetBearing};
  if(action.type==='moor') {const shore=nearbyShore(s);return shore && !s.shoreLatch ? moor(s,shore):s;}
  if (action.type==='aim') {
    if (!Number.isFinite(action.bearing)) return s;
    return {...s,lane:0,helmHeld:false,targetBearing:wrapBearing(action.bearing),nudgeUntil:s.motionTime+350};
  }
  if (action.type==='trim' || action.type==='helm' || action.type==='helmRelease') {
    const next={...s};
    if (action.type==='trim') {
      next.trim=action.direction;
    } else if (action.type==='helm') {
      if (!Number.isFinite(action.lane)) return s;
      next.lane=Math.max(-1,Math.min(1,action.lane));
      next.helmHeld=action.held ?? false;
      next.nudgeUntil=s.motionTime+350;
    } else {
      next.helmHeld=false;
      next.lane=0;
      next.nudgeUntil=0;
    }
    if (!s.trim && !s.helmHeld && action.type!=='helmRelease') next.maneuverSince=s.motionTime;
    if (next.trim) {
      next.targetBearing=Math.atan2(next.helmHeld ? next.lane : 0,next.trim);
      if (!next.helmHeld) next.lane=0;
    } else if (next.helmHeld) {
      next.targetBearing=next.lane===0 ? null : next.lane*Math.PI/2;
    } else {
      next.targetBearing=action.type==='helm' ? next.lane*maxHelmAngle : null;
    }
    return next;
  }
  if (action.type === 'cast') return useSkill(s,action);
  if (action.type !== 'flash' || s.marks.length === gates.length || elapsed - s.flashAt < 350) return s;
  const targetLane = lightLane(s, s.marks.length);
  if (!visibility(s)(voyageGates(s)[s.marks.length], targetLane)) return { ...s, message:'视野内没有可点亮的航标', feedbackAt:elapsed };
  if (!inLane(s, targetLane)) return { ...s, message: '请在' + channelName(mapId(s),voyageGates(s)[s.marks.length],targetLane) + '航道点灯', feedbackAt: elapsed };
  const distance = Math.abs(offset(s));
  s = { ...s, flashAt: elapsed, feedbackAt: elapsed };
  if (distance > 1250) return { ...s, message: '航标还远，再等一等' };
  if (distance > rules.window) return mark(s, 'miss', '信号过早');
  return distance <= rules.perfect ? mark(s, 'perfect', '正中标心 · 雾已散 +150') : mark(s, 'lit', '点亮航标 · 雾已散 +100');
}

export function advanceVoyage(state:State,action:Action):State {
  let s=advance(state,action);
  while (s.mode==='rescue' && s.phase==='arrived' && s.reach<reachCount-1) {
    const reach=s.reach+1, nextMap=mapId({...s,reach});
    const remaining=Object.fromEntries(Object.entries(s.readyAt).map(([id,time])=>[id,Math.max(0,time-(id==='cruise'?s.motionTime:s.elapsed))])) as State['readyAt'];
    const sectorCharts={...s.sectorCharts,[s.reach]:s.chart};
    const next:State={...s,reach,sectorCharts,offCourseMs:0,shoreLatch:false,berth:null,contact:null,confronted:false,pirateHits:0,snaredUntil:0,net:null,shots:[],reloadAt:Math.max(0,s.reloadAt-s.motionTime),phase:'sailing',elapsed:0,motionTime:0,cameraLead:0,trimOffset:0,
      chart:observeCourse(nextMap,sectorCharts[reach] ?? blankChart(),0,0,()=>0),berthTime:0,islandWork:{},marks:[],nextFog:0,nextEncounter:0,cleared:[],
      readyAt:remaining,boostUntil:Math.max(0,s.boostUntil-s.elapsed),bearingUntil:Math.max(0,s.bearingUntil-s.elapsed),
      completedLights:s.completedLights+s.marks.filter(m=>m!=='miss').length,
      priorFog:s.priorFog+s.marks.filter(m=>m==='miss').length,priorDelivered:s.priorDelivered+s.delivered,
      pendingSeals:[...new Set([...s.pendingSeals,...reachAchievements(s)])],delivered:0,
      cruise:null,nudgeUntil:0,maneuverSince:0,doubleDelivery:false,islandSides:{},branchSide:0,turn:{at:0,position:0,velocity:0},cast:null,flashAt:-Infinity,feedbackAt:0,message:'进入下一片水域'};
    s=advance(next,action);
  }
  if (s.phase==='arrived' || s.phase==='lost') return {...s,loadout:landedLoadout(s),rounds:[0,0]};
  return s;
}

// 每次开航拥有一套时钟和监听。暂停只替换输入分支，累计航程留在外层 scan 中。
export function voyageStates(start: Observable<Mode | State>, toggle: Observable<unknown>, hide: Observable<unknown>,
  flash: Observable<unknown>, frames: Observable<unknown>, now: () => number, helm: Observable<HelmInput> = NEVER, skills: Observable<SkillCommand|MoorCommand> = NEVER, dock: Observable<unknown> = NEVER, trim: Observable<Trim> = NEVER): Observable<State> {
  return start.pipe(switchMap(seed => {
    const departure=typeof seed==='string' ? initial(seed) : seed;
    const prepared={...departure,weatherSeed:departure.weatherSeed || voyageSeed(),windSeed:departure.windSeed || voyageSeed()};
    const sailing = merge(toggle.pipe(map(() => 'toggle')), hide.pipe(map(() => 'pause'))).pipe(
      scan((active, event) => event === 'toggle' ? !active : false, true),
      startWith(true), distinctUntilChanged(),
    );
    return sailing.pipe(
      switchMap(active => active ? concat(
        defer(() => of<Action>({ type: 'resume', now: now() })),
        merge(frames.pipe(map((): Action => ({ type: 'frame', now: now() }))),
          flash.pipe(map((): Action => ({ type: 'flash', now: now() }))),
          skills.pipe(map((command): Action => ({ ...command, now:now() }))),
          trim.pipe(map((direction): Action => ({type:'trim',direction,now:now()}))),
          helm.pipe(map((input): Action => typeof input==='number' ? {type:'helm',lane:input,now:now()} : 'bearing' in input ? {type:'aim',bearing:input.bearing,now:now()} : input.held ? {type:'helm',...input,now:now()} : {type:'helmRelease',now:now()}))),
      ) : of<Action>({ type: 'pause', now: now() })),
      scan(advanceVoyage, prepared),distinctUntilChanged(),
      takeUntil(dock),
      takeWhile(s => s.phase !== 'arrived' && s.phase !== 'lost' && s.phase !== 'moored' && s.phase !== 'ashore', true),
    );
  }));
}

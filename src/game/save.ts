import { courseSampleMs } from './offcourse.ts';
import { maxYawRate } from './helm.ts';
import { reachCount, mapId, voyageTimeScale, mapExpansion } from './atlas.ts';
import { trimLimit } from './wind.ts';
import { channel } from './channels.ts';
import { blankChart, observeCourse, segmentCount } from './exploration.ts';
import { friendlyIsland } from './factions.ts';
import { visitedIsland } from './islands.ts';
import { legacyAids, legacyGear, isAid, slots, type Slot, type Gear, type LegacyGear, type Loadout, emptyInventory, reaches, fish, skillIds, stages, type Skill } from './campaign.ts';
import { retreatFraction, cameraTime, shipTime, fogEntry, voyageAchievements, steering, passed, difficulties, voyageRules, initial, type State } from './game.ts';

export type Logbook = { version:7; sectors:Record<number,Record<number,number[]>>; charts:number[][]; seals: Skill[][]; fresh: Skill[]; best: (number|null)[]; voyage: State };
export function newLogbook(): Logbook {
  return { version:7, sectors:{}, charts:stages.map(blankChart), seals:stages.map(()=>[]), fresh:[], best:stages.map(()=>null), voyage:initial('rescue') };
}
const finite = (value:unknown) => typeof value === 'number' && Number.isFinite(value);
const count = (n:number, max:number) => Number.isInteger(n) && n>=0 && n<=max;
const isLegacyGear = (id:unknown):id is LegacyGear => typeof id==='string' && Object.hasOwn(legacyGear,id);

// 页面关闭时的 performance.now() 只属于旧页面。恢复后由 resume 设置新基准。
export function decodeLogbook(raw:string|null): Logbook|null {
  try {
    const data = JSON.parse(raw ?? 'null') as (Omit<Logbook,'version'> & {version:1|2|3|4|5|6|7}) | null;
    if (!data || ![1,2,3,4,5,6,7].includes(data.version) || !Array.isArray(data.best) || data.best.length!==stages.length
      || !data.best.every(n=>n===null || (finite(n)&&n>=0))) return null;
    const validSkills = (list: unknown): list is Skill[] => Array.isArray(list) &&
      list.every(id => typeof id === 'string' && Object.hasOwn(fish,id)) && new Set(list).size === list.length;
    const legacy = data.version === 1;
    const seals = legacy ? stages.map(() => []) : data.seals;
    if (!Array.isArray(seals) || seals.length !== stages.length || !seals.every(validSkills)) return null;
    const fresh = legacy ? [] : data.fresh;
    if (!validSkills(fresh)) return null;
    const inventory = emptyInventory();
    if (data.version >= 3) {
      if (!data.voyage.inventory || !skillIds.every(id => count(['windlass','flyingfish','net'].includes(id) ? data.voyage.inventory[id] ?? 0 : data.voyage.inventory[id],Number.MAX_SAFE_INTEGER))) return null;
      Object.assign(inventory, data.voyage.inventory);
    } else if (data.version === 2) {
      for (const id of skillIds) inventory[id] = seals.filter(port => port.includes(id)).length -
        Number(data.voyage.phase === 'arrived' && fresh.includes(id));
    }
    function migrateChart(raw:unknown,level:number) {
      if (!Array.isArray(raw) || !(raw.length===segmentCount || data!.version<5 && raw.length===240) ||
          !raw.every(mask=>count(mask,data!.version<4?31:1023))) throw Error('海图存档无效');
      if(data!.version>=5) return raw as number[];
      const chart=blankChart();
      raw.forEach((mask,bin)=>{
        const f=(bin+.5)/raw.length, index=Math.floor(f*segmentCount);
        chart[index]=data!.version===4 ? mask : channel(level,f).centers.reduce((bits,lane,i)=>{
          const rank=Math.round((lane*channel(level,f).width+1)*2);
          return bits | (mask & (1<<rank) ? 1<<i:0);
        },0);
      });
      return chart;
    }
    if(data.charts && (!Array.isArray(data.charts) || data.charts.length!==stages.length))return null;
    const charts=(data.charts ?? stages.map(blankChart)).map((chart,i)=>migrateChart(chart,i+1));
    const sectors:Logbook['sectors']={};
    for(const [key,entries] of Object.entries(data.sectors ?? {})) {
      const level=Number(key);
      if(!count(level-1,stages.length-1))return null;
      sectors[level]={};
      for(const [id,chart] of Object.entries(entries)) {
        const reach=Number(id);
        if(!count(reach,reachCount-1))return null;
        sectors[level][reach]=migrateChart(chart,mapId({level,reach}));
      }
    }
    const defaults = initial('rescue');
    const s = {...defaults, ...data.voyage, readyAt:{...defaults.readyAt,...data.voyage.readyAt},
      sectorCharts:sectors[data.voyage.level] ?? {},chart:sectors[data.voyage.level]?.[data.voyage.reach] ?? charts[data.voyage.level-1], motionTime:data.voyage.motionTime ?? data.voyage.elapsed, inventory, difficulty:data.voyage.difficulty ?? 'normal'};
    if (!Array.isArray(s.loadout) || s.loadout.length !== 2 ||
        !s.loadout.every(id=>id === null || isLegacyGear(id))) s.loadout = [null,null];
    if (!finite(s.berthTime) || s.berthTime<0 || typeof s.pausedAtBerth!=='boolean' ||
      s.pausedAtBerth && (s.phase!=='paused' || !s.shoreLatch || typeof s.berth!=='string')) return null;
    if (!finite(s.motionTime) || s.motionTime<0 || !finite(s.anchorLeft) || s.anchorLeft<0 || s.anchorLeft>1500 || !finite(s.bearingUntil) || !finite(s.readyAt.bearing) || !finite(s.readyAt.survey)) return null;
    if (!finite(s.readyAt.cruise) || !Array.isArray(s.courseDirection) || s.courseDirection.length!==2 || !s.courseDirection.every(finite)) return null;
    if (!finite(s.yawRate) || Math.abs(s.yawRate)>maxYawRate+1e-6 ||
        s.targetBearing!==null && (!finite(s.targetBearing) || Math.abs(s.targetBearing)>Math.PI+1e-6)) return null;
    if (s.cruise && (!s.loadout.includes('cruise') || !count(s.cruise.rank,9) || !finite(s.cruise.tolerance))) s.cruise=null;
    if (!Object.hasOwn(difficulties,s.difficulty)) return null;
    if(data.version<5) {
      const old=s.elapsed, extra=old*(voyageTimeScale-1);
      s.elapsed+=extra;
      s.cameraLead*=voyageTimeScale;
      const bound=retreatFraction(s)*voyageRules(s).duration;
      s.trimOffset=Math.max(-bound,Math.min(bound,s.trimOffset*voyageTimeScale));
      for(const key of Object.keys(s.readyAt) as LegacyGear[]) if(s.readyAt[key]>old) s.readyAt[key]+=extra;
      if(s.boostUntil>old)s.boostUntil+=extra;
      if(s.bearingUntil>old)s.bearingUntil+=extra;
      s.turn={at:s.motionTime,position:s.turn.position,velocity:s.turn.velocity/mapExpansion};
      s.contact=null;s.net=null;s.shots=[];
    }
    if (!finite(s.cameraLead) || !finite(s.trimOffset) || Math.abs(s.trimOffset)>trimLimit*voyageRules(s).duration+1e-6 || cameraTime(s)<-1e-6 || cameraTime(s)>voyageRules(s).duration+1e-6 || shipTime(s)<-1e-6 || shipTime(s)>voyageRules(s).duration+1e-6) return null;
    if (s.mode!=='rescue' || !count(s.level-1,stages.length-1)) return null;
    if (!count(s.reach,reachCount-1) || !count(s.weatherSeed,0xffffffff) || !count(s.windSeed,0xffffffff) ||
      !count(s.priorFog,3) || !count(s.completedLights,5*s.reach) || !count(s.priorDelivered,s.reach*10) || !validSkills(s.pendingSeals)) return null;
    const point=(p:unknown)=>Array.isArray(p) && p.length===2 && p.every(finite);
    if (!count(s.pirateHits,3) || !finite(s.snaredUntil) || !finite(s.reloadAt) ||
      !Array.isArray(s.rounds) || s.rounds.length!==2 || !s.rounds.every(n=>count(n,2)) ||
      !Array.isArray(s.shots) || s.shots.length>3 || !s.shots.every(shot=>point(shot.origin) && point(shot.direction) && finite(shot.at)) ||
      s.net && (!point(s.net.point) || !finite(s.net.at))) return null;
    if (!count(s.offCourseDamage,12) || !Number.isSafeInteger(s.offCourseMs) || s.offCourseMs<0 || s.offCourseMs%courseSampleMs!==0) return null;
    if (!finite(s.shoreDamage) || s.shoreDamage<0 || s.shoreDamage>13 || typeof s.shoreLatch!=='boolean' || s.phase==='moored' && typeof s.berth!=='string') return null;
    if (s.phase==='ashore' && (!s.shoreLatch || !visitedIsland(s))) return null;
    if (!count(s.vouchers,Number.MAX_SAFE_INTEGER) || !s.islandWork || typeof s.islandWork!=='object' || Array.isArray(s.islandWork)) return null;
    for (const [shore, work] of Object.entries(s.islandWork)) {
      const island = friendlyIsland(mapId(s),shore);
      if (!island || !work || typeof work.mail!=='boolean' || !count(work.signals,island.services.includes('signal') ? island.signal.length : 0)) return null;
    }
    if (typeof s.confronted!=='boolean' || !count(s.enemyDamage,13)) return null;
    if (s.contact && (!['chase','return','warning','impact'].includes(s.contact.phase) ||
      !finite(s.contact.since) || ![s.contact.target,s.contact.position].every(p=>Array.isArray(p) && p.length===2 && p.every(finite)))) return null;
    const route = reaches[mapId(s)-1].route;
    if (!['idle','paused','moored','ashore','sailing','lost','arrived'].includes(s.phase)
      || ![s.charge,s.shield,s.escort,s.doubleDelivery].every(value=>typeof value==='boolean')
      || !Array.isArray(s.marks) || s.marks.length>5 || !s.marks.every(m=>['perfect','lit','miss'].includes(m))
      || !Array.isArray(s.cleared) || !s.cleared.every(i=>count(i,route.length-1))
      || !count(s.nextEncounter,route.length) || !count(s.aboard,2) || !count(s.delivered,10)
      || !count(s.groundings,voyageRules(s).damageLimit) || !finite(s.lane) || Math.abs(s.lane)>1
      || ![s.elapsed,s.turn.at,s.turn.position,s.turn.velocity,...skillIds.map(id=>s.readyAt[id]),s.boostUntil,s.score].every(finite)
      || s.elapsed<0 || typeof s.message!=='string') return null;
    if (data.voyage.cruise===undefined) {
      // Older logs stored the start of a turn toward a destination lane.
      const seconds=Math.max(0,s.motionTime-s.turn.at)/1000;
      const delta=s.lane-s.turn.position;
      const speed=Math.sign(delta)*(s.turn.speed ?? 270/(173*mapExpansion));
      const shift=speed*seconds+(s.turn.velocity-speed)*(1-Math.exp(-8*seconds))/8;
      const position=(delta===0 || (delta-shift)*delta<=0) ? s.lane : s.turn.position+shift;
      s.turn={at:s.motionTime,position:Math.max(-1,Math.min(1,position)),velocity:0};
      s.lane=0;
    }
    if (data.voyage.nextFog === undefined) {
      s.nextFog = s.marks.filter((_, i) => fogEntry(s, i) * voyageRules(s).duration <= shipTime(s)).length;
    }
    if (!count(s.nextFog, s.marks.length)) return null;
    if (!data.charts) {
      const position = shipTime(s)/voyageRules(s).duration;
      s.chart = observeCourse(s.level,s.chart,position,position,()=>steering(s).position);
      if (s.reach===0) charts[s.level-1] = s.chart;
    }
    // 短暂的鱼群动画可在读档时结束，已生效的清礁、航速及冷却保存在航程中。
    return {version:7, sectors, charts, best:data.best, seals, fresh, voyage:{...s,trim:0,lane:s.helmHeld || data.version<7 ? 0 : s.lane,helmHeld:false,nudgeUntil:0,maneuverSince:0,last:0,cast:null,phase:s.phase==='sailing'?'paused':s.phase,
      targetBearing:s.helmHeld || s.trim ? null : s.targetBearing,
      flashAt:finite(s.flashAt)?s.flashAt:-Infinity, feedbackAt:finite(s.feedbackAt)?s.feedbackAt:-Infinity}};
  } catch { return null; }
}

export function readLogbook(raw:string|null):Logbook {
  return decodeLogbook(raw)??newLogbook();
}

export function recordVoyage(book:Logbook,s:State): Logbook {
  const charts = book.charts.slice();
  charts[s.level-1]=s.reach===0 ? s.chart : s.sectorCharts[0] ?? charts[s.level-1];
  if (s.mode !== 'rescue') {
    const voyage = book.voyage.level === s.level && book.voyage.reach===0 ? {...book.voyage,chart:s.chart} : book.voyage;
    return {...book,charts,voyage,sectors:{...book.sectors,[s.level]:{...book.sectors[s.level],0:s.chart}}};
  }
  const best = [...book.best];
  const sectors={...book.sectors,[s.level]:{...book.sectors[s.level],...s.sectorCharts,[s.reach]:s.chart}};
  if (!passed(s)) return {...book, sectors, charts, best, fresh:[], voyage:s};
  const index = s.level - 1;
  best[index] = Math.max(best[index] ?? 0, s.score);
  const earned = voyageAchievements(s);
  const added = earned.filter(id => !book.seals[index].includes(id));
  const seals = book.seals.slice();
  seals[index] = [...seals[index], ...added];
  const repeatedSave = book.voyage.phase === 'arrived' && book.voyage.level === s.level;
  return {version:7, sectors, charts, best, seals, fresh:repeatedSave && !added.length ? book.fresh : added, voyage:s};
}

export type IslandCheckpoint = {savedAt:number; book:Logbook};
export function islandCheckpoint(book:Logbook, savedAt:number):IslandCheckpoint|null {
  return visitedIsland(book.voyage) && count(savedAt,8640000000000000) ? {book,savedAt} : null;
}
export function readIslandCheckpoint(raw:string|null):IslandCheckpoint|null {
  if (!raw) return null;
  try {
    const {book,savedAt} = JSON.parse(raw);
    const parsed=decodeLogbook(JSON.stringify(book));
    return parsed?islandCheckpoint(parsed,savedAt):null;
  } catch { return null; }
}

// 抵港快照保留本局消耗后的库存。新印记对应的奖励在结算时加入背包。
export function packedInventory(book: Logbook) {
  const inventory = {...book.voyage.inventory};
  if (book.voyage.phase === 'arrived') for (const id of book.fresh) inventory[id]++;
  return inventory;
}

export function arrivalStock(book: Logbook, id: Gear): number {
  if (!isLegacyGear(id)) return 0;
  if (!isAid(id)) return packedInventory(book)[id];
  const seal = legacyAids[id].seal;
  return Number(!seal || book.seals.some(port=>port.includes(seal)));
}
export function canEquip(book: Logbook, slot: Slot, id: Gear | null) {
  const s = book.voyage;
  if (s.mode!=='rescue' || (s.phase!=='arrived' && !visitedIsland(s)?.services.includes('outfit'))) return false;
  if (s.rounds[slot]>0) return false;
  if (id === null) return true;
  const other = slot===0 ? 1 : 0;
  return arrivalStock(book,id) > Number(s.loadout[other]===id && s.rounds[other]===0);
}

export function equip(book: Logbook, slot: Slot, id: Gear | null): Logbook {
  if (!slots.includes(slot) || id!==null && !isLegacyGear(id) || !canEquip(book,slot,id)) return book;
  const loadout: Loadout = [...book.voyage.loadout];
  loadout[slot] = id;
  return {...book,voyage:{...book.voyage,loadout}};
}

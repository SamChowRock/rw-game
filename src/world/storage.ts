import { unitsPerSupply } from './head-seas.ts';
import { aids, gear, isAid, isConsumable, slots, skillIds, worldGearTuning, worldItemIds, type Skill } from '../game/campaign.ts';
import { isDifficulty, type Difficulty } from '../game/game.ts';
import { packedInventory, readIslandCheckpoint, decodeLogbook } from '../game/save.ts';
import { harborReef, landAt, portLocation, regions } from './atlas.ts';
import { harborReefOpen } from './passage-gear.ts';
import { pirateFire, pirateMaxHp } from './pirates.ts';
import { lookoutRules } from './encounters.ts';
import { monsterRules, restoreMonsterNotes } from './sea-monster.ts';
import { restoreDaylight } from './daylight.ts';
import { restoreWaveTrial, waveRecordCredit } from './wave-trial.ts';
import { restoreInlet } from './inlet-rescue.ts';
import { validDriftwood } from './driftwood.ts';
import { creditAwards, fit, issueStarterGear, newWorld, passengerCount, returnToLastPort, savePointName, settlePortVoyage, slotCapacity, spareItemCount, stockFastSails } from './harbor.ts';
import { grappleMarkerMs, netPoint, netRules, passageCatalog, passageFamilies, passageLifetimeMs, recordAdditionalSea, stockCargo, type PassageEvent, type PassageState, type Sighting } from './passage-events.ts';
import { creditQuestRewards, normalizeQuestLog } from './quests.ts';
import { cleanPlaytime, restoreLogbook } from './logbook.ts';
import { resupplySlot } from './resupply.ts';
import { outerChapters, restoreDispatch } from './outer-chapters.ts';
import { restorePost } from './post.ts';
import { restoreOutfitPresets } from './outfit-presets.ts';
import { restoreShipping } from './shipping.ts';
import { restoreRequests } from './sea-requests.ts';
import { blueprintPagePrice, chartFragmentPrice, grapplePrice } from './shop-ledger.ts';
import { blueprintIds, blueprints, collectFragment, isBlueprint, localBlueprints, shipLimit, syncFittings, upgradeTracks } from './ship-upgrades.ts';
import { cleanMarkers, hasChartedWorld } from './survey.ts';
import type { Point, Region, Ship, ShopBook, World } from './types.ts';

const autoKey='fog-harbor-world-v1', islandKey='fog-harbor-world-island-v1';
const backupKey='fog-harbor-world-backup-v1', identityKey='fog-harbor-world-id', clockKey='fog-harbor-world-clock-v1';
const migratedKey='fog-harbor-world-migrated', legacyKey='fog-harbor-logbook-v1';
const places=Object.values(regions).flatMap(r=>r.places);
const portIds=new Set(places.filter(p=>p.kind==='port').map(p=>p.id));
const raftIds=new Set(places.filter(p=>p.kind==='raft').map(p=>p.id));
const count=(n:unknown,max=Number.MAX_SAFE_INTEGER):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=0&&n<=max;
const finite=(n:unknown):n is number=>typeof n==='number'&&Number.isFinite(n);
const string=(id:unknown):id is string=>typeof id==='string';
const nullableString=(x:unknown)=>x===null||string(x);
const strings=(a:unknown):a is string[]=>Array.isArray(a)&&a.every(string);
const point=(a:unknown)=>Array.isArray(a)&&a.length===2&&a.every(finite);
const object=(v:unknown)=>!!v&&typeof v==='object'&&!Array.isArray(v);
const skills=(v:unknown)=>strings(v)&&v.every(id=>skillIds.includes(id as Skill))&&new Set(v).size===v.length;
const region=(id:string)=>string(id)&&Object.hasOwn(regions,id);
const read=(store:Storage,key:string)=>{try{return store.getItem(key)}catch{return null}};
function write(store:Storage,key:string,value:string) {
  try {store.setItem(key,value);return true;} catch {return false;}
}

function pointInRegion(p:Point,r:Region) {
  return point(p)&&p[0]>=0&&p[0]<=r.width&&p[1]>=0&&p[1]<=r.height;
}

function validPassage(state:PassageState) {
  return object(state)&&count(state.random,0xffffffff)&&finite(state.remaining)&&state.remaining>=0&&
    Array.isArray(state.bag)&&state.bag.length<=3&&new Set(state.bag).size===state.bag.length&&state.bag.every(f=>passageFamilies.includes(f))&&
    Array.isArray(state.recent)&&state.recent.length<=3&&state.recent.every(kind=>string(kind)&&Object.hasOwn(passageCatalog,kind))&&
    Array.isArray(state.active)&&state.active.length<=3;
}

function validPassageEvent(event:PassageEvent,r:Region,ms:number) {
  if(!object(event)||!string(event.kind)||!Object.hasOwn(passageCatalog,event.kind)||!finite(event.expiresAt)||!pointInRegion(event.point,r)||
    event.cargoItem!==undefined&&(event.kind!=='cargo'||!string(event.cargoItem)||!isConsumable(event.cargoItem))||
    event.fragment!==undefined&&(event.kind!=='cargo'&&event.kind!=='fisher'||!isBlueprint(event.fragment)))return false;
  if(event.drift!==undefined)return event.kind==='logs'&&event.net===undefined&&
    validDriftwood(event.drift,event.point,r,event.expiresAt)&&event.drift.startedAt<=ms&&ms<event.expiresAt;
  const net=event.net;
  if(net===undefined)return true; // Older nets have only a center point.
  const rules=netRules(r.id);
  if(event.kind!=='net'||!object(net)||!finite(net.angle)||net.halfLength!==rules.halfLength||
    net.lookout!==undefined&&(!finite(net.lookout)||net.lookout<155||net.lookout>300)||
    net.hit!==undefined&&typeof net.hit!=='boolean')return false;
  return event.expiresAt>ms&&event.expiresAt<=Number.MAX_SAFE_INTEGER&&event.expiresAt<=ms+(net.hit?rules.durationMs:passageLifetimeMs)&&
    pointInRegion(netPoint(event.point,net.angle,-net.halfLength),r)&&pointInRegion(netPoint(event.point,net.angle,net.halfLength),r);
}

function restorePassage(w:World) {
  const {region,voyage}=w.ship,passage=voyage.passage;
  // Only ports and moored islands can be restored. Neither retains motion.
  delete voyage.velocity;
  delete voyage.trim;
  delete voyage.headSea;
  delete voyage.pendingMouth;
  delete voyage.seaBrakeUntil;
  if(passage===undefined)return;
  const r=regions[region];
  if(!validPassage(passage)){delete voyage.passage;return;}
  passage.active=passage.active.filter(event=>validPassageEvent(event,r,voyage.ms));
  if(Array.isArray(passage.departingFishers)){
    passage.departingFishers=passage.departingFishers.filter(boat=>object(boat)&&pointInRegion(boat.point,r)&&
      (boat.direction===-1||boat.direction===0||boat.direction===1));
  }else delete passage.departingFishers;
  for(const event of passage.active){
    if(event.kind==='cargo')stockCargo(passage,event);
    if(event.fragment&&!blueprints[event.fragment].pages.some(page=>page.sea===region)){
      // A find rolled before pages had home seas keeps its bonus if a local page is still available.
      const missing=localBlueprints(w,region);
      event.fragment=missing.find(id=>!passage.active.some(other=>other.fragment===id))??missing[0];
    }
  }
}

function readSightings(raw:unknown):Sighting[] {
  const sightings:Sighting[]=[];
  if(Array.isArray(raw))for(const entry of raw){
    if(!entry||!string(entry.kind)||!Object.hasOwn(passageCatalog,entry.kind)||!string(entry.region)||!region(entry.region))continue;
    if(sightings.some(s=>s.kind===entry.kind))continue;
    const sight:Sighting={kind:entry.kind,region:entry.region};
    if(Array.isArray(entry.otherSeas))for(const sea of entry.otherSeas)if(string(sea))recordAdditionalSea(sight,sea);
    sightings.push(sight);
  }
  return sightings;
}

function readShopBook(raw:unknown):ShopBook {
  const saved=(object(raw)?raw:{}) as Partial<ShopBook>;
  const chartBought=count(saved.chartBought)?saved.chartBought:0;
  const chartSpent=count(saved.chartSpent)?Math.min(saved.chartSpent,chartBought):0;
  const pages:ShopBook['pages']=[];
  if(Array.isArray(saved.pages))for(const entry of saved.pages){
    if(!isBlueprint(entry?.id)||!blueprints[entry.id].pages.some(page=>page.sea===entry.sea))continue;
    if(!pages.some(page=>page.id===entry.id&&page.sea===entry.sea))pages.push({id:entry.id,sea:entry.sea});
  }
  const book:ShopBook={chartBought,chartSpent,pages};
  if(saved.grappleBought===true)book.grappleBought=true;
  return book;
}

function restoreShopPurchases(w:World,atSave=w.progress.shop) {
  const {chartBought,pages,grappleBought}=w.progress.shop;
  // The island wallet already paid for every receipt present at that save point.
  let due=Math.max(0,chartBought-atSave.chartBought)*chartFragmentPrice;
  for(const [index,{id,sea}] of pages.entries()){
    collectFragment(w,id,sea);
    if(index>=atSave.pages.length)due+=blueprintPagePrice(index);
  }
  if(grappleBought){
    if(!w.progress.aids.includes('grapple'))w.progress.aids.push('grapple');
    if(!atSave.grappleBought)due+=grapplePrice;
  }else{
    w.progress.aids=w.progress.aids.filter(id=>id!=='grapple');
  }
  w.ship.coins=Math.max(0,w.ship.coins-due);
}

function mergeRescues(...lists:unknown[]):string[] {
  const rescued=new Set<string>();
  for(const list of lists){
    if(!Array.isArray(list))continue;
    for(const id of list)if(raftIds.has(id))rescued.add(id);
  }
  return [...rescued];
}

function restoreSkillEffects(w:World){
  const s=w.ship,v=s.voyage,r=regions[s.region];
  const active=(until:unknown,duration:number)=>finite(until)&&until>v.ms&&until<=v.ms+duration;
  const localEffect=(effect:{region:string;origin:Point;until:number},duration:number)=>
    object(effect)&&effect.region===r.id&&pointInRegion(effect.origin,r)&&active(effect.until,duration);

  if(typeof v.patchedHull!=='boolean')delete v.patchedHull;
  delete v.returnTurn;
  const turn=v.turnabout;
  if(turn!==undefined&&(!object(turn)||!finite(turn.at)||turn.at<0||turn.at>v.ms||turn.at+aids.aboutFace.duration<=v.ms||
    !finite(turn.heading)||!finite(turn.speed)||turn.speed<0))delete v.turnabout;
  const guard=v.ballastGuard;
  if(guard!==undefined&&(!object(guard)||guard.region!==r.id||!active(guard.until,aids.ballast.duration)||!string(guard.mouth)||
    !r.exits.some(exit=>exit.id===guard.mouth)&&r.tideGate?.mark.id!==guard.mouth))delete v.ballastGuard;
  if(!active(v.calmUntil,aids.calmSeas.duration))delete v.calmUntil;

  const marker=v.grappleMarker;
  if(marker!==undefined&&(!localEffect(marker,grappleMarkerMs)||!pointInRegion(marker.target,r)))delete v.grappleMarker;
  const scan=v.sounding;
  if(scan!==undefined&&(!localEffect(scan,aids.soundReefs.duration)||!finite(scan.heading)||!strings(scan.reefIds)||
    !scan.reefIds.every(id=>r.places.some(p=>p.id===id&&p.reef))))delete v.sounding;
  else if(scan){
    // Older saves stored the original cast location. Keep its contacts and remaining time.
    scan.origin=[...s.point];scan.heading=s.heading;
    scan.reefIds=[...new Set(scan.reefIds)];
  }
}

function restoreOldPatrols(s:Ship) {
  // A voyage saved with one pirate keeps that boat's hits, net and clearance.
  for(const [id,enemy] of Object.entries(s.voyage.enemies)){
    if(typeof enemy.hits==='number'){enemy.hits=[enemy.hits];delete enemy.maxHp;}
    const place=places.find(p=>p.id===id&&p.kind==='pirate');
    if(!place)continue;
    // Old patrols sank at their tier. Preserve sunk ships and partial damage separately.
    const previous=enemy.maxHp??place.tier??1,maxHp=pirateMaxHp(place);
    if(previous!==maxHp)enemy.hits=enemy.hits.map(n=>n>=previous?maxHp:n);
    enemy.maxHp=maxHp;
  }
  const old=s as Ship & {snaredUntil?:number};
  if(s.pirates===undefined){
    s.pirates=[];
    const c=s.contact;
    if(c && (c.phase==='chase'||c.phase==='return')){
      s.pirates.push({...c,homeId:s.enemyId!,phase:c.phase,patrolIndex:0,snaredUntil:old.snaredUntil??0});
      s.contact=null;
    }
  }
  delete old.snaredUntil;
  for(const boat of s.pirates)boat.homeId??=s.enemyId!;
}

function restorePatrols(s:Ship) {
  const r=regions[s.region],v=s.voyage;
  for(const boat of s.pirates){
    // A new headland can cover a position saved by the previous map.
    if(landAt(r,boat.position))boat.position=[...r.places.find(p=>p.id===boat.homeId)!.point];
    if(!count(boat.nextFireAt)||boat.nextFireAt>v.ms+pirateFire.reloadMs)delete boat.nextFireAt;
    if(!count(boat.lastRamAt)||boat.lastRamAt>v.ms)delete boat.lastRamAt;
  }
  const shells=v.pirateShells;
  if(!Array.isArray(shells)||shells.length>2||!r.places.some(p=>p.kind==='pirate')||
    !shells.every((shot,i)=>shot&&pointInRegion(shot.origin,r)&&pointInRegion(shot.target,r)&&
      count(shot.at,v.ms)&&v.ms-shot.at<pirateFire.flightMs+pirateFire.splashMs&&
      (!i||shot.at-shells[i-1].at>=pirateFire.staggerMs)))delete v.pirateShells;
}

function restoreSlotReserves(w:World) {
  const s=w.ship,saved=Array.isArray(s.slotReserves)?s.slotReserves:[];
  // Old loadouts reserved one copy per occupied slot. Give those copies priority.
  s.slotReserves=s.loadout.map(()=>0);
  for(const [slot,id] of s.loadout.entries()){
    const extra=saved[slot];
    if(id&&isConsumable(id)&&count(extra)){
      s.slotReserves[slot]=Math.min(extra,slotCapacity-1,spareItemCount(w,id));
    }
  }
  const pending:NonNullable<typeof s.voyage.resupplySlots>={};
  if(s.phase==='ashore'&&object(s.voyage.resupplySlots)){
    for(const slot of s.loadout.keys()){
      const target=resupplySlot(s,slot);
      if(target)pending[slot]={id:target.id,quantity:target.quantity};
    }
  }
  if(Object.keys(pending).length)s.voyage.resupplySlots=pending;
  else delete s.voyage.resupplySlots;
}

// Resolve equipped skills only after the quest rewards and shop receipts have been applied.
function restoreSkillSlots(w:World) {
  const s=w.ship,v=s.voyage,available=new Set(w.progress.aids);
  for(const [slot,id] of s.loadout.entries()){
    if(!id||!isAid(id))continue;
    if(!available.delete(id))s.loadout[slot]=null;
    s.rounds[slot]=0;
    s.slotReserves[slot]=0;
  }
  if(v.towedSurvivor!==undefined&&(!w.progress.rescued.includes(v.towedSurvivor)||!s.loadout.includes('rescueBoat')))delete v.towedSurvivor;
  const keeper=v.keeper;
  if(keeper!==undefined&&(!keeper||!finite(keeper.since)||keeper.since<0||keeper.since>v.ms||
    !(keeper.stage==='aboard'&&passengerCount(s)>0||keeper.stage==='atLamp'&&w.progress.lights['湾口灯'])))delete v.keeper;
}

function validShip(w:World) {
  const s=w.ship,slots=shipLimit(w,'gear');
  if(!s||!region(s.region)||!portIds.has(s.lastPort)||!point(s.point)||
    !['setup','port','sailing','moored','ashore','paused','away','lost'].includes(s.phase)||
    !['sailing','moored'].includes(s.resume)||!isDifficulty(s.difficulty)||
    !count(s.tier,2)||!count(s.supplies,shipLimit(w,'supplies'))||!count(s.hp,shipLimit(w,'hull'))||
    !finite(s.used)||s.used<0||s.used>=1||!count(s.coins)||!count(s.aboard,shipLimit(w,'berths'))||!count(s.seed,0xffffffff))return false;
  if(s.phase==='ashore'&&!regions[s.region].places.some(p=>p.id===s.berth&&p.kind==='island'))return false;
  if((s.phase==='setup'||s.phase==='port')&&!regions[s.region].places.some(p=>p.id===s.berth&&p.id===s.lastPort&&p.kind==='port'))return false;
  if(![s.heading,s.yaw,s.speed,s.berthMs,s.boostUntil,s.anchorUntil,s.bearingUntil].every(finite)||
    s.bearingReading!==undefined&&!nullableString(s.bearingReading)||s.helm!==null&&!finite(s.helm)||![s.berth,s.latch,s.fog,s.enemyId,s.bearingId].every(nullableString)||
    ![s.shield,s.escort,s.charge].every(v=>typeof v==='boolean')||!string(s.message)||
    !object(s.readyAt)||!Object.values(s.readyAt).every(finite)||!strings(s.credited)||
    !object(s.inventory)||!worldItemIds.every(id=>count(s.inventory[id]))||
    !Array.isArray(s.rounds)||s.rounds.length!==slots||!s.rounds.every(n=>count(n,2))||
    !Array.isArray(s.loadout)||s.loadout.length!==slots||!s.loadout.every(id=>id===null||string(id)&&Object.hasOwn(gear,id)))return false;
  if(!Array.isArray(s.shots)||!s.shots.every(v=>point(v.origin)&&point(v.direction)&&finite(v.at))||
    s.contact!==null&&(!['warning','impact'].includes(s.contact.phase)||!point(s.contact.position)||!point(s.contact.target)||!finite(s.contact.since))||
    !Array.isArray(s.pirates)||s.pirates.length>4||!s.pirates.every(p=>object(p)&&count(p.patrolIndex,1)&&
      ['chase','return'].includes(p.phase)&&point(p.position)&&point(p.target)&&finite(p.since)&&finite(p.snaredUntil))||
    new Set(s.pirates.map(p=>p.homeId+'/'+p.patrolIndex)).size!==s.pirates.length||
    s.net!==null&&(!point(s.net.point)||!finite(s.net.at))||
    s.cruise!==null&&(!Array.isArray(s.cruise)||!s.cruise.every(v=>region(v.region)&&point(v.point)))) return false;
  const v=s.voyage;
  if(!v||!finite(v.ms)||v.ms<0||![v.score,v.delivered,v.lights,v.groundings].every(n=>count(n))||
    (v.stormPassages!==undefined&&!count(v.stormPassages))||
    ![v.doubleDelivery,v.paidRepair,v.escaped,v.evadedShell].every(b=>typeof b==='boolean')||
    ![v.approached,v.crossedLit,v.deliveredAt,v.cleared].every(strings)||!nullableString(v.struck)||
    !object(v.islandWork)||!Object.values(v.islandWork).every(work=>typeof work.mail==='boolean'&&count(work.signals))||
    !object(v.enemies)||!Object.values(v.enemies).every(e=>object(e)&&typeof e.confronted==='boolean'&&
      Array.isArray(e.hits)&&e.hits.length<=2&&e.hits.every(n=>count(n))&&
      (e.volley===undefined||object(e.volley)&&count(e.volley.round,lookoutRules.dense.rounds)&&e.volley.round>=1))) return false;
  for(const boat of s.pirates){
    const place=regions[s.region].places.find(p=>p.kind==='pirate'&&p.id===boat.homeId);
    if(!place||!(v.enemies[place.id]?.hits[boat.patrolIndex]<pirateMaxHp(place)))return false;
  }
  const a=s.settlement;
  return a===null||(portIds.has(a.port)&&skills(a.fresh)&&[a.health,a.score,a.lights,a.supplies,a.delivered].every(n=>count(n))&&
    (a.pendingItems===undefined||skills(a.pendingItems)&&a.pendingItems.every(id=>a.fresh.includes(id)))&&
    (a.hullLimit===undefined||upgradeTracks.hull.limits.some(limit=>limit===a.hullLimit))&&
    (a.freshAids===undefined||strings(a.freshAids)&&a.freshAids.every(id=>Object.hasOwn(aids,id))));
}
function restoreWorldVictory(w:World){
  const p=w.progress,log=p.quests;
  if(p.originalWorldVictory!=='earned'&&p.originalWorldVictory!=='claimed')delete p.originalWorldVictory;
  const complete=hasChartedWorld(p);
  // The original fifth chapter used the same reward receipt as today's finale.
  const earlyClaim=log?.['main-world']==='claimed'&&log['main-far']==='claimed'&&log[outerChapters.at(-1)!.id]!=='claimed';
  if(earlyClaim||p.won&&!complete){
    const paid=earlyClaim||p.originalWorldVictory==='claimed'||w.ship.credited.includes('quest/main-world');
    p.originalWorldVictory=paid?'claimed':'earned';
  }
  p.won=complete;
}
const rebuiltLogs=new WeakSet<World>();
function parseWorld(raw:string|null,fromFile=false):World|null {
  if(!raw)return null;
  try {
    const w=JSON.parse(raw) as World,p=w.progress;
    if(fromFile&&!safeFileData(w))return null;
    if(w.version!==1||!string(w.id)||!w.id||!w.ship||!p||
      typeof p.tutorial!=='boolean'||typeof p.won!=='boolean'||!strings(p.visited)||!p.visited.every(region)||
      !strings(p.ports)||!p.ports.every(id=>portIds.has(id))||!strings(p.crossings)||!object(p.lights)||
      !Object.values(p.lights).every(v=>v==='lit'||v==='perfect')||!object(p.seals)||
      !Object.entries(p.seals).every(([id,seals])=>portIds.has(id)&&skills(seals))||
      !object(p.best)||!Object.entries(p.best).every(([id,v])=>portIds.has(id)&&count(v))||
      !object(p.charts)||!Object.entries(p.charts).every(([id,ch])=>region(id)&&strings(ch.places)&&object(ch.cells)&&Object.values(ch.cells).every(n=>n===1))||
      !strings(p.aids)||!p.aids.every(id=>Object.hasOwn(aids,id))||
      !count(p.practice.calm)||!count(p.practice.swift))return null;
    p.blueprints=Array.isArray(p.blueprints)?[...new Set(p.blueprints.filter(isBlueprint))]:[];
    p.aids=[...new Set(p.aids)];
    restoreOutfitPresets(p);
    restoreDaylight(p);
    restoreMonsterNotes(p);
    if(p.harborReefCleared!==true)delete p.harborReefCleared;
    if(Array.isArray(p.unfinishedSeas)){
      p.unfinishedSeas=p.visited.filter(id=>unitsPerSupply(id)&&p.unfinishedSeas!.includes(id));
    }else delete p.unfinishedSeas;
    restoreOldPatrols(w.ship);
    if(object(w.ship.inventory)&&w.ship.inventory.waterBag===undefined)w.ship.inventory.waterBag=0;
    if(!validShip(w))return null;
    restorePatrols(w.ship);
    if(!count(w.ship.patchLimit,worldGearTuning.patchLimit)||!w.ship.patchLimit)delete w.ship.patchLimit;
    restoreSlotReserves(w);
    // Older snapshots only recorded pickups since their last departure.
    const voyage=w.ship.voyage as typeof w.ship.voyage & {rescued?:unknown};
    delete voyage.reefImpact;
    // The bag was found in its recipient's sea, which can differ from this island's.
    const validMailPort=(id:string)=>portIds.has(id)&&p.visited.includes(portLocation(id).region)&&
      (id!==harborReef.port||harborReefOpen(p));
    const target=voyage.mailPort;
    if(w.ship.phase!=='ashore'||!target||target===w.ship.lastPort||!validMailPort(target))delete voyage.mailPort;
    const receipt=w.ship.settlement;
    if(receipt?.mailPort!==undefined&&!validMailPort(receipt.mailPort))delete receipt.mailPort;
    // At a save point a monster can only be submerged. Keep its remaining respite.
    const monster=voyage.seaMonster;
    if(monster!==undefined&&(!monster||monster.phase!=='cooldown'||!finite(monster.until)||
      monster.until<=voyage.ms||monster.until>voyage.ms+monsterRules.cooldownMs))delete voyage.seaMonster;
    p.rescued=mergeRescues(p.rescued,voyage.rescued);
    delete voyage.rescued;
    restoreSkillEffects(w);
    const fragments=w.ship.fragments;
    w.ship.fragments={};
    if(object(fragments))for(const id of blueprintIds){
      const rawPages:unknown=fragments[id],plan=blueprints[id];
      // Earlier unnumbered stacks keep their earned fraction on the new chart.
      const pages=Array.isArray(rawPages)?rawPages:
        count(rawPages,plan.pages.length-1)?plan.pages.slice(0,rawPages).map(p=>p.sea):[];
      for(const sea of pages)if(string(sea))collectFragment(w,id,sea);
    }
    if(object(p.pilotLessons))p.pilotLessons=Object.fromEntries(Object.entries(p.pilotLessons!).filter(([,seen])=>seen===true));
    else delete p.pilotLessons;
    const intro=p.pilotIntroPending;
    // The first chart is now taught only in port. Resume at the next live lesson.
    const previousLesson:unknown=p.firstSailLesson;
    if(p.chartReminderSeen!==true)delete p.chartReminderSeen;
    if(p.postReminderSeen!==true)delete p.postReminderSeen;
    if(previousLesson==='chart')p.firstSailLesson='rescue';
    if(p.tutorial||!['helm','rescue'].includes(p.firstSailLesson??''))delete p.firstSailLesson;
    if(p.tutorial||p.pilotLessons?.outfit||(intro!==true&&intro!=='station'&&intro!=='atlas'&&intro!=='outfit')){
      delete p.pilotIntroPending;
    }else p.pilotLessons??={};
    if(!p.pilotLessons||p.pilotLessons.skill||!p.pilotNewSkill||!p.aids.includes(p.pilotNewSkill))delete p.pilotNewSkill;
    p.shop=readShopBook(p.shop);
    restoreShopPurchases(w);
    p.sightings=readSightings(p.sightings);
    restoreWorldVictory(w);
    p.quests=normalizeQuestLog(p.quests);
    restorePost(w);
    restoreDispatch(w);
    restoreShipping(p,p.trade);
    restoreRequests(w);
    creditQuestRewards(w);
    issueStarterGear(w);
    syncFittings(w);
    restoreSkillSlots(w);
    const priorLog=voyage.log;
    restoreLogbook(w);
    restoreInlet(w);
    restoreWaveTrial(w);
    if(voyage.log&&voyage.log!==priorLog)rebuiltLogs.add(w);
    if(w.ship.phase==='port'&&passengerCount(w.ship)){
      w.ship.message=settlePortVoyage(w,w.ship.lastPort,w.ship.settlement);
    }
    cleanMarkers(p);
    return w;
  }catch{return null;}
}

function islandSnapshot(raw:string|null,worldId:string) {
  const w=parseWorld(raw);
  return w?.id===worldId&&w.ship.phase==='ashore'?w:null;
}

function restoreIslandProgress(island:World,current:World){
  island.ship.difficulty=current.ship.difficulty;
  const knownBlueprints=new Set([...current.progress.blueprints,...island.progress.blueprints]);
  const rescued=mergeRescues(current.progress.rescued,island.progress.rescued);
  const islandShop=island.progress.shop,islandTime=island.progress.playtime;
  // Like quest rewards, trial coins earned since this snapshot follow the world record.
  island.ship.coins+=current.progress.trials?.filter(id=>!island.progress.trials?.includes(id)).length??0;
  island.ship.coins+=current.progress.monsterNotes?.filter(note=>note.observed&&
    !island.progress.monsterNotes?.some(old=>old.kind===note.kind&&old.observed)).length??0;
  island.ship.coins+=waveRecordCredit(current.progress,island.progress);
  island.progress=structuredClone(current.progress);
  mergePlaytime(island,islandTime);
  if(islandShop.grappleBought)island.progress.shop.grappleBought=true;
  island.progress.blueprints=[...knownBlueprints];
  island.progress.rescued=rescued;
  cleanMarkers(island.progress);
  creditAwards(island);
  creditQuestRewards(island);
  restoreShopPurchases(island,islandShop);
  syncFittings(island);
  restoreSkillSlots(island);
  restoreInlet(island,true);
  restoreWaveTrial(island);
  if(rebuiltLogs.has(island)){
    // The first partial report starts after inherited rewards and chart discoveries.
    delete island.ship.voyage.log;
    restoreLogbook(island);
  }
}

// Setup holds only the unstarted profile, including assets migrated from early versions.
function canStoreWorld(w:World){return w.ship.phase==='setup'||savePointName(w)!==null;}

function migrate(store:Storage,w:World) {
  const book=decodeLogbook(read(store,legacyKey))??readIslandCheckpoint(read(store,'fog-harbor-island-save'))?.book;
  if(book) {
    w.ship.coins=book.voyage.vouchers;
    const inventory=packedInventory(book);
    inventory.turtle=Math.max(inventory.turtle,w.ship.inventory.turtle);
    w.ship.inventory={...inventory,waterBag:0};
    for(const aid of ['bearing','survey'] as const) {
      if(book.seals.some(seals=>seals.includes(aids[aid].seal)))w.progress.aids.push(aid);
    }
    // A crate already opened belongs to the old voyage. Reserve only usable stock.
    for(const slot of slots)if(!book.voyage.rounds[slot])fit(w,slot,book.voyage.loadout[slot]);
    stockFastSails(w.ship);
  }
  for(const mode of ['calm','swift'] as const) {
    const score=Number(read(store,'fog-harbor-'+mode));
    if(count(score))w.progress.practice[mode]=score;
  }
}
// A loaded ship may write only the snapshots it actually observed.
// Keeping the original strings also accepts the original unversioned save format.
type Baseline={auto:string|null;manual:string|null};
const baselines=new WeakMap<World,Baseline>();
function snapshots(store:Storage):Baseline {
  // A storage access error is not an empty slot. Let the session fall back to memory.
  return {auto:store.getItem(autoKey),manual:store.getItem(islandKey)};
}
function matches(base:Baseline,latest:Baseline){
  // Foreground time alone does not give one tab ownership of the voyage.
  return base.auto===latest.auto&&base.manual===latest.manual;
}

// The live ship can replace the contents of the same save-point object between
// writes. Remember its last saved timers even once the auxiliary key is folded in.
function timers(w:World){
  const s=w.ship;
  return {id:w.id,seed:s.seed,berth:s.berth,voyageMs:s.voyage.ms,berthMs:s.berthMs,playtime:cleanPlaytime(w.progress.playtime)};
}
type Timers=ReturnType<typeof timers>;
const savedTimers=new WeakMap<World,Timers>();
function sameBerth(a:Timers,b:Timers){
  return a.id===b.id&&a.seed===b.seed&&a.berth===b.berth&&a.voyageMs===b.voyageMs;
}
function validClock(c:Timers){
  return string(c?.id)&&count(c.seed,0xffffffff)&&string(c.berth)&&finite(c.voyageMs)&&c.voyageMs>=0&&
    finite(c.berthMs)&&c.berthMs>=0&&c.berthMs<=Number.MAX_SAFE_INTEGER;
}
function readClock(raw:string|null):Timers|undefined {
  if(!raw)return;
  try {
    const c=JSON.parse(raw);
    if(validClock(c))return c;
  }catch{/* A damaged clock should not invalidate an otherwise usable save. */}
}
function mergePlaytime(w:World,source:unknown){
  const latest=cleanPlaytime(source),time=cleanPlaytime(w.progress.playtime);
  if(!latest||latest.totalMs<=(time?.totalMs??0))return false;
  // First victory belongs to each snapshot, even when the live ship is at sea.
  if(time?.victoryMs===undefined)delete latest.victoryMs;
  else latest.victoryMs=time.victoryMs;
  w.progress.playtime=latest;
  return true;
}
function mergeTimers(w:World,c:Timers){
  if(w.id!==c.id)return false;
  const changed=mergePlaytime(w,c.playtime);
  if(w.ship.phase==='ashore'&&sameBerth(timers(w),c)&&c.berthMs>w.ship.berthMs){
    w.ship.berthMs=c.berthMs;return true;
  }
  return changed;
}
function mergeSavedTimers(w:World,raw:string|null){
  const prior=savedTimers.get(w),clock=readClock(raw);
  if(prior)mergeTimers(w,prior);
  if(clock&&sameBerth(prior??timers(w),clock))mergeTimers(w,clock);
}
// Call after the snapshot conflict check, inside the same lock as the action.
export function syncSavedClock(store:Storage,point:World,live:World){
  if(recoveries.has(point)||point.id!==live.id)return false;
  mergeSavedTimers(point,read(store,clockKey));
  return mergeTimers(live,timers(point));
}
export function saveClock(store:Storage,w:World) {
  if(recoveries.has(w)||!savePointName(w)||!isCurrentWorld(store,w))return false;
  const base=baselines.get(w);
  if(!base?.auto)return false;
  const latest=read(store,clockKey);
  mergeSavedTimers(w,latest);
  const current=timers(w);
  if(!validClock(current))return false;
  const clock=JSON.stringify(current);
  if(clock!==latest&&!write(store,clockKey,clock))return false;
  savedTimers.set(w,current);
  return true;
}
function encodeWorld(w:World){
  // Check the serialized form before replacing both the primary and its backup.
  try {
    const raw=JSON.stringify(w);
    return parseWorld(raw)?raw:null;
  }catch{return null;}
}
function writeAuto(store:Storage,w:World,raw:string) {
  if(!write(store,autoKey,raw))return false;
  try {store.removeItem(clockKey);}catch{/* Mismatched or older clocks are ignored. */}
  // Remember the active world independently, even if the primary JSON later
  // becomes unreadable. A backup failure must not invalidate a working save.
  const previous=read(store,identityKey);
  write(store,identityKey,w.id);
  if(!write(store,backupKey,raw)&&previous!==w.id){
    try {store.removeItem(backupKey);}catch{/* Recovery checks the world id too. */}
  }
  return true;
}

type Recovery={source?:'backup'|'island';place?:string;candidate?:World};
const recoveries=new WeakMap<World,Recovery>();
export function recoveryInfo(w:World){return recoveries.get(w);}
export function damagedSave(w:World){return recoveries.has(w)?baselines.get(w)?.auto??null:null;}

function findRecovery(store:Storage,base:Baseline):Recovery {
  let id=read(store,identityKey);
  try {
    const header=JSON.parse(base.auto??'null');
    if(string(header?.id)&&header.id)id=header.id;
  }catch{/* Use the independent identity when the JSON cannot be read. */}
  if(!id)return {};
  const backup=parseWorld(read(store,backupKey));
  const validBackup=backup?.id===id&&savePointName(backup);
  const candidate=validBackup?backup:islandSnapshot(base.manual,id);
  if(!candidate)return {};
  mergeSavedTimers(candidate,read(store,clockKey));
  restorePassage(candidate);
  candidate.ship.helm=null;
  return {source:validBackup?'backup':'island',place:savePointName(candidate)!,candidate};
}

// Only an explicit restore or new game can replace an unreadable record.
// Keep the exact original bytes first, even if the chosen replacement fails.
function archiveDamaged(store:Storage,base:Baseline) {
  if(base.auto===null)return true;
  const prefix='fog-harbor-world-damaged/';
  // Repeated attempts after a quota error should not fill storage with copies.
  for(let i=0;i<store.length;i++){
    const key=store.key(i);
    if(key?.startsWith(prefix)&&read(store,key)===base.auto)return true;
  }
  return write(store,prefix+(globalThis.crypto?.randomUUID?.()??Date.now()+'-'+Math.random()),base.auto);
}
export function recoverWorld(store:Storage,current:World):World|null {
  const recovery=recoveries.get(current),base=baselines.get(current);
  if(!recovery?.candidate||!base||!isCurrentWorld(store,current)||!archiveDamaged(store,base))return null;
  const w=recovery.candidate;
  baselines.set(w,base);
  if(!saveWorld(store,w))return null;
  return w;
}
// pagehide cannot await an origin lock. Each closing page leaves its own
// conditional write for the next locked reader/writer, without touching the save.
const handoffPrefix='fog-harbor-world-exit/';
const clockHandoff=handoffPrefix+'clock/';
const recordId=()=>globalThis.crypto?.randomUUID?.()??Date.now()+'-'+Math.random();
const staged=new WeakMap<World,{key:string;raw:string;clock:Timers}>();
export function stageClockOnExit(store:Storage,w:World){
  const base=baselines.get(w),prior=savedTimers.get(w);
  if(!prior||!base?.auto||!savePointName(w)||!matches(base,snapshots(store)))return false;
  const latest=read(store,clockKey);
  mergeSavedTimers(w,latest);
  const current=timers(w);
  if(!sameBerth(prior,current)||!validClock(current))return false;
  if(current.berthMs===prior.berthMs&&current.playtime?.totalMs===prior.playtime?.totalMs)return true;
  const raw=JSON.stringify(current);
  return raw===latest||write(store,clockHandoff+recordId(),raw);
}
export function stageWorldOnExit(store:Storage,w:World) {
  if(recoveries.has(w)||!canStoreWorld(w))return false;
  const base=baselines.get(w);
  if(!base||!base.auto||!matches(base,snapshots(store)))return false;
  mergeSavedTimers(w,read(store,clockKey));
  const raw=encodeWorld(w);
  if(!raw)return false;
  if(base.auto===raw)return true;
  const key=staged.get(w)?.key??handoffPrefix+recordId();
  if(!write(store,key,JSON.stringify({base,raw})))return false;
  staged.set(w,{key,raw,clock:timers(w)});return true;
}
function settleHandoffs(store:Storage) {
  // Collect keys first: removing one changes the storage indices.
  const clocks:string[]=[],keys:string[]=[];
  try {
    for(let i=0;i<store.length;i++){
      const key=store.key(i);
      if(key?.startsWith(clockHandoff))clocks.push(key);
      else if(key?.startsWith(handoffPrefix))keys.push(key);
    }
  }catch{return;}
  // Fold time in before settling a full handoff, whichever page exited first.
  for(const key of clocks){
    const clock=readClock(read(store,key));
    if(clock){
      const point=savedPoint(store,snapshots(store));
      if(point&&sameBerth(timers(point),clock)&&mergeTimers(point,clock)&&
        !write(store,clockKey,JSON.stringify(timers(point))))continue;
    }
    try {store.removeItem(key);}catch{/* An older timer cannot decrease the total. */}
  }
  for(const key of keys){
    try {
      const entry=JSON.parse(read(store,key)??'null');
      if(entry?.base?.auto&&matches(entry.base,snapshots(store))){
        const ship=parseWorld(entry.raw),previous=savedPoint(store,entry.base);
        if(ship&&canStoreWorld(ship)&&previous&&ship.id===previous.id){
          // A handoff can predate another tab's final clock write.
          const raw=mergeTimers(ship,timers(previous))?encodeWorld(ship):entry.raw;
          if(raw&&!writeAuto(store,ship,raw))continue;
        }
      }
    }catch{/* Discard an incomplete record. */}
    try {store.removeItem(key);}catch{/* A committed snapshot no longer matches its own baseline. */}
  }
}
export function isCurrentWorld(store:Storage,w:World) {
  settleHandoffs(store);
  const latest=snapshots(store),base=baselines.get(w)??{auto:null,manual:null};
  const exit=staged.get(w);
  if(exit&&exit.raw===latest.auto&&base.manual===latest.manual){
    savedTimers.set(w,exit.clock);
    baselines.set(w,latest);staged.delete(w);return true;
  }
  return matches(base,latest);
}
function savedPoint(store:Storage,base:Baseline){
  const automatic=parseWorld(base.auto);
  if(automatic){
    let saved=automatic;
    const clock=read(store,clockKey);
    const island=islandSnapshot(base.manual,automatic.id);
    if(!canStoreWorld(saved)){
      // Matching seeds identify the same voyage in legacy offshore snapshots.
      if(island&&island.ship.lastPort===automatic.ship.lastPort&&island.ship.seed===automatic.ship.seed){
        saved=island;
        if(automatic.ship.voyage.ms>=island.ship.voyage.ms)restoreIslandProgress(saved,automatic);
        else{
          saved.ship.difficulty=automatic.ship.difficulty;
          mergePlaytime(saved,automatic.progress.playtime);
        }
      }else{
        // A legacy offshore save is migrated on every read until a full save.
        // Reuse its forecast so timer-only writes still identify the same berth.
        const seed=saved.ship.seed,legacy=readClock(clock);
        returnToLastPort(saved);
        // Earlier migrations drew a fresh seed when returning to this port.
        saved.ship.seed=legacy?.id===saved.id&&legacy.berth===saved.ship.berth&&legacy.voyageMs===0?legacy.seed:seed;
      }
      saved.ship.message='旧版海上航程已迁至存档点「'+savePointName(saved)+'」。';
    }
    if(island&&saved!==island)saved.progress.rescued=mergeRescues(saved.progress.rescued,island.progress.rescued);
    restorePassage(saved);
    if(!automatic.progress.playtime&&savePointName(saved)){
      // An old primary may lack the clock already kept by a same-game copy.
      // This must never copy the old berth's weather, inventory or first victory.
      const backup=parseWorld(read(store,backupKey));
      if(backup?.id===saved.id)mergePlaytime(saved,backup.progress.playtime);
      if(island)mergePlaytime(saved,island.progress.playtime);
    }
    mergeSavedTimers(saved,clock);
    saved.ship.helm=null;
    return saved;
  }
  return null;
}
export function loadWorld(store:Storage,onUnsaved?:()=>void):World {
  let base:Baseline;
  try {settleHandoffs(store);base=snapshots(store);}catch{onUnsaved?.();return newWorld();}
  const saved=savedPoint(store,base);
  if(saved){
    savedTimers.set(saved,timers(saved));
    baselines.set(saved,base);
    return saved;
  }
  const w=newWorld();baselines.set(w,base);
  if(base.auto!==null||read(store,backupKey)!==null||base.manual!==null){
    recoveries.set(w,findRecovery(store,base));
    return w;
  }
  if(!read(store,migratedKey)) migrate(store,w);
  if(saveWorld(store,w))write(store,migratedKey,'1');
  else onUnsaved?.();
  return w;
}
function commit(store:Storage,w:World,slot:'auto'|'manual') {
  if(recoveries.has(w)||!isCurrentWorld(store,w))return false;
  const base=baselines.get(w)??{auto:null,manual:null};
  const clock=read(store,clockKey);
  mergeSavedTimers(w,clock);
  const raw=encodeWorld(w);
  if(!raw)return false;
  if(slot==='auto'){
    if((raw!==base.auto||clock)&&!writeAuto(store,w,raw))return false;
    baselines.set(w,{...base,auto:raw});
    savedTimers.set(w,timers(w));
  }else {
    if(raw!==base.manual&&!write(store,islandKey,raw))return false;
    baselines.set(w,{...base,manual:raw});
  }
  return true;
}
export function saveWorld(store:Storage,w:World){return canStoreWorld(w)&&commit(store,w,'auto');}
export function saveCheckpoint(store:Storage,w:World) {
  return w.ship.phase==='ashore'&&commit(store,w,'manual');
}
function checkpoint(store:Storage,current:World) {
  if(!savePointName(current)||!isCurrentWorld(store,current))return null;
  return islandSnapshot(read(store,islandKey),current.id);
}
export function hasCheckpoint(store:Storage,current:World){return !!checkpoint(store,current);}
export function loadCheckpoint(store:Storage,current:World,live?:World):World|null {
  const w=checkpoint(store,current);
  if(!w)return null;
  mergeSavedTimers(current,read(store,clockKey));
  restoreIslandProgress(w,current);
  // The live clock can be ahead of the last autosave. Keep the island's own berth timer.
  if(live?.id===w.id)mergePlaytime(w,live.progress.playtime);
  // Resolve older encounters against the merged port calls, claims and completed plans.
  restorePassage(w);
  baselines.set(w,snapshots(store));
  savedTimers.set(w,timers(w));
  return w;
}
// Transfer only the active save point. Device preferences and legacy slots stay local.
export function exportWorld(point:World){
  return savePointName(point)?encodeWorld(point):null;
}
// Check even unknown fields before migrating a file. Saves are cloned and merged
// during play, so avoid deep object graphs and keys that shadow built-in methods.
function safeFileData(value:unknown,depth=0):boolean {
  if(depth>32)return false;
  if(typeof value==='number')return Math.abs(value)<=Number.MAX_SAFE_INTEGER;
  if(!value||typeof value!=='object')return true;
  if(Array.isArray(value))return value.every(item=>safeFileData(item,depth+1));
  return Object.entries(value).every(([key,item])=>
    key!=='prototype'&&!Object.hasOwn(Object.prototype,key)&&safeFileData(item,depth+1));
}
export function previewWorld(raw:string):World|null {
  const w=parseWorld(raw,true);
  if(!w||!savePointName(w)||!pointInRegion(w.ship.point,regions[w.ship.region]))return null;
  restorePassage(w);
  w.ship.helm=null;
  return w;
}
export function importWorld(store:Storage,current:World,raw:string):World|null {
  const w=previewWorld(raw);
  if(!w)return null;
  // Even a file from this device must not inherit the old clock or island snapshot.
  w.id=recordId();
  return replaceWorld(store,current,w);
}
function replaceWorld(store:Storage,current:World|undefined,w:World):World|null {
  if(current&&!isCurrentWorld(store,current))return null;
  const base=snapshots(store);
  if(current&&recoveries.has(current)&&!archiveDamaged(store,base))return null;
  if(!current&&base.auto!==null&&!parseWorld(base.auto))return null;
  baselines.set(w,base);
  if(!saveWorld(store,w))return null;
  write(store,migratedKey,'1');
  try {store.removeItem(islandKey);}catch{/* A checkpoint from another world is ignored. */}
  baselines.set(w,snapshots(store));
  return w;
}
export function resetWorld(store:Storage):World;
export function resetWorld(store:Storage,current:World,difficulty?:Difficulty):World|null;
export function resetWorld(store:Storage,current?:World,difficulty?:Difficulty):World|null {
  const w=newWorld(difficulty);
  return replaceWorld(store,current,w)??(current?null:w);
}

// The comparison and both localStorage writes must run inside one origin-wide
// lock. IndexedDB read/write transactions provide the same exclusion on HTTP
// origins where the Web Locks API is unavailable.
let lockDatabase:Promise<IDBDatabase>|undefined;
function database() {
  return lockDatabase??=new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('fog-harbor-save-lock',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('writes');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}
export async function withSaveLock<T>(action:()=>T):Promise<T> {
  if(navigator.locks)return navigator.locks.request('fog-harbor-world-save',action);
  const db=await database();
  return new Promise((resolve,reject)=>{
    const transaction=db.transaction('writes','readwrite');
    let result:T;
    transaction.objectStore('writes').get(0).onsuccess=()=>{
      try {result=action();}catch(error){transaction.abort();reject(error);}
    };
    transaction.oncomplete=()=>resolve(result);
    transaction.onabort=()=>reject(transaction.error);
  });
}

import { aids, emptyInventory, isAid, isConsumable, worldItems, type Gear, type Skill, type WorldItem } from '../game/campaign.ts';
import { isDifficulty, type Difficulty } from '../game/game.ts';
import { mailReward, resalePrice } from '../game/islands.ts';
import { distance, harborReef, portLocation, regions, startPort, westBayLamp } from './atlas.ts';
import { recordIslandQuest } from './island-quests.ts';
import { deliverWaves, resetWaveTrial } from './wave-trial.ts';
import { completeInlet } from './inlet-rescue.ts';
import { completeVoyageLog, startVoyageLog } from './logbook.ts';
import { collectFirstLetter } from './post.ts';
import { collectDispatch } from './outer-chapters.ts';
import { harborReefOpen } from './passage-gear.ts';
import { mailDeliveryBonus } from './passage-events.ts';
import { forgetSpentSlot, rememberSpentSlot, slotCapacity, slotQuantity } from './resupply.ts';
import { gearPrices, stockAtBerth } from './shop-stock.ts';
import { blueprints, creditQuestPages, fastSail, shipLimit, shipSlots, supplyOffer, syncFittings, upgradeTracks, type ShipSlot } from './ship-upgrades.ts';
import { observe } from './survey.ts';
import { clearPassengers, ferryOffer, passengerPayment } from './sea-passengers.ts';
import { dockRequest } from './sea-requests.ts';
import type { Place, Settlement, Ship, Voyage, World } from './types.ts';

const pointsPerPassenger=300,coinsPerPassenger=1;
export function passengerCount(s:Ship) {
  return s.aboard+Number(!!s.voyage.towedSurvivor);
}
export function deliveryRewardText(passengers:number,w?:World,destination?:string) {
  const {paid,bonus}=w?passengerPayment(w,passengers,destination):{paid:passengers,bonus:0};
  return paid*pointsPerPassenger+' 分、'+paid*coinsPerPassenger+' 金币'+(bonus?'，另获酬谢 '+bonus+' 金币':'');
}
function voyage():Voyage {
  return {ms:0,score:0,delivered:0,lights:0,groundings:0,doubleDelivery:false,paidRepair:false,
    approached:[],crossedLit:[],deliveredAt:[],cleared:[],struck:null,islandWork:{},
    enemies:{},escaped:false,evadedShell:false};
}
function newSeed() {return Math.floor(Math.random()*0x100000000);}
function transient() {
  return {heading:0,yaw:0,speed:0,helm:null,berthMs:0,
    fog:null,contact:null,pirates:[],enemyId:null,shots:[],net:null,
    readyAt:{},boostUntil:0,anchorUntil:0,bearingUntil:0,bearingId:null,bearingReading:null,
    shield:false,escort:false,charge:false,cruise:null};
}
export function newWorld(difficulty?:Difficulty):World {
  const {region,place}=portLocation(startPort);
  const world:World={version:1,id:globalThis.crypto?.randomUUID?.()??Date.now()+'-'+newSeed(),
    progress:{tutorial:false,visited:[region],ports:[startPort],crossings:[],rescued:[],sightings:[],lights:{},won:false,
      charts:{},markers:[],destination:null,seals:{},best:{},quests:{},blueprints:[],shop:{chartBought:0,chartSpent:0,pages:[]},
      aids:['cruise'],practice:{calm:0,swift:0}},
    ship:{...transient(),region,point:[...place.point],phase:'setup',resume:'sailing',lastPort:startPort,
      berth:startPort,latch:null,hp:upgradeTracks.hull.limits[0],tier:0,supplies:upgradeTracks.supplies.limits[0],
      used:0,coins:0,aboard:0,inventory:{...emptyInventory(),waterBag:0},fragments:{},
      loadout:[null,null],slotReserves:[0,0],rounds:[0,0],credited:[],voyage:voyage(),difficulty:'normal',seed:newSeed(),
      settlement:null,message:'已在西湾邮埠备齐补给。'}};
  issueStarterGear(world);
  observe(world.progress,region,place.point);
  if(difficulty)startGame(world,difficulty);
  return world;
}
export function startGame(w:World,difficulty:unknown) {
  if(w.ship.phase!=='setup'||!isDifficulty(difficulty))return false;
  w.ship.difficulty=difficulty;
  w.progress.playtime={totalMs:0,chapters:[]};
  w.ship.phase='port';
  w.progress.pilotIntroPending=true;
  w.progress.pilotLessons={};
  w.progress.firstSailLesson='helm';
  return true;
}
export function savePointName(w:World):string|null {
  const {phase,region,berth}=w.ship;
  if(phase!=='port'&&phase!=='ashore')return null;
  const kind=phase==='port'?'port':'island';
  return regions[region].places.find(p=>p.id===berth&&p.kind===kind)?.name??null;
}
function resetTransient(s:Ship) {
  for(const [slot,remaining] of s.rounds.entries())if(remaining>0)finishSlotItem(s,slot);
  s.rounds.fill(0);
  Object.assign(s,transient());
}

export function stockFastSails(s:Ship) {
  s.inventory.sailfish=Math.max(fastSail.portStock,s.inventory.sailfish);
}

function needsFirstPassageGear(w:World) {
  return w.ship.lastPort===startPort&&!w.progress.tutorial&&!w.progress.lights[westBayLamp.id];
}

// Keep the receipts with the ship so reloading does not replace items the player used or discarded.
export function issueStarterGear(w:World) {
  const s=w.ship,sails='outfit/starter-sails',shield='outfit/starter-shield';
  if(!s.credited.includes(sails)){
    stockFastSails(s);
    s.credited.push(sails);
  }
  if(needsFirstPassageGear(w)&&!s.credited.includes(shield)){
    s.inventory.turtle=Math.max(1,s.inventory.turtle);
    s.credited.push(shield);
  }
}
export function depart(w:World) {
  const s=w.ship;
  if(s.phase!=='port')return false;
  const ferry=s.voyage.requests?.ferry&&ferryOffer(w)?.seats;
  resetTransient(s);
  Object.assign(s,{voyage:voyage(),phase:'sailing',resume:'sailing',berth:null,latch:s.lastPort,
    settlement:null,message:'已从'+s.lastPort+'解缆。'});
  startVoyageLog(w);
  if(ferry){
    s.voyage.requests={ferry};
    s.aboard=ferry;
    s.message+=' 已接上 '+ferry+' 名渡客。';
  }
  return true;
}

function tieUp(w:World,id:string) {
  const s=w.ship,{region,place}=portLocation(id);
  resetTransient(s);
  delete s.voyage.velocity;
  delete s.voyage.trim;
  delete s.voyage.seaBrakeUntil;
  delete s.voyage.resupplySlots;
  delete s.voyage.seaMonster;
  delete s.voyage.turnabout;
  delete s.voyage.returnTurn;
  delete s.voyage.ballastGuard;
  delete s.voyage.headSea;
  delete s.voyage.pendingMouth;
  delete s.voyage.calmUntil;
  delete s.voyage.patchedHull;
  delete s.voyage.grappleMarker;
  delete s.voyage.sounding;
  delete s.voyage.requests;
  delete s.voyage.detour;
  // Draw once at check-in. The port snapshot and its next departure share the forecast.
  Object.assign(s,{region,point:[...place.point],phase:'port',resume:'sailing',berth:id,lastPort:id,seed:newSeed(),
    latch:null,hp:shipLimit(w,'hull'),supplies:shipLimit(w,'supplies'),used:0});
  stockFastSails(s);
  observe(w.progress,region,place.point);
}
export function lose(w:World,reason:string) {
  delete w.progress.firstSailLesson;
  delete w.ship.voyage.seaBrakeUntil;
  delete w.ship.voyage.returnTurn;
  delete w.ship.voyage.mailPort;
  delete w.ship.voyage.resupplySlots;
  Object.assign(w.ship,{phase:'lost',hp:0,helm:null,speed:0,yaw:0,cruise:null,message:reason});
}
export function returnToLastPort(w:World) {
  const s=w.ship;
  if(s.inlet)s.inlet={id:s.inlet.id};
  resetWaveTrial(w);
  tieUp(w,s.lastPort);
  Object.assign(s,{settlement:null,aboard:0,voyage:voyage()});
}
export function recover(w:World) {
  if(w.ship.phase!=='lost') return false;
  returnToLastPort(w);
  const s=w.ship;
  s.message='救援船已送你返回'+s.lastPort+'，船体和补给已补满。';
  if(needsFirstPassageGear(w)&&!s.inventory.turtle){
    s.inventory.turtle=1;
    s.message+='已补发龟甲护板 ×1，按 B 装配。';
  }
  return true;
}
function earned(v:Voyage):Skill[] {
  const conditions:Record<Skill,boolean>={breaker:v.doubleDelivery,sailfish:new Set(v.approached).size>=5,
    turtle:v.paidRepair&&v.groundings>0,dolphin:v.delivered>=2&&v.groundings===0,
    windlass:new Set(v.crossedLit).size>=2&&v.groundings===0,ray:new Set(v.deliveredAt).size>=2,
    flyingfish:v.escaped,net:v.evadedShell};
  return (Object.keys(conditions) as Skill[]).filter(id=>conditions[id]);
}
// Crediting the item and recording its source together allows older ship snapshots to catch up once.
export function creditAwards(w:World) {
  for(const [port,seals] of Object.entries(w.progress.seals)) for(const id of seals) {
    const source=port+'/'+id;
    if(!w.ship.credited.includes(source)) {
      w.ship.inventory[id]++;w.ship.credited.push(source);
    }
  }
}
export function settlePortVoyage(w:World,id:string,previous:Settlement|null=null) {
  const {ship:s,progress:p}=w;
  const keeper=s.voyage.keeper?.stage==='aboard';
  const payment=deliveryRewardText(passengerCount(s),w,id);
  const passengers=handover(w,undefined,id);
  const v=s.voyage,seals=p.seals[id]??=[],fresh=earned(v).filter(seal=>!seals.includes(seal));
  seals.push(...fresh);creditAwards(w);
  const freshAids=(Object.keys(aids) as (keyof typeof aids)[]).filter(aid=>{
    const seal=aids[aid].seal;return seal!==null&&fresh.includes(seal)&&!p.aids.includes(aid);
  });
  p.aids.push(...freshAids);
  const arrival=previous??{port:id,health:s.hp,hullLimit:shipLimit(w,'hull'),supplies:s.supplies};
  s.settlement={...arrival,score:v.score,delivered:v.delivered,lights:v.lights,
    fresh:[...(previous?.fresh??[]),...fresh],freshAids:[...(previous?.freshAids??[]),...freshAids]};
  if(previous?.pendingItems)s.settlement.pendingItems=[...previous.pendingItems,...fresh];
  p.best[id]=Math.max(p.best[id]??0,v.score);
  if(!passengers)return '';
  return '已交接 '+passengers+' 人，获得 '+payment+'。'+(keeper?'守灯人踏上码头，回身向你挥手。':'');
}
export function mailReceipt(a:Settlement|null){
  if(!a?.mailPort)return '';
  return a.port===a.mailPort?'漂流邮袋已签收，另得 '+mailDeliveryBonus.coins+' 金币和 '+mailDeliveryBonus.score+' 分。':
    '漂流邮袋由本港免费转送至'+a.mailPort+'，保留打捞得分。';
}
export function arrive(w:World,id:string) {
  const {ship:s,progress:p}=w;
  if(s.phase!=='sailing')return false;
  if(s.supplies<=0||s.hp<=0){lose(w,s.supplies<=0?'补给耗尽，船只迷航。':'船体受损，船只迷航。');return false;}
  const port=regions[s.region].places.find(place=>place.kind==='port'&&place.id===id);
  if(!port||s.latch===id||distance(s.point,port.point)>32)return false;
  if(id===harborReef.port&&!harborReefOpen(p)){
    s.message='浪齿埠尚未开放。驶回封港礁前，用锤鲨破礁锤清出进港水道。';
    return false;
  }
  // A legacy save can replay passenger settlement. Only a new port entry delivers mail.
  const mailPort=s.voyage.mailPort;
  delete s.voyage.mailPort;
  if(mailPort===id){
    s.coins+=mailDeliveryBonus.coins;
    s.voyage.score+=mailDeliveryBonus.score;
  }
  const delivery=settlePortVoyage(w,id)+dockRequest(w)+deliverWaves(w,id);
  if(mailPort&&s.settlement)s.settlement.mailPort=mailPort;
  delete p.firstSailLesson;
  if(!p.ports.includes(id))p.ports.push(id);
  if(id==='引航港')p.tutorial=true;
  tieUp(w,id);recordIslandQuest(w,'arrive',id);
  const trials=completeVoyageLog(w);
  const pages=creditQuestPages(w);
  s.message='抵达'+id+'，船体已修复，补给已装满。'+trials+mailReceipt(s.settlement)+delivery+collectFirstLetter(w)+collectDispatch(w)+pages.join('');return true;
}

function island(w:World):Place|undefined {
  return w.ship.phase==='ashore'?regions[w.ship.region].places.find(p=>p.kind==='island'&&p.id===w.ship.berth):undefined;
}
export function goAshore(w:World) {
  const s=w.ship;
  if(s.phase!=='moored'||!regions[s.region].places.some(p=>p.kind==='island'&&p.id===s.berth))return false;
  s.phase='ashore';s.message='已登上'+s.berth+'。';return true;
}
export function board(w:World) {
  if(w.ship.phase!=='ashore')return false;
  w.ship.phase='moored';w.ship.message='已回到船上休息。';return true;
}
export function castOff(w:World) {
  if(w.ship.phase!=='moored')return false;
  w.ship.phase='sailing';w.ship.berth=null;w.ship.message='已离岸，可以继续掌舵。';return true;
}
export function handover(w:World,alreadyLitBeacon?:string,destination=alreadyLitBeacon) {
  const {ship:s}=w, passengers=passengerCount(s);
  if(!passengers)return 0;
  delete s.voyage.towedSurvivor;
  if(s.voyage.keeper?.stage==='aboard')delete s.voyage.keeper;
  const {paid,bonus}=passengerPayment(w,passengers,destination);
  s.voyage.score+=paid*pointsPerPassenger;
  s.coins+=paid*coinsPerPassenger+bonus;
  completeInlet(w);
  clearPassengers(s);
  s.voyage.delivered+=passengers;s.aboard=0;
  if(passengers>=2)s.voyage.doubleDelivery=true;
  if(alreadyLitBeacon&&!s.voyage.deliveredAt.includes(alreadyLitBeacon))s.voyage.deliveredAt.push(alreadyLitBeacon);
  return passengers;
}
export function handoverAtIsland(w:World) {
  const port=island(w);if(!port)return false;
  const payment=deliveryRewardText(passengerCount(w.ship),w);
  const count=handover(w);
  if(!count)return false;
  recordIslandQuest(w,'handover',port.id,count);
  w.ship.message='已在友岛交接 '+count+' 人，获得 '+payment+'。';return true;
}
export function buySupplies(w:World) {
  const s=w.ship,added=Math.min(6,shipLimit(w,'supplies')-s.supplies);
  if(!island(w)||s.coins<1||added<=0)return false;
  s.coins--;s.supplies+=added;s.message='已装入 '+added+' 点补给。';return true;
}
export function repair(w:World) {
  const s=w.ship,limit=shipLimit(w,'hull');
  if(!island(w)?.services?.includes('repair')||s.hp>=limit||s.coins<1)return false;
  s.coins--;s.hp=Math.min(limit,s.hp+2);if(s.voyage.groundings>0)s.voyage.paidRepair=true;
  s.message='修船完成，当前船体 '+s.hp+'/'+limit+'。';return true;
}
export function upgrade(w:World) {
  const s=w.ship,offer=supplyOffer(w);
  if(s.phase!=='port'||!offer||offer.missingSeas.length||s.coins<offer.price)return false;
  s.coins-=offer.price;s.tier=offer.tier;
  syncFittings(w);
  s.supplies=shipLimit(w,'supplies');s.used=0;
  s.message='已加装'+blueprints[offer.id].name+'，补给已装满 '+s.supplies+' 点。';return true;
}
export function mail(w:World,to:string) {
  const s=w.ship,port=island(w);if(!port)return false;
  const work=s.voyage.islandWork[port.id]??={mail:false,signals:0};
  if(work.mail)return false;
  if(to!==port.address){s.message='收件人对不上，请再读一遍信笺。';return false;}
  work.mail=true;s.coins+=mailReward;recordIslandQuest(w,'mail',port.id);
  s.message='邮件签收，获得 '+mailReward+' 金币。';return true;
}
export { slotCapacity, slotQuantity };
export function finishSlotItem(s:Ship,slot:number) {
  rememberSpentSlot(s,slot);
  if(s.slotReserves[slot]>0)s.slotReserves[slot]--;
  else s.loadout[slot]=null;
}
function reservedCopies(s:Ship,id:Gear,except?:ShipSlot){
  let total=0;
  for(const [slot,item] of s.loadout.entries()){
    if(slot===except||item!==id)continue;
    // An open flying-fish pod has already been deducted from inventory.
    total+=slotQuantity(s,slot)-(s.rounds[slot]>0?1:0);
  }
  return total;
}
export function spareItemCount(w:World,item:WorldItem){
  return Math.max(0,w.ship.inventory[item]-reservedCopies(w.ship,item));
}
export function discardItem(w:World,id:string,quantity:number){
  if(!isConsumable(id)||!Number.isSafeInteger(quantity)||quantity<1||
      w.ship.phase==='setup'||quantity>spareItemCount(w,id))return false;
  const s=w.ship,settlement=s.phase==='port'?s.settlement:null;
  const pending=settlement?.pendingItems??settlement?.fresh;
  if(settlement&&pending?.some(item=>item===id))settlement.pendingItems=pending.filter(item=>item!==id);
  s.inventory[id]-=quantity;
  s.message='已抛弃'+worldItems[id].name+' ×'+quantity+'。';
  return true;
}
export function trade(w:World,item:WorldItem,side:'buy'|'sell') {
  const stock=stockAtBerth(w);
  if(!stock?.goods.includes(item))return false;
  const s=w.ship;
  if(side==='buy') {
    const price=gearPrices[item];
    if(s.coins<price||s.inventory[item]>=Number.MAX_SAFE_INTEGER)return false;
    s.coins-=price;s.inventory[item]++;
    s.message='购入'+worldItems[item].name+' ×1，支付 '+price+' 金币。';
  } else {
    if(!stock.buysGear||!spareItemCount(w,item)||s.coins>Number.MAX_SAFE_INTEGER-resalePrice)return false;
    s.coins+=resalePrice;s.inventory[item]--;
    s.message='售出'+worldItems[item].name+' ×1，获得 '+resalePrice+' 金币。';
  }
  return true;
}
export function signal(w:World,pulse:'短'|'长',exitId:string) {
  const s=w.ship,port=island(w),exit=regions[s.region].exits.find(e=>e.id===exitId);
  if(!port?.services?.includes('signal')||!port.signal||!exit||
    !w.progress.charts[s.region]?.places.includes('航口/'+exitId))return false;
  const work=s.voyage.islandWork[port.id]??={mail:false,signals:0};
  if(work.signals>=port.signal.length)return false;
  work.signals=pulse===port.signal[work.signals]?work.signals+1:0;
  if(work.signals===port.signal.length){
    recordIslandQuest(w,'signal',port.id);
    observe(w.progress,s.region,exit.point);s.message='已测绘'+exitId+'航口附近水面。';
  } else s.message=work.signals?'第 '+work.signals+' 拍已发出。':'请从第一拍重新发送。';
  return true;
}
export function atShipyard(w:World){
  return w.ship.phase==='setup'||w.ship.phase==='port'||!!island(w)?.services?.includes('outfit');
}
export function maxFitQuantity(w:World,slot:ShipSlot,id:Gear) {
  const stock=isAid(id)?Number(w.progress.aids.includes(id)):w.ship.inventory[id];
  return Math.max(0,Math.min(slotCapacity,stock-reservedCopies(w.ship,id,slot)));
}
export function canFit(w:World,slot:ShipSlot,id:Gear|null,quantity=id===null?0:1) {
  const s=w.ship;
  if(!Object.hasOwn(s.loadout,slot)||s.rounds[slot]>0||!atShipyard(w))return false;
  if(s.loadout[slot]==='rescueBoat'&&s.voyage.towedSurvivor)return false;
  if(id===null)return quantity===0;
  return Number.isInteger(quantity)&&quantity>=1&&quantity<=maxFitQuantity(w,slot,id);
}
export function fit(w:World,slot:ShipSlot,id:Gear|null,quantity=id===null?0:1){
  if(!canFit(w,slot,id,quantity))return false;
  forgetSpentSlot(w.ship,slot);
  w.ship.loadout[slot]=id;
  w.ship.slotReserves[slot]=Math.max(0,quantity-1);
  return true;
}
export function fitEmptySlot(w:World,id:Gear){
  if(w.ship.loadout.includes(id))return false;
  const slot=shipSlots.find(slot=>!w.ship.loadout[slot]&&canFit(w,slot,id));
  return slot!==undefined&&fit(w,slot,id,maxFitQuantity(w,slot,id));
}

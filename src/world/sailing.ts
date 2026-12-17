import { crossWaveTrial, measureWaves, missionFor, wavePlan } from './wave-trial.ts';
import { entryInset, headSea, headSeaCost, headSeaDepth, unitsPerSupply } from './head-seas.ts';
import { entryBudget } from './wave-budget.ts';
import { damageHull } from './hull-damage.ts';
import { canRecalibrate, recordTrial, supplyRate } from './logbook.ts';
export { supplyRate } from './logbook.ts';
import { aids, gear, isAid, surveyRadius, worldGearTuning, type Gear } from '../game/campaign.ts';
import { difficulties } from '../game/game.ts';
import { turnHull, wrapBearing } from '../game/helm.ts';
import { actionRadius, bearing, coastDistance, distance, dockRadius, fogAt, harborReef, isShipwright, landAt, nearbyCoastDistance, reefAt, regions, routeRadius, sight, village, westBayLamp, westBayLookout } from './atlas.ts';
import { chartShowsPlace, courseStatus, destinationRoute, followNearbyRoute, hasChartedWorld, isRescuedRaft, knownRoute, nextKnownExit, observe, observeAtSea, waypointRadius } from './survey.ts';
import { advanceSun, canSeeAtSea, daylight } from './daylight.ts';
import { advanceInlet, inletReady, inletSignal, rescueInlet } from './inlet-rescue.ts';
import { arrive, deliveryRewardText, finishSlotItem, handover, lose, passengerCount } from './harbor.ts';
import { cruisingSpeed, fastSail, holdShortfall, shipLimit, slotNames, towingSpeed, type ShipSlot } from './ship-upgrades.ts';
import { combat, quietWestBayLookout } from './encounters.ts';
import { hostileShore, outpostsClearedBy } from './pirates.ts';
import { advancePassage, trappedNet, useGrapple } from './passage-events.ts';
import { chargedBeacon, reefBeacon, harborReefOpen, sightedHarborReef } from './passage-gear.ts';
import { activeSounding, advanceSounding, soundReefs } from './sounding.ts';
import { resupplySlot } from './resupply.ts';
import { returnWindow, rewardPickup } from './turnabout.ts';
import { advanceSeaMonster, leaveMonsterWaters } from './sea-monster.ts';
import { apprenticeBonus, boardSpecialist } from './sea-passengers.ts';
import { advanceRequests, crossRequest } from './sea-requests.ts';
import { shippingNews } from './shipping.ts';
import { braceForPassage, passageBraced, stormPassageRisk, stormWaveDamage } from './storm-passage.ts';
import { hazardousEntryDamage, hazardousSeas } from './hazardous-seas.ts';
import { breakerCourse, dangerousSeaClearance } from './outer-chapters.ts';
import { answeringLights, gateTide, lampHints, litTideGate, offRoute, observeLampWaters, recordTideGate, starWaterOffer, takeStarWater } from './lighthouse.ts';
import { recordIslandQuest } from './island-quests.ts';
import { missingChartQuest } from './quests.ts';
import { bearingDegrees, compassName, sailingTime } from './labels.ts';
import { advanceMotion, advanceTack, cruiseHeading, openWaterMotion, recordCoastalMotion, resetTack, seaBrakeActive, windAt, windFor, windMotion } from './wind.ts';
export { offRoute } from './lighthouse.ts';
export { seaBrakeActive, windFor } from './wind.ts';
import type { Exit, Place, Point, Region, Ship, TideGate, World } from './types.ts';

const westBayRafts=regions[village].places.filter(place=>place.kind==='raft');
const unique=(ids:string[],id:string)=>{if(!ids.includes(id)) ids.push(id);};
const regionOf=(w:World)=>regions[w.ship.region];
const along=(p:Point,origin:Point,normal:Point)=>(p[0]-origin[0])*normal[0]+(p[1]-origin[1])*normal[1];
const direction=(angle:number):Point=>[Math.cos(angle),Math.sin(angle)];
const isShore=(p:Place)=>['port','pirate','fort','shore','island'].includes(p.kind);

function nearest(world:World,eligible:(p:Place)=>boolean,max=Infinity) {
  const s=world.ship;
  let best:Place|undefined, gap=max;
  for(const place of regionOf(world).places) {
    if (!eligible(place) || isRescuedRaft(world.progress,place)) continue;
    const d=distance(s.point,place.point);
    if (d<=gap) {gap=d;best=place;}
  }
  return best;
}
export const nearbyBeacon=(w:World)=>nearest(w,p=>p.kind==='beacon',actionRadius);
export function visibleRaft(w:World){
  const sky=daylight(w);
  return nearest(w,p=>p.kind==='raft'&&canSeeAtSea(w,p.point,sky),sight);
}
export function nearbyRaft(w:World) {
  const s=w.ship;
  if(s.phase!=='sailing')return;
  return s.escort?visibleRaft(w):nearest(w,p=>p.kind==='raft',actionRadius);
}
export const shipwrightRepair=(w:World)=>Math.max(0,Math.min(2,shipLimit(w,'hull')-w.ship.hp));
export function keeperRaft(w:World) {
  if(w.ship.phase!=='sailing'||w.ship.region!==village||
    westBayRafts.some(raft=>w.progress.rescued.includes(raft.id)))return;
  return visibleRaft(w);
}
function pickUpSurvivor(w:World,tow:boolean) {
  const s=w.ship;
  if(s.phase!=='sailing')return false;
  const seats=shipLimit(w,'berths');
  if(tow){
    if(s.voyage.towedSurvivor){s.message='拖艇已载 1 人，交接后可再次放艇。';return false;}
    if(s.aboard<seats){s.message='救援舱还有空位，按 E 接人。满舱后可放艇。';return false;}
  }
  const raft=tow?nearest(w,p=>p.kind==='raft',actionRadius):nearbyRaft(w);
  if(!raft){
    const signal=inletSignal(w);
    if(signal?.kind!=='survivor')s.message='驶近橙色救生圈后可以救人。';
    else if(s.aboard>=seats)s.message='救援舱已满，先交接乘客。岛后搜救要留一个空舱。';
    else s.message='看见'+signal.label+'了，靠近到 '+actionRadius+' 单位内再按 E 接人。';
    return false;
  }
  if(!tow&&s.aboard>=seats){s.message='救援舱已满，交接乘客后可回来接人。';return false;}
  const keeper=raft===keeperRaft(w);
  w.progress.rescued.push(raft.id);
  if(s.voyage.log)s.voyage.log.rescued++;
  if(tow){
    s.voyage.towedSurvivor=raft.id;
    s.speed=Math.min(s.speed,windFor(w).fullDrive);
  }else{
    s.aboard++;
    s.escort=false;
  }
  const cabin='救援舱 '+s.aboard+'/'+seats+'。';
  if(keeper){
    s.voyage.keeper={stage:'aboard',since:s.voyage.ms};
    s.message=(tow?'拖艇接起了湾口灯的守灯人。':'提灯的人攀上甲板，是湾口灯的守灯人。')+cabin;
  }else if(tow){
    s.message='小艇接起 1 人。拖带时推进上限降低 '+worldGearTuning.towPenalty+'%，下次交接时一起上岸。';
  }else s.message='已接起 1 人，'+cabin+'可在灯塔发信、到友岛上岸交接，或驶入正式港自动交接。';
  if(isShipwright(raft)){
    const repaired=shipwrightRepair(w);
    s.hp+=repaired;
    s.message=(tow?'拖艇接起船匠，':'船匠上船，')+(repaired?'帮忙修复了 '+repaired+' 点船体。':'船体完好，无需修补。')+
      (tow?'拖带时推进上限降低 '+worldGearTuning.towPenalty+'%。':cabin);
  }
  s.message+=boardSpecialist(w,raft);
  rewardPickup(s);
  return true;
}
export function rescue(w:World) {
  return inletReady(w)?rescueInlet(w):pickUpSurvivor(w,false);
}
export function nearbyShore(w:World):Place|undefined {
  const quay=nearest(w,p=>isShore(p) && p.id!==westBayLookout && p.id!==w.ship.latch && (p.kind!=='port' || distance(w.ship.point,p.point)<=dockRadius),actionRadius);
  if(quay) return quay;
  const s=w.ship,r=regionOf(w);
  for(const shore of r.land) {
    if(shore.id!==s.latch && shore.id.includes('/岸/') && nearbyCoastDistance(shore,s.point,actionRadius)<=actionRadius)
      return {id:shore.id,name:'中立岛岸',point:s.point,kind:'shore'};
  }
  const [x,y]=s.point;
  const gate=litTideGate(r,w.progress.lights);
  if(s.latch!=='中立外岸' && Math.min(x,y,r.width-x,r.height-y)<=actionRadius &&
    !r.exits.some(e=>distance(e.point,s.point)<=e.halfWidth+actionRadius)&&
    !(gate&&distance(gate.mouth.point,s.point)<=gate.mouth.halfWidth+actionRadius))
    return {id:'中立外岸',name:'中立外岸',point:s.point,kind:'shore'};
  return undefined;
}
export function discoveredBeacons(w:World) {
  const here=w.ship.region,localOnly=!!missingChartQuest(w.progress,here);
  return w.progress.visited.flatMap(region=>{
    if(region!==here&&(localOnly||missingChartQuest(w.progress,region)))return [];
    const chart=w.progress.charts[region];
    return regions[region].places.filter(p=>p.kind==='beacon'&&chart?.places.includes(p.id))
      .map(place=>({region,place}));
  });
}
export function bearingTarget(w:World,id=w.ship.bearingId) {
  let best:{id:string;name:string;point:Point;distance:number;via:string|null}|undefined;
  for(const {place,region} of discoveredBeacons(w)) {
    if(id&&place.id!==id)continue;
    let area=w.ship.region,origin=w.ship.point,length=0;
    let first:Exit|null=null;
    while(area!==region) {
      const exit=nextKnownExit(w.progress,area,region);
      if(!exit)break;
      first??=exit;
      length+=distance(origin,exit.point);
      area=exit.to;
      origin=regions[area].exits.find(back=>back.id===exit.id)!.point;
    }
    if(area!==region)continue;
    length+=distance(origin,place.point);
    if(!best||length<best.distance)
      best={id:place.id,name:place.name,point:first?.point??place.point,distance:length,via:first?.id??null};
  }
  return best;
}
export function activeBearing(w:World) {
  const s=w.ship;
  if(s.bearingUntil>s.voyage.ms)return bearingTarget(w,s.bearingReading??s.bearingId);
}
export function bearingReadout(w:World) {
  const target=activeBearing(w);
  if(!target)return '';
  const {ship,progress}=w;
  if(!target.via&&target.distance<=actionRadius){
    const arrived='已到'+target.name+' · ';
    if(target.id===reefBeacon&&!progress.lights[target.id]&&!ship.shield)return arrived+'先展开龟甲，贴礁校灯';
    if(needsBeaconCharge(w,target.id))return arrived+'先发动电鳐蓄能灯，再等绿区发信';
    if(!progress.lights[target.id])return arrived+'指针进绿区时按空格点灯';
    if(passengerCount(ship))return arrived+'灯已亮，按空格交接乘客';
    return arrived+(seaBrakeActive(ship)&&canRecalibrate(w)?'绿区按空格复校':'灯已亮，可以继续航行');
  }
  const degrees=bearingDegrees(ship.point,target.point);
  const next=target.via?target.via+'航口':target.name;
  const leg=(target.via?'先沿':'沿')+'青色箭头向'+compassName(degrees)+'驶往'+next+'（'+degrees+'°）';
  const remaining=(target.via?'距'+target.name:'还剩')+' '+Math.round(target.distance)+' 单位';
  const seconds=Math.ceil(target.distance/towingSpeed(cruisingSpeed(progress),ship.voyage));
  const base=leg+' · '+remaining+' · 本船常速约 '+sailingTime(seconds);
  const gap=distance(ship.point,target.point);
  if(gap<1)return base;
  const dx=(target.point[0]-ship.point[0])/gap,dy=(target.point[1]-ship.point[1])/gap;
  const {velocity:[vx,vy],speed}=windMotion(ship,windFor(w));
  const closing=vx*dx+vy*dy,drift=vy*dx-vx*dy;
  const label=target.via?'本段航口':'目标航标';
  if(Math.abs(closing)<.05)return base+'\n'+label+' · 未接近';
  if(closing<0)return base+'\n'+label+' · 正远离 '+(-closing).toFixed(1)+' 单位/秒';
  const approach=base+'\n'+label+' · 正接近 '+closing.toFixed(1)+' 单位/秒';
  const miss=approach+' · 航迹偏'+(drift>0?'右':'左');
  if(target.via){
    // A strait opens along the boundary. Passing near its centre need not cross it.
    const exit=regions[ship.region].exits.find(e=>e.id===target.via)!;
    const outward=vx*exit.normal[0]+vy*exit.normal[1];
    if(outward<=0||Math.abs(drift)*gap>outward*exit.halfWidth)return miss;
    const eta=Math.ceil(along(exit.point,ship.point,exit.normal)/outward);
    return approach+' · 照此约 '+sailingTime(eta)+'到航口';
  }
  // The first intersection with the beacon's circular signal area.
  const offset=Math.abs(drift)*gap/speed;
  if(offset>actionRadius)return miss;
  const reach=Math.sqrt(actionRadius*actionRadius-offset*offset);
  const eta=Math.ceil((gap*closing/speed-reach)/speed);
  return approach+' · 照此约 '+sailingTime(eta)+'进圈';
}
export function steer(w:World,angle:number|null) {
  if (w.ship.phase!=='sailing' || seaBrakeActive(w.ship) || (angle!==null && !Number.isFinite(angle))) return;
  if (angle!==null) w.ship.cruise=null;
  else resetTack(w.ship);
  w.ship.helm=angle===null ? null:wrapBearing(angle);
}
export function toggleTack(w:World){
  const s=w.ship;
  if(s.phase!=='sailing'||s.region===village||trappedNet(s)||seaBrakeActive(s))return false;
  if(s.cruise){s.message='先用方向键或拖舵接管巡航，再按 T 抢风。';return false;}
  if(s.voyage.trim){
    delete s.voyage.trim;
    s.message='已收回抢风帆，恢复普通操舵。';
  }else{
    s.voyage.trim={side:0,heldMs:0};
    s.message='把船头对准一侧青色弧线，保持 1 秒。左右交替斜行，避免偏离航线。';
  }
  return true;
}
export const beaconOffset=(ms:number)=>ms%4000-2000;
export function beaconWindow(s:Ship) {
  const {window,perfect}=difficulties[s.difficulty];
  return {window:window+(s.charge?worldGearTuning.signalWindowBonus:0)+apprenticeBonus(s),perfect};
}
export function needsBeaconCharge(w:World,id:string){
  return id===chargedBeacon&&!w.progress.lights[id]&&!w.ship.charge;
}

export function breakableReef(w:World) {
  const s=w.ship,sounded=activeSounding(s)?.reefIds;
  const ahead=(p:Place)=>along(p.point,s.point,direction(s.heading))>=0;
  if(sightedHarborReef(w)!==undefined)return nearest(w,p=>p.id===harborReef.id&&ahead(p),harborReef.range);
  return nearest(w,p=>p.kind==='reef'&&p.id!==harborReef.id&&!s.voyage.cleared.includes(p.id)&&
    (sounded?.includes(p.id)||chartShowsPlace(w.progress,s.region,p))&&ahead(p));
}

function surveyReport(w:World) {
  const s=w.ship,p=w.progress,known=new Set(p.charts[s.region]?.places);
  const before=Object.keys(p.charts[s.region]?.cells??{}).length;
  observe(p,s.region,s.point,surveyRadius);
  const chart=p.charts[s.region],bow=direction(s.heading);
  const fresh=(site:Place)=>!known.has(site.id)&&!!chart?.places.includes(site.id);
  const other=(site:Place)=>fresh(site)&&(site.kind==='raft'||site.kind==='island');
  const landmark=nearest(w,site=>fresh(site)&&(site.kind==='port'||site.kind==='beacon'))??
    nearest(w,site=>other(site)&&along(site.point,s.point,bow)>=0)??nearest(w,other);
  if(!landmark){
    const added=Object.keys(chart?.cells??{}).length-before;
    return '登高瞭望 · '+(added?'新绘 '+added+' 格水域。':'周围 '+surveyRadius+' 单位内没有新增水域。');
  }
  const degrees=bearingDegrees(s.point,landmark.point);
  return '登高瞭望 · 向'+compassName(degrees)+' '+degrees+'°，'+Math.round(distance(s.point,landmark.point))+' 单位发现'+landmark.name+'。';
}

function checkVictory(w:World) {
  if (!w.progress.won&&hasChartedWorld(w.progress)) {
    w.progress.won=true;
    const time=w.progress.playtime;
    if(time)time.victoryMs??=time.totalMs;
    w.ship.message+='　点亮全世界！';
  }
}
function approach(s:Ship,id:string) {
  if(id!=='湾口灯') unique(s.voyage.approached,id);
}
export function flash(w:World,tutorialOffset?:number) {
  const s=w.ship;
  if(s.phase!=='sailing') return false;
  const lamp=nearbyBeacon(w);
  if(!lamp){
    const water=starWaterOffer(w);
    if(water){
      if(water.amount)return takeStarWater(w);
      s.message=water.label;return false;
    }
    s.message='驶近航标后可以发信。';return false;
  }
  const already=w.progress.lights[lamp.id];
  if(already&&!passengerCount(s)&&seaBrakeActive(s)&&canRecalibrate(w)){
    if(Math.abs(beaconOffset(s.voyage.ms))>beaconWindow(s).window){
      s.message='复校未进入绿区，等指针再转一圈。';return false;
    }
    recordTrial(w,'anchor');
    s.message=lamp.name+'复校成功，驶入正式港领取稳船点灯奖励。';
    return true;
  }
  const safer=outpostsClearedBy(w.progress,lamp.id);
  if (!already) {
    if(lamp.id===reefBeacon&&!s.shield){
      s.message='双帆灯的浮台搁在礁上。先展开龟甲护板，再趁绿区贴礁校灯。南帆港或浮标站可补领。';return false;
    }
    if(needsBeaconCharge(w,lamp.id)){
      s.message='帆羽灯需要电鳐蓄能。先发动已装配的蓄能灯，再等指针进入绿区发信。';return false;
    }
    const offset=Math.abs(lamp===westBayLamp&&Number.isFinite(tutorialOffset)?tutorialOffset!:beaconOffset(s.voyage.ms)), rules=beaconWindow(s);
    if (offset>rules.window) {s.message='未进入绿区，等指针再转一圈。';return false;}
    const perfect=offset<=rules.perfect;
    w.progress.lights[lamp.id]=perfect?'perfect':'lit';
    if(seaBrakeActive(s))recordTrial(w,'anchor');
    s.voyage.lights++;
    const lampPoints=(perfect?150:100)+(s.charge?150:0);
    s.voyage.score+=lampPoints;
    s.charge=false;
    if(s.fog===lamp.id) s.fog=null;
    const protectedLanding=lamp.id===reefBeacon;
    if(protectedLanding)s.shield=false;
    s.message=(protectedLanding?'龟甲扛住礁缘，双帆灯已校正。':'')+(perfect?'完美点亮':'航标已点亮')+' +'+lampPoints+' 分';
  } else if (!passengerCount(s)) {
    s.message='航标已亮，船上无人需要交接。';return false;
  } else s.message=lamp.name;
  approach(s,lamp.id);
  if(passengerCount(s)) {
    const returningKeeper=lamp===westBayLamp&&s.voyage.keeper?.stage==='aboard';
    const payment=deliveryRewardText(passengerCount(s),w,lamp.id);
    const delivered=handover(w,already?lamp.id:undefined,lamp.id);
    if(returningKeeper)s.voyage.keeper={stage:'atLamp',since:s.voyage.ms};
    s.message+=' · 已交接 '+delivered+' 人，获得 '+payment+'。';
  }
  if(!already){
    if(lamp.id==='湾口灯'){
      quietWestBayLookout(s);
      s.message+='　湾口灯已压制西湾哨岛，炮火转为零星单发。';
    }
    if(safer.length)s.message+='　'+safer.join('、')+(safer.length>1?'各':'')+'有一座黑帆前哨转为中立。常驻敌岛仍在。';
    const answers=answeringLights(w,lamp.id);
    if(answers.length)s.message+='　'+answers.join('、')+'回闪应灯，两灯之间的主航道已联动。';
    if(s.region!==village)s.message+='　'+shippingNews(w.progress,s.region,lamp.id);
  }
  if(!already&&lampHints[lamp.id])s.message+='　'+lampHints[lamp.id];
  checkVictory(w);
  return true;
}

export function gearCooldownSeconds(ship:Ship,id:Gear) {
  if(id==='aboutFace'&&returnWindow(ship)?.ready)return 0;
  return Math.max(0,Math.ceil(((ship.readyAt[id]??0)-ship.voyage.ms)/1000));
}

export function waterBagGain(w:World){
  const s=w.ship,space=shipLimit(w,'supplies')-s.supplies;
  return space>0?Math.min(space,worldGearTuning.waterBag[windAt(s,s.point).type]):0;
}

export function patchPlan(w:World){
  const s=w.ship,missing=shipLimit(w,'hull')-s.hp,limit=s.patchLimit??worldGearTuning.patchLimit;
  const reason=s.voyage.patchedHull?'本航次已经补漏，到正式港整备后可再次使用。':
    missing<=0?'船体完好，无需消耗补给。':s.supplies<2?'补漏必须留下 1 点补给，当前余粮不足。':'';
  const cost=reason?0:Math.min(limit,missing,s.supplies-1);
  return {limit,cost,reason,hp:s.hp+cost,supplies:s.supplies-cost};
}

export function turnAround(w:World){
  if(!w.progress.aids.includes('aboutFace'))return false;
  return activate(w,'aboutFace');
}

export function cast(w:World,slot:ShipSlot) {
  const s=w.ship,id=s.loadout[slot];
  if(s.phase!=='sailing')return false;
  if(!id){
    const refill=resupplySlot(s,slot);
    s.message=refill?slotNames[slot]+'已用空。海上再获得'+gear[refill.id].name+'会自动补回。':
      slot>=s.loadout.length?'安装领航仪架后可使用槽三。':
      slotNames[slot]+'是空槽。在正式港或登上友岛后，按 B 装配道具或技能。';
    return false;
  }
  return activate(w,id,slot);
}

export function gearMotionBlock(s:Ship,id:Gear){
  if(s.voyage.headSea&&id==='waterBag')return '逆浪中无法集雨';
  if(seaBrakeActive(s)&&(id==='sailfish'||id==='aboutFace'||id==='cruise'||id==='windlass'))return '请先收锚';
  if((id==='sailfish'||id==='aboutFace'||id==='seaBrake')&&trappedNet(s))return '脱网后可用';
  return '';
}

function activate(w:World,...[id,slot]:[Gear,ShipSlot]|['aboutFace']){
  const s=w.ship,now=s.voyage.ms;
  if(s.phase!=='sailing')return false;
  if(seaBrakeActive(s)&&id==='seaBrake'){
    delete s.voyage.seaBrakeUntil;
    s.message='已收锚，可重新掌舵。';
    return true;
  }
  const block=gearMotionBlock(s,id);
  if(block){s.message=gear[id].name+' · '+block+'。';return false;}
  const wait=gearCooldownSeconds(s,id);
  if(wait){s.message=gear[id].name+'冷却中，'+wait+' 秒后可用。';return false;}
  if (slot!==undefined && !isAid(id) && !s.inventory[id] && !(id==='flyingfish' && s.rounds[slot])) return false;
  let message=gear[id].name+' · 已发动';
  switch(id) {
    case 'survey': message=surveyReport(w);break;
    case 'bearing': {
      const p=bearingTarget(w);
      const target=p??(s.bearingId&&missingChartQuest(w.progress,s.region)?bearingTarget(w,null):undefined);
      if(!target){
        s.message=s.bearingId?'到所选航标的海路尚未探通。按 J 打开「航标测距」可换目标。':
          '还没有可测距的航标。可驶近航标或用登高瞭望先发现它。';
        return false;
      }
      s.bearingReading=target.id;s.bearingUntil=now+5000;
      message='已测得'+target.name+'的位置。按 J 打开「航标测距」可换目标。';
      break;
    }
    case 'cruise': {
      if(s.voyage.turnabout){s.message='船头正在调转，转完后可开启巡航。';return false;}
      if (s.cruise) {s.cruise=null;s.helm=null;message='自动巡航已结束。';break;}
      const marker=w.progress.markers.find(m=>m.id===w.progress.destination);
      const status=marker&&courseStatus(w.progress,s,marker);
      if(status==='arrived'){s.message='已抵达「'+marker!.label+'」。请在海图更换或取消目的地。';return false;}
      if(status==='clearing'){s.message=reefInstructions(w);return false;}
      const plotted=marker&&knownRoute(w.progress,s.region,s.point,marker);
      if(status==='approach'&&!plotted){s.message='通往封港礁的航路尚未测通。';return false;}
      const path=plotted??followNearbyRoute(s);
      if(!path?.length){s.message='靠近可从水面接入的航线（'+routeRadius+' 单位内）即可巡航。';return false;}
      s.cruise=path;s.helm=null;delete s.voyage.trim;
      message=status==='approach'?'自动巡航 · 将在封港礁前暂停':plotted?'自动巡航 · 驶向'+marker!.label:'自动巡航 · 沿航线前进';
      break;
    }
    case 'seaBrake':
      resetTack(s);
      delete s.voyage.turnabout;
      s.cruise=null;s.helm=null;s.yaw=0;s.speed=0;s.voyage.velocity=[0,0];
      s.voyage.seaBrakeUntil=now+aids.seaBrake.duration;
      message='已定点抛锚，5 秒后自动收锚。再按一次可提前收锚。';
      break;
    case 'aboutFace': {
      resetTack(s);
      s.cruise=null;s.helm=null;s.yaw=0;
      const returning=!!returnWindow(s)?.ready;
      delete s.voyage.returnTurn;
      s.voyage.turnabout={at:now,heading:s.heading,speed:s.speed,returning};
      if(returning){
        s.message='正在折返，保留首次掉头的冷却。';
        return true;
      }
      message='正在收帆掉头，1 秒后可沿新航向掌舵。';
      break;
    }
    case 'grapple':
      if(!useGrapple(w))return false;
      message=s.message;
      break;
    case 'patchHull': {
      const plan=patchPlan(w);
      if(plan.reason){s.message=plan.reason;return false;}
      s.hp=plan.hp;s.supplies=plan.supplies;s.voyage.patchedHull=true;
      if(s.voyage.log?.costs)s.voyage.log.costs.patch+=plan.cost;
      message='已消耗 '+plan.cost+' 点补给，修复 '+plan.cost+' 点船体。还剩 '+plan.supplies+' 点补给。';
      break;
    }
    case 'rescueBoat':
      if(!pickUpSurvivor(w,true))return false;
      message=s.message;
      break;
    case 'soundReefs':
      if(!soundReefs(w))return false;
      message=s.message;
      break;
    case 'ballast':
      if(!braceForPassage(w))return false;
      message=s.message;
      break;
    case 'calmSeas':
      s.voyage.calmUntil=now+aids.calmSeas.duration;
      message='风平浪静 · 本船按所在风区的晴天风速受风，持续 15 秒。';
      break;
    case 'breaker': {
      const p=breakableReef(w);
      if(!p){
        s.message=sightedHarborReef(w)!==undefined?'船头朝向封港礁，驶近至 90 单位内即可清礁。':'前方没有可清除的暗礁。可先点灯测绘，或用投锤探礁。';
        return false;
      }
      s.voyage.cleared.push(p.id);
      if(p.id===harborReef.id){
        w.progress.harborReefCleared=true;
        message='已清开封港礁，可以驶入浪齿埠。';
      }else message='锤鲨已清出前方一片暗礁水域。';
      break;
    }
    case 'dolphin':
      if(s.escort){s.message='海豚已就位，按 E 接应视野内的遇险者。';return false;}
      if(s.aboard>=shipLimit(w,'berths')){s.message='救援舱已满，交接乘客后再吹哨。';return false;}
      if(!visibleRaft(w)){
        s.message=inletSignal(w)?.kind==='survivor'?'岛后搜救要亲自靠近到 '+actionRadius+' 单位内，按 E 接人。':'见到视野内的橙色救生圈后可发动海豚救援哨。';
        return false;
      }
      s.escort=true;message='海豚已就位，按 E 接应视野内的遇险者。';break;
    case 'waterBag': {
      const gain=waterBagGain(w);
      if(!gain){s.message='补给已满，集雨水囊未消耗。';return false;}
      s.supplies+=gain;
      message='打开集雨水囊，补给 +'+gain+'（'+s.supplies+'/'+shipLimit(w,'supplies')+'）。';
      break;
    }
    case 'turtle':
      if(s.shield){s.message='龟甲护板已展开。';return false;}
      s.shield=true;message='龟甲护板已展开，可挡下一次炮击或触礁。';break;
    case 'ray':
      if(s.charge){s.message='电鳐已蓄能，下一次点亮暗灯时生效。';return false;}
      s.charge=true;message='电鳐已蓄能，下一盏暗灯的发信绿区加宽。';break;
    case 'windlass':
      if(s.anchorUntil>now){s.message='逆风锚还剩 '+Math.ceil((s.anchorUntil-now)/1000)+' 秒。';return false;}
      resetTack(s);
      s.anchorUntil=now+worldGearTuning.windlassDuration;
      message='逆风锚已放下，'+worldGearTuning.windlassDuration/1000+' 秒内抵消风力。';break;
    case 'sailfish':
      resetTack(s);
      s.boostUntil=now+fastSail.duration;
      break;
    case 'net': s.net={point:[...s.point],at:now};break;
    case 'flyingfish': {
      if(!s.rounds[slot]) {s.inventory[id]--;s.rounds[slot]=3;}
      s.rounds[slot]--;
      if(!s.rounds[slot])finishSlotItem(s,slot);
      for(const delay of [0,180,360]) s.shots.push({origin:[...s.point],direction:direction(s.heading),at:now+delay});
      break;
    }
  }
  if (slot!==undefined && !isAid(id) && id!=='flyingfish') {s.inventory[id]--;finishSlotItem(s,slot);}
  s.readyAt[id]=now+gear[id].cooldown;
  s.message=message;
  return true;
}

function berth(w:World,id:string,place?:Place) {
  const s=w.ship;
  if (s.latch===id) return false;
  if (place?.kind==='port') return arrive(w,id);
  if (id===westBayLookout) {
    s.latch=id;
    s.message='哨岛岸边封锁。朝开阔水面转舵即可驶离。';
    return false;
  }
  if(place && hostileShore(w,place)) {
    if(s.voyage.log?.costs)s.voyage.log.costs.fatal='敌岛';
    lose(w,'驶上敌占岛');return true;
  }
  if (place?.kind!=='island') {
    damageHull(s,2,'触岸');
    if(!s.hp) {lose(w,'中立岸触岸');return true;}
  }
  leaveMonsterWaters(s);
  delete s.voyage.turnabout;
  delete s.voyage.returnTurn;
  delete s.voyage.seaBrakeUntil;
  delete s.voyage.velocity;
  delete s.voyage.trim;
  s.phase='moored';s.speed=0;s.yaw=0;s.helm=null;s.cruise=null;s.berth=id;s.latch=id;
  s.message=(place?.name??(id.includes('/岸/')?'中立岛岸':'中立外岸'))+(place?.kind==='island'?' · 已系泊，按 E 上岛存档':' · 靠岸损失 2 点船体');
  return true;
}
export function moor(w:World) {
  if(w.ship.phase!=='sailing') return false;
  const p=nearbyShore(w);
  if(p) return berth(w,p.id,p);
  w.ship.message='附近没有可停泊的岸边。';return false;
}

function applyFog(w:World,at:Point) {
  const s=w.ship,r=regionOf(w);
  const inside:Point=[Math.min(r.width-1e-7,at[0]),Math.min(r.height-1e-7,at[1])];
  const id=fogAt(r,inside),dark=id && !w.progress.lights[id] ? id:null;
  if (dark && s.fog!==dark) {
    damageHull(s,4,'浓雾');
    s.message='驶入'+dark+'的浓雾，船体损失 4 点。';
  }
  s.fog=dark;
}
function cross(w:World,e:Exit,opposite:Exit) {
  const s=w.ship;
  const [nx,ny]=opposite.normal;
  const rotate=Math.atan2(-ny,-nx)-Math.atan2(e.normal[1],e.normal[0]);
  const lateral=along(s.point,e.point,[-e.normal[1],e.normal[0]]);
  s.point=[opposite.point[0]-nx*entryInset+ny*lateral,opposite.point[1]-ny*entryInset-nx*lateral];
  if(s.cruise) {
    while(s.cruise.length && s.cruise[0].region===s.region) s.cruise.shift();
    if(s.cruise[0]?.region===e.to && distance(s.cruise[0].point,opposite.point)<1) s.cruise.shift();
    if(!s.cruise.length) s.cruise=null;
  }
  leaveMonsterWaters(s);
  s.region=e.to;s.heading=wrapBearing(s.heading+rotate);
  if(s.region===village)delete s.voyage.trim;
  else resetTack(s);
  if(s.voyage.velocity){
    const [vx,vy]=s.voyage.velocity;
    s.voyage.velocity=[vx*Math.cos(rotate)-vy*Math.sin(rotate),vx*Math.sin(rotate)+vy*Math.cos(rotate)];
  }
  if(s.voyage.turnabout)s.voyage.turnabout.heading=wrapBearing(s.voyage.turnabout.heading+rotate);
  delete s.voyage.grappleMarker;
  delete s.voyage.sounding;
  if(s.voyage.passage){
    s.voyage.passage.active=[];
    delete s.voyage.passage.departingFishers;
  }
  // The bow follows the channel turn. A held compass command keeps its geographic bearing.
  delete s.voyage.pirateShells;
  s.contact=null;s.pirates=[];s.enemyId=null;s.shots=[];s.net=null;s.latch=null;s.voyage.struck=null;s.berthMs=0;
  if(unitsPerSupply(e.to)){
    s.voyage.headSea=opposite.id;
    if(!w.progress.visited.includes(e.to))(w.progress.unfinishedSeas??=[]).push(e.to);
  }else delete s.voyage.headSea;
  unique(w.progress.visited,e.to);unique(w.progress.crossings,e.id);
  if(w.progress.lights[e.id]) unique(s.voyage.crossedLit,e.id);
  recordIslandQuest(w,'cross',e.id);
  s.message='穿过'+e.id+'，驶入'+e.to+'。';
  crossRequest(w,e.id);
  crossWaveTrial(w,e);
  checkVictory(w);
}
function pilot(w:World):number|null {
  const s=w.ship;
  while(s.cruise?.length) {
    const target=s.cruise[0];
    const e=regionOf(w).exits.find(e=>e.to===s.cruise?.[1]?.region && distance(e.point,target.point)<1);
    if(e && distance(s.point,e.point)<12) return Math.atan2(e.normal[1],e.normal[0]);
    if(distance(s.point,target.point)>waypointRadius) return bearing(s.point,target.point);
    s.cruise.shift();
    if(!s.cruise.length&&destinationRoute(w.progress,s)?.status==='arrived')s.message='已抵达目的地，巡航结束后请留意漂移。';
  }
  s.cruise=null;return s.helm;
}
export function reefImpactTitle(lit:boolean){return lit?'撞到已照明暗礁':'撞到未知暗礁';}
function encounters(w:World) {
  const s=w.ship,r=regionOf(w),v=s.voyage;
  for(const p of r.places){
    if(p.kind==='beacon'&&w.progress.lights[p.id]&&distance(s.point,p.point)<=actionRadius)approach(s,p.id);
  }
  const reef=reefAt(r,s.point);
  const entered=reef&&reef.id!==v.struck;
  v.struck=reef?.id??null;
  if(!entered||v.cleared.includes(reef.id)||s.hp<=0||(reef.id===harborReef.id&&harborReefOpen(w.progress)))return;
  if(s.shield){s.shield=false;s.message='护板挡住暗礁。';return;}
  const lit=!!w.progress.lights[reef.reef!.lamp];
  const damage=damageHull(s,12/difficulties[s.difficulty].damageLimit+(lit?0:2),'暗礁');
  v.groundings++;
  v.reefImpact={at:v.ms,damage,lit};
  s.message=reefImpactTitle(lit)+'，船体损失 '+damage+' 点。';
  if(!s.hp)lose(w,s.message+'邮船迷航。');
}
function latchAt(s:Ship,r:Region,next:Point) {
  const id=s.latch;
  if(!id)return;
  const p=r.places.find(p=>p.id===id);
  if(p&&(p.kind==='port'||p.kind==='island'||p.kind==='fort')){
    if(distance(p.point,s.point)>actionRadius && (p.kind==='port' || coastDistance(r,s.point,p.id)>actionRadius)) s.latch=null;
    return;
  }

  // Neutral shores only protect the departure itself. Once moving out into
  // water, even a short return trip can ground the ship on the same bank.
  const gap=(at:Point)=>id==='中立外岸'
    ?Math.min(at[0],at[1],r.width-at[0],r.height-at[1]):coastDistance(r,at,id);
  const here=gap(s.point),ahead=gap(next);
  if((!p||distance(next,p.point)>dockRadius)&&(here>actionRadius||ahead>here+1e-8)){
    s.latch=null;
    return;
  }
  // At the original contact, wind or the old heading can still push inland
  // while the captain turns away. Only a fresh inward course counts as a hit.
  if(ahead>0)return;
  const course=s.helm??(s.cruise?.length?bearing(s.point,s.cruise[0].point):null);
  if(course===null)return;
  const aimed:Point=[s.point[0]+Math.cos(course),s.point[1]+Math.sin(course)];
  if(gap(aimed)<here-1e-8||landAt(r,aimed)===id)s.latch=null;
}

// Resolve the first entry into the harbor circle within a simulation slice.
// This preserves a living arrival even when stores would run out later in that frame.
function portEntry(r:Region,latch:string|null,closed:string|null,a:Point,b:Point) {
  const dx=b[0]-a[0],dy=b[1]-a[1],length=dx*dx+dy*dy;
  if(!length) return 1;
  let first=1;
  for(const p of r.places) {
    if(p.kind!=='port'||p.id===latch||p.id===closed)continue;
    const x=a[0]-p.point[0],y=a[1]-p.point[1],c=x*x+y*y-dockRadius*dockRadius;
    if(c<=0) continue;
    const dot=x*dx+y*dy,disc=dot*dot-length*c;
    if(dot>=0 || disc<0) continue;
    const entry=(-dot-Math.sqrt(disc))/length;
    if(entry>=0 && entry<first) {
      const intoHarbor=Math.min(1,entry+1e-9);
      // The harbor circle can overlap its own quay. Only water admits a ship.
      if(!landAt(r,interpolate(a,b,intoHarbor))) first=intoHarbor;
    }
  }
  return first;
}
const interpolate=(a:Point,b:Point,t:number):Point=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t];
// Points of supplies used in ten seconds at sea.
function suppliesUsed(w:World,a:Point,b:Point,dt:number,offEnd:boolean) {
  const r=regionOf(w),lights=w.progress.lights,aboard=passengerCount(w.ship);
  const offStart=offRoute(r,a,lights);
  const startRate=supplyRate(aboard,offStart);
  if(offStart===offEnd) return dt/10000*startRate;
  let lo=0,hi=1;
  for(let i=0;i<20;i++) {
    const mid=(lo+hi)*.5;
    if(offRoute(r,interpolate(a,b,mid),lights)===offStart) lo=mid;
    else hi=mid;
  }
  return dt/10000*(hi*startRate+(1-hi)*supplyRate(aboard,offEnd));
}

export const accelerationSeconds={cruise:8,sailfish:2} as const;

// Constant sail thrust and quadratic water drag give v(t) = freeSpeed * tanh(t / T).
// Limit propulsion to the rig's rating at T. Inverting the curve lets a captain
// resume from any speed, including after coasting or a tight automatic turn.
const ratedSpeedFraction=Math.tanh(1);
function accelerateUnderSail(initial:number,target:number,rated:number,seconds:number) {
  const duration=accelerationSeconds.cruise,freeSpeed=rated/ratedSpeedFraction;
  const start=Math.atanh(initial/freeSpeed),end=Math.atanh(target/freeSpeed);
  const ramp=Math.min(seconds,(end-start)*duration);
  const phase=start+ramp/duration;
  const speed=end-phase<1e-12?target:freeSpeed*Math.tanh(phase);
  // Integrate velocity so that a long frame covers the same distance as short ones.
  const distance=freeSpeed*duration*Math.log(Math.cosh(phase)/Math.cosh(start));
  return {speed,mean:(distance+(seconds-ramp)*speed)/seconds};
}

function advanceDrive(initial:number,target:number,rated:number,boosted:boolean,seconds:number) {
  if(initial===target)return {speed:target,mean:target};
  const rising=target>initial;
  if(rising&&!boosted)return accelerateUnderSail(initial,target,rated,seconds);
  const rate=rising?rated*fastSail.multiplier/accelerationSeconds.sailfish:rated*2;
  const ramp=Math.min(seconds,Math.abs(target-initial)/rate);
  const speed=rising?Math.min(target,initial+rate*seconds):Math.max(target,initial-rate*seconds);
  return {speed,mean:(ramp*(initial+speed)/2+(seconds-ramp)*speed)/seconds};
}

function advanceHelm(w:World,wind:ReturnType<typeof windFor>,dt:number) {
  const s=w.ship,maneuver=s.voyage.turnabout;
  if(maneuver){
    const fraction=Math.min(1,(s.voyage.ms+dt-maneuver.at)/aids.aboutFace.duration);
    s.heading=wrapBearing(maneuver.heading+Math.PI*fraction);
    const initial=s.speed;
    s.speed=Math.min(initial,maneuver.speed*(1-fraction/2));
    if(fraction===1){
      delete s.voyage.turnabout;
      if(!maneuver.returning&&s.loadout.includes('aboutFace')){
        s.voyage.returnTurn={until:maneuver.at+aids.aboutFace.duration+aids.aboutFace.returnWindow,ready:false};
      }
    }
    return (initial+s.speed)/2;
  }
  const course=pilot(w),cruising=!!s.cruise;
  const target=cruising&&course!==null?cruiseHeading(s,wind,course):course;
  const turn=turnHull(s.heading,s.yaw,target,dt);
  s.heading=turn.angle;s.yaw=turn.yaw;
  advanceTack(s,wind,dt);
  // Reduce propulsion on tight automatic turns. Wind remains active.
  const throttle=cruising&&target!==null?Math.max(.12,Math.cos(wrapBearing(target-s.heading))):1;
  const boosted=s.boostUntil>s.voyage.ms;
  const desired=target===null?0:wind.fullDrive*throttle;
  const drive=advanceDrive(s.speed,desired,wind.cruiseSpeed,boosted,dt/1000);
  s.speed=drive.speed;
  return drive.mean;
}

export function reefInstructions(w:World){
  const s=w.ship,slot=s.loadout.indexOf('breaker');
  if(slot<0||!s.inventory.breaker)return breakerCourse(w)?.hint??'进港前需要锤鲨破礁锤。交付第 15 章后可在珊瑚港或鹰嘴渡补领并装配。';
  const wait=gearCooldownSeconds(s,'breaker');
  if(wait)return '锤鲨破礁锤还要冷却 '+wait+' 秒，请先转舵避开封港礁。';
  return '船头对准封港礁，按 Shift+'+(slot+1)+' 使用锤鲨破礁锤清礁，再驶入浪齿埠。';
}

function sail(w:World,dt:number) {
  const s=w.ship,r=regionOf(w),start=s.point,previous=s.voyage.ms,seconds=dt/1000;
  const wind=windFor(w);
  const initialDrive=s.speed,initial=s.voyage.velocity??openWaterMotion(s,wind,initialDrive).velocity;
  const velocity:Point=trappedNet(s)||seaBrakeActive(s)?[0,0]:advanceMotion(s,wind,initial,initialDrive,advanceHelm(w,wind,dt),dt);
  const end:Point=[start[0]+velocity[0]*seconds,start[1]+velocity[1]*seconds];
  latchAt(s,r,end);
  const closed=r.id===harborReef.region&&!harborReefOpen(w.progress)?harborReef.port:null;
  const fraction=portEntry(r,s.latch,closed,start,end);
  const next=fraction<1?interpolate(start,end,fraction):end;
  dt*=fraction;
  const clamp=(v:number,hi:number)=>Math.max(0,Math.min(v,hi));
  const boundary=next[0]<0 || next[0]>r.width || next[1]<0 || next[1]>r.height;
  const atMouth=(e:Exit)=>along(next,e.point,e.normal)>0&&
    Math.abs(along(next,e.point,[-e.normal[1],e.normal[0]]))<=e.halfWidth;
  const gate=boundary?litTideGate(r,w.progress.lights):undefined;
  const atGate=gate&&atMouth(gate.mouth);
  const exit=atGate?(gateTide(previous+dt).open?gate.mouth:undefined):boundary?r.exits.find(atMouth):undefined;
  const bounded:Point=[clamp(next[0],r.width),clamp(next[1],r.height)];
  s.point=bounded;
  const land=landAt(r,bounded);
  if (land) {
    s.point=start;
    if(land===s.latch || r.places.some(p=>p.kind==='port'&&p.id===land)) {
      // Wind can press the ship against a quay on approach or departure.
      // Keep the part of the motion that runs along the bank.
      const xOnly:Point=[bounded[0],start[1]], yOnly:Point=[start[0],bounded[1]];
      const candidates=Math.abs(velocity[0])>Math.abs(velocity[1])?[xOnly,yOnly]:[yOnly,xOnly];
      const clear=candidates.find(p=>!landAt(r,p));
      if(clear) {
        const alongBank=portEntry(r,s.latch,closed,start,clear);
        s.point=alongBank<1?interpolate(start,clear,alongBank):clear;
        dt*=alongBank;
      }
    }
  }
  const groundVelocity=land||boundary?recordCoastalMotion(start,s.point,dt):velocity;
  if(land||boundary&&!exit)s.voyage.velocity=groundVelocity;
  s.voyage.ms+=dt;
  advanceSun(w,dt);
  if(s.voyage.log)s.voyage.log.distance+=distance(start,s.point);
  if(s.voyage.returnTurn&&s.voyage.returnTurn.until<=s.voyage.ms)delete s.voyage.returnTurn;
  if(s.voyage.seaBrakeUntil!==undefined&&!seaBrakeActive(s)){
    delete s.voyage.seaBrakeUntil;
    s.message='定点锚已自动收起，可重新掌舵。';
  }
  const offCourse=offRoute(r,s.point,w.progress.lights);
  const waves=headSea(s);
  const extra=waves?headSeaCost(waves.mouth,waves.units,start,s.point):0;
  const elapsed=suppliesUsed(w,start,s.point,dt,offCourse);
  const used=s.used+elapsed+extra;
  const costs=s.voyage.log?.costs;
  if(costs){
    const base=dt/10000*supplyRate(passengerCount(s),false);
    costs.time+=base;
    costs.off+=elapsed-base;
    costs.waves+=extra;
  }
  const spent=Math.floor(used+1e-10);
  s.used=used-spent<1e-10?0:used-spent;s.supplies=Math.max(0,s.supplies-spent);
  applyFog(w,s.point);
  advanceSounding(w);
  encounters(w);
  if(s.phase==='lost')return;
  combat(w,r,previous,groundVelocity);
  if(s.supplies && s.hp)advancePassage(w,r,start,dt);
  if(s.voyage.trim&&trappedNet(s))resetTack(s);
  if(!s.supplies || !s.hp) {
    const exhausted=waves?'逆浪中补给耗尽，船只迷航。'+(holdShortfall(w,s.region)||'下次请备足补给，尽量直穿浪区。'):'补给耗尽，船只迷航。';
    const reason=!s.supplies?(trappedNet(s)?s.message:'')+exhausted:s.message+'邮船迷航。';
    lose(w,reason);return;
  }
  advanceSeaMonster(w,r,offCourse,previous,wind.bearing,groundVelocity);
  if(!s.hp){lose(w,'海怪撞破船体，邮船迷航。');return;}
  if(waves&&waves.remaining<=0){
    delete s.voyage.headSea;
    const unfinished=w.progress.unfinishedSeas;
    if(unfinished?.includes(s.region)){
      w.progress.unfinishedSeas=unfinished.filter(id=>id!==s.region);
      s.message='已驶出逆浪区，'+s.region+'通航！';
      checkVictory(w);
    }else s.message='已驶出逆浪区，可以正常补给。';
  }
  if(waves&&s.waveTrial)measureWaves(w,waves.mouth);
  advanceRequests(w,dt,!exit&&distance(start,s.point)>0);
  if(exit) {
    const shortage=holdShortfall(w,exit.to);
    if(r.id===village&&w.progress.quests['main-first']!=='claimed'){
      s.cruise=null;
      s.message='外海尚未开放。请在正式港交付主线「湾口试航」后再通航。';
    } else if(shortage){
      s.voyage.pendingMouth=exit.id;
      s.resume='sailing';s.phase='paused';
      s.message='入境前暂停。'+shortage;
      return;
    } else {
      passMouth(w,exit,atGate?gate:undefined);
      return;
    }
  }
  observeAtSea(w);
  advanceInlet(w);
  observeLampWaters(w);
  if(closed&&s.cruise&&distance(s.point,harborReef.point)<=harborReef.range&&destinationRoute(w.progress,s)?.status==='clearing'){
    s.cruise=null;s.helm=null;s.resume='sailing';s.phase='paused';
    s.message='巡航已在封港礁前暂停。'+reefInstructions(w);
    return;
  }
  const quay=nearest(w,p=>isShore(p)&&p.id!==s.latch&&p.id!==closed,dockRadius);
  if(quay) {berth(w,quay.id,quay);return;}
  if(land) {
    const p=r.places.find(p=>p.id===land);
    if(p?.kind!=='port') berth(w,land,p);
  } else if(boundary && !exit&&!atGate) berth(w,'中立外岸');
}
// Both ordinary crossings and confirmed crossings settle the same risks, exactly once.
function passMouth(w:World,exit:Exit,gate?:TideGate){
  const s=w.ship,r=regionOf(w);
  const risk=stormPassageRisk(w,exit);
  if(risk&&passageBraced(s,exit))recordTrial(w,'storm');
  const damage=damageHull(s,stormWaveDamage(s,exit,risk),'巨浪');
  const wave=damage?'峡口巨浪击中邮船，船体损失 '+damage+' 点。':'平安穿过暴雨中的峡口。';
  if(!s.hp){lose(w,wave+'邮船沉没。');return;}
  const permit=dangerousSeaClearance(w.progress,exit.to);
  let entryHit='';
  if(permit&&!permit.cleared){
    entryHit='尚无通行许可，入境损失 '+hazardousEntryDamage+' 点船体。';
    damageHull(s,hazardousEntryDamage,'无证入境');
    if(!s.hp){lose(w,(damage?wave:'')+entryHit+'邮船沉没。');return;}
  }
  const other=regions[exit.to];
  const opposite=gate?other.tideGate!.mouth:other.exits.find(e=>e.to===r.id&&e.id===exit.id)!;
  if(gate)observeAtSea(w);
  cross(w,exit,opposite);applyFog(w,s.point);
  observeAtSea(w);
  if(gate)recordTideGate(w,r.id,gate);
  if(risk)s.message+=' '+wave;
  if(entryHit)s.message+=' '+entryHit;
  const hazard=hazardousSeas[exit.to];
  if(hazard)s.message+=' '+hazard.advice;
  if(!s.hp) lose(w,'驶入未散的海峡浓雾。');
}

function waitingAt(w:World){
  const s=w.ship;
  if(s.phase!=='paused'||!s.voyage.pendingMouth)return;
  return regionOf(w).exits.find(exit=>exit.id===s.voyage.pendingMouth);
}
export function pendingPassage(w:World){
  const exit=waitingAt(w);
  if(!exit)return;
  const {ship:s,progress:p}=w,budget=entryBudget(w,exit.to)!;
  const permit=dangerousSeaClearance(p,exit.to),risk=stormPassageRisk(w,exit);
  const weather=risk?'峡口遇浪风险 '+risk+'%。':'';
  const entry=permit&&!permit.cleared?'尚无许可，入境扣 '+hazardousEntryDamage+' 点船体'+
    (s.hp<=hazardousEntryDamage?'，当前船体会沉没。':'。'):'';
  const title=exit.id+'航口 · '+(p.visited.includes(exit.to)?exit.to:'前方险海');
  const riskText=budget.impossible?'本次无法穿越，强行直穿必定断粮。试航请提前掉头。':'请预留返航口粮。';
  const trial=s.waveTrial?.stage==='outbound'&&missionFor(s.waveTrial.sea);
  const next=trial&&trial.gate===exit.id&&trial.sea===exit.to&&wavePlan(w,trial,true).find(l=>l.bonus);
  const goal=next?'试航测浪 · '+next.depth+' 单位后按 R 原口折返，回港预计'+
    (next.shortage?'差 '+(1-next.remaining)+' 点，建议先补给。':'余 '+next.remaining+' 点，留意风浪。'):'';
  const detail=[entry+weather,goal,riskText,'船上剩 '+s.supplies+' 点补给。'+headSeaDepth+' 单位逆浪至少多耗 '+budget.minimum+' 点。',
    budget.estimate+'，浪中无法补给。',holdShortfall(w,exit.to)].filter(Boolean).join('\n');
  return {title,detail};
}
export function confirmPassage(w:World){
  const exit=waitingAt(w);
  if(!exit)return false;
  delete w.ship.voyage.pendingMouth;
  w.ship.phase='sailing';
  passMouth(w,exit);
  return true;
}
export function cancelPassage(w:World){
  const exit=waitingAt(w);
  if(!exit)return false;
  const s=w.ship,[nx,ny]=exit.normal;
  delete s.voyage.pendingMouth;
  delete s.voyage.turnabout;
  s.cruise=null;s.helm=null;s.yaw=0;s.speed=0;s.voyage.velocity=[0,0];
  // Cancelling a return between two rough seas must not skip part of the wave band.
  const inset=s.voyage.headSea===exit.id?entryInset:24;
  s.point=[s.point[0]-nx*inset,s.point[1]-ny*inset];
  s.heading=Math.atan2(-ny,-nx);
  s.phase='sailing';
  s.message='已调转船头，仍在'+s.region+'。可返港整备。';
  return true;
}

export function step(w:World,ms:number) {
  if(!Number.isFinite(ms) || ms<=0) return;
  while(ms>0) {
    const s=w.ship;
    if(s.phase==='moored' || s.phase==='ashore') {s.berthMs+=ms;return;}
    if(s.phase!=='sailing') return;
    const now=s.voyage.ms;
    let dt=Math.min(ms,50);
    const turn=s.voyage.turnabout;
    for(const end of [s.anchorUntil,s.boostUntil,s.voyage.seaBrakeUntil,s.voyage.calmUntil,s.voyage.ballastGuard?.until,turn&&turn.at+aids.aboutFace.duration,trappedNet(s)?.expiresAt]){
      if(end!==undefined&&end>now)dt=Math.min(dt,end-now);
    }
    sail(w,dt);ms-=dt;
  }
}

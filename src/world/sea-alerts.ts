import type { Gear } from '../game/campaign.ts';
import { distance, harborReef, regions, routeDistance, routeRadius, sight } from './atlas.ts';
import { approachingBattery, batteryShot, lookoutRules, shellFuseMs, shellRadius } from './encounters.ts';
import { hazardousEntryDamage, hazardousPassageWarning, pirateCollisionDamage } from './hazardous-seas.ts';
import { entryBudget } from './wave-budget.ts';
import { bearingDegrees, compassName } from './labels.ts';
import { breakerCourse, dangerousSeaClearance, needsHarborBreaker } from './outer-chapters.ts';
import { reefBeacon, sightedHarborReef } from './passage-gear.ts';
import { patrolDispersed, pirateFire, pirateReturnRange } from './pirates.ts';
import { breakableReef, gearCooldownSeconds, gearMotionBlock, needsBeaconCharge } from './sailing.ts';
import { activeSeaMonster, monsterRules, monsterSpecies } from './sea-monster.ts';
import { crossSeaUnits, headSea } from './head-seas.ts';
import { recommendedHold, shipLimit } from './ship-upgrades.ts';
import { nearbyPassage, stormPassageRisk, stormPassageWarning } from './storm-passage.ts';
import type { Place, Point, World } from './types.ts';
import type { windFor } from './wind.ts';

type Options={
  wind:ReturnType<typeof windFor>;
  ready:(id:Gear)=>string;
  offCourse:boolean;
  unlit?:Place;
};

// Only a tracking shot or a locked circle containing the ship needs a countdown.
export function seaAlerts(w:World,{wind,ready,offCourse,unlit}:Options){
  const s=w.ship,v=s.voyage,r=regions[s.region];
  const status:string[]=[],details:string[]=[];
  function report(summary:string,detail=summary){
    status.push(summary);
    details.push(detail);
  }
  let remaining=Infinity,action='';
  function warn(ms:number,instruction:string){
    if(ms<remaining){remaining=ms;action=instruction;}
  }
  function outside(source:string,damage?:number){
    report(source+' · 已在圈外',source+' · 已在圈外，落弹前别驶回红圈'+(damage?'。命中扣 '+damage+' 点':'')+protection);
  }
  const shot=batteryShot(w),battery=approachingBattery(w);
  const plate=ready('turtle');
  const protection=s.shield?' · 护板已展开':plate?' · 可用'+plate:'';
  if(shot){
    const volley=shot.source+shot.fire.name+' '+shot.round+'/'+shot.fire.rounds;
    if(shot.phase==='impact'){
      if(shot.round<shot.fire.rounds)report(volley+' · 装填中',volley+' · 正在装填'+protection);
    }else if(shot.phase==='locked'&&!shot.targets.some(target=>distance(s.point,target)<=lookoutRules.radius)){
      outside(volley,shot.damage);
    }else{
      const aim=shot.phase==='covering'?'首轮跟船':shot.phase==='tracking'?'橙圈追船':'红圈锁定';
      const order=shot.phase==='covering'?'首轮跟船':shot.phase==='tracking'?'等红圈锁定':'驶离红圈';
      const advice=shot.phase==='covering'?'首轮跟船，后续等橙圈变红再横向驶离':
        shot.phase==='tracking'?'橙圈追船，变红后横向驶离':'红圈锁定，驶离全部红圈';
      report(volley+' · '+aim,volley+' · '+advice+'。命中扣 '+shot.damage+' 点'+protection);
      warn(shot.remainingMs,order);
    }
  }else if(battery)report('前方'+battery,'前方'+battery+' · 连续命中可沉船'+protection);
  else if(s.contact?.phase==='warning'){
    if(distance(s.point,s.contact.target)>shellRadius)outside('岸炮瞄准');
    else{
      report('岸炮瞄准','岸炮瞄准，驶离红圈'+protection);
      warn(s.contact.since+shellFuseMs-v.ms,'驶离红圈');
    }
  }
  let incoming=false;
  for(const shell of v.pirateShells??[]){
    const elapsed=v.ms-shell.at;
    if(elapsed<0||elapsed>=pirateFire.flightMs)continue;
    incoming=true;
    if(distance(s.point,shell.target)>pirateFire.radius)outside('海盗炮击',pirateFire.damage);
    else{
      report('海盗炮击','海盗炮击 · 驶离红圈，命中扣 '+pirateFire.damage+' 点'+protection);
      warn(pirateFire.flightMs-elapsed,'驶离红圈');
    }
  }
  const pursuers=s.pirates.filter(p=>p.phase==='chase');
  if(pursuers.length){
    const directions=pursuers.map(p=>compassName(bearingDegrees(s.point,p.position))+(p.snaredUntil>v.ms?'（已触网）':''));
    const equipment=[ready('sailfish'),ready('net'),ready('flyingfish')].filter(Boolean);
    const home=r.places.find(place=>place.id===pursuers[0].homeId);
    const gap=home?' · 距泊地 '+Math.floor(distance(s.point,home.point))+'/'+pirateReturnRange:'';
    const patrol=home?.darkOnly?(patrolDispersed(w.progress,home)?'泊地已中立，追船仍在':'临时前哨，点灯可转中立'):'常驻敌岛';
    const chase=(pursuers.length===2?'海盗夹击':'海盗追击')+' · '+directions.join('、')+gap;
    report(chase,chase+'。'+patrol+'。距泊地超过 '+pirateReturnRange+' 单位后，敌船返航。'+
      '相撞我方 −'+pirateCollisionDamage(s.region,s.difficulty)+'、敌船 −1。'+
      (equipment.length?'可用'+equipment.join(' / ')+'。':''));
  }

  const monster=activeSeaMonster(s);
  if(monster){
    const {name,note}=monsterSpecies[monster.kind];
    const seconds=Math.max(1,Math.ceil((monster.until-v.ms)/1000));
    const remain=(since:number|undefined,duration:number)=>Math.max(.1,Math.ceil(((since??v.ms)+duration-v.ms)/100)/10)+' 秒';
    const hold=remain(monster.responseSince,monsterRules.responseMs);
    const inTime=(monster.responseSince??v.ms)+monsterRules.responseMs<=monster.until;
    const responding=monster.responseSince!==undefined;
    if(monster.kind==='whale'){
      const call=responding?'保持灯亮 ':'按 L 点亮船灯 ';
      report(inTime?name+'在唱歌 · '+seconds+' 秒内'+call+hold+'，补绘海图':name+'的歌声渐远 · 下次早些点灯',name+'不会撞船。'+note);
    }else{
      const nearest:Point=[...s.point],gap=routeDistance(r,s.point,nearest);
      const back=compassName(bearingDegrees(s.point,nearest)),downwind=compassName(wind.heading);
      const windCue='向'+downwind+'顺风掌舵 '+remain(monster.downwindSince,monsterRules.downwindMs);
      const alternative=monster.kind==='ray'&&monster.phase==='wake'&&inTime?(s.cruise?'退出巡航再':'')+'松舵 '+hold:
        monster.kind==='squid'?(responding?'保持熄灯 ':'按 L 熄灯 ')+hold:'';
      const run=alternative||windCue;
      const retreat=monster.phase==='wake'?'向'+back+'回线 '+Math.max(1,Math.ceil(gap-Math.max(routeRadius,monster.initialRouteDistance-monsterRules.correction)))+' 单位':
        '向'+back+'回线';
      const stage=monster.phase==='wake'?name+'水迹 · '+seconds+' 秒后追击 · ':name+'追击 · 相距 '+Math.round(distance(s.point,monster.point))+' 单位 · ';
      report(stage+run+'，或'+retreat,name+' · '+note+'也可'+retreat+'、'+windCue+'或开快帆。');
      if(w.progress.aids.includes('aboutFace')&&!gearMotionBlock(s,'aboutFace')&&!gearCooldownSeconds(s,'aboutFace')&&Math.cos(wind.bearing-s.heading)<-.707)
        details.push('船头背向下风 · 可用 R 掉头');
    }
  }
  const approach=nearbyPassage(w);
  let dangerous=false;
  if(approach){
    const permit=dangerousSeaClearance(w.progress,approach.mouth.to);
    if(permit){
      const lethal=s.hp<=hazardousEntryDamage;
      const state=permit.cleared?'已获许可':'入境船体 −'+hazardousEntryDamage+(lethal?'，将沉没':'');
      const recommended=recommendedHold(approach.mouth.to);
      const risky=shipLimit(w,'supplies')<recommended;
      const budget=entryBudget(w,approach.mouth.to);
      const caution=risky?' · 无法穿越，建议补给舱 '+recommended+' 点':
        budget?.impossible?' · 余粮不足，无法穿越':
        budget&&budget.remaining<=0?' · 常速直穿预计差 '+(1-budget.remaining)+' 点':'';
      report(approach.name+' · '+state+caution,hazardousPassageWarning(w,approach.mouth.to));
      dangerous=!!caution||!permit.cleared;
    }
    const risk=stormPassageRisk(w,approach.mouth);
    if(risk){
      const ballast=ready('ballast');
      report('峡口暴雨 · 遇浪风险 '+risk+'%',stormPassageWarning(w,approach)+(ballast?' 临过峡时用'+ballast+'。':''));
      dangerous=true;
    }
  }
  const breaker=ready('breaker'),reefGap=sightedHarborReef(w),reef=breaker?breakableReef(w):undefined;
  if(reefGap!==undefined){
    const hazard='封港礁 · 向'+compassName(bearingDegrees(s.point,harborReef.point))+' '+Math.round(reefGap)+' 单位';
    const wait=s.loadout.includes('breaker')&&gearCooldownSeconds(s,'breaker');
    let advice:string;
    if(reef?.id===harborReef.id)advice='现在可用'+breaker+'清出进港水道。';
    else if(breaker)advice='船头朝向礁区，驶近至 '+harborReef.range+' 单位内可破礁。';
    else if(wait)advice='锤鲨破礁锤冷却中，'+wait+' 秒后可用。';
    else advice=breakerCourse(w)?.hint??'需装锤鲨破礁锤，交付第 15 章可领取。';
    report(hazard,hazard+'。'+advice);
  }else if(reef&&distance(s.point,reef.point)<=sight){
    if(s.inventory.breaker===1&&needsHarborBreaker(w.progress)){
      const name=reef.id.includes('/')?reef.name:reef.id;
      report('普通暗礁 · 建议留锤','前方是'+name+'。仅剩 1 把锤鲨破礁锤，建议留给浪齿埠的封港礁。');
    }else report('前方有暗礁','前方有暗礁 · 可用'+breaker);
  }
  if(s.fog)report('处于'+s.fog+'雾带','已进入'+s.fog+'雾带。驶离后再次入雾会受伤，点亮对应航标可驱散浓雾。');
  if(offCourse)report('偏航 · 补给 ×2','偏航时补给消耗翻倍。驶回航道，等左上耗量显示「沿线」即可恢复。');
  if(unlit){
    const anchor=ready('windlass'),ray=ready('ray'),chargeRequired=needsBeaconCharge(w,unlit.id);
    if(unlit.id===reefBeacon&&!s.shield)details.push('双帆灯浮台搁礁 · 展开护板后可贴礁校灯。南帆港或浮标站可补领。');
    if(chargeRequired&&!ray)details.push('帆羽灯需电鳐蓄能。弦月渡或弦沙岛可整备，电鳐用尽时可补领。');
    if(s.anchorUntil<=v.ms&&anchor&&wind.speed>=11)details.push('发信时船会随风漂移 · 可用'+anchor+'稳船');
    if(!chargeRequired&&!s.charge&&ray)details.push('可用'+ray+'放宽下一次发信的绿区');
  }
  const patch=ready('patchHull');
  if(patch&&!v.patchedHull&&s.supplies>=2&&shipLimit(w,'hull')-s.hp>=3)details.push('船体受损 · 可用'+patch);
  const calm=ready('calmSeas');
  if(calm&&wind.calmSpeed===undefined&&wind.speed>wind.clearSpeed&&Math.cos(wind.bearing-s.heading)<-.5)
    details.push('强逆风受阻 · 可用'+calm);

  const waves=headSea(s);
  const waveReport=waves?'逆浪每前进 '+waves.units+' 单位或横移 '+crossSeaUnits+' 单位多耗 1 点。'+
    '出浪按当前航迹估算，停船或折返时按常速直穿。返程按常速直达'+waves.mouth.id+'航口，不含过峡和回港。'+
    '掉头提示预留 1 秒转向和 1 点补给，强风或绕路请提早返航。':'';
  return {
    summary:status.join(' · ')||(details.length?'装备建议':''),
    warning:status.length>0,
    report:[...details,waveReport].filter(Boolean).join('\n'),
    time:action?(Math.max(.1,Math.ceil(remaining/100)/10)).toFixed(1)+' 秒后落弹，':'',
    action,
    critical:!!action||monster?.phase==='chase'||dangerous,
    busy:!!monster||!!shot||incoming||!!pursuers.length,
  };
}

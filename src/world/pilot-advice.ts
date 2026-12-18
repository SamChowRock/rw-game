import { gear, isAid, type Gear } from '../game/campaign.ts';
import { distance, isShipwright, regions, village } from './atlas.ts';
import { missionFor, waveBonus } from './wave-trial.ts';
import { daylight } from './daylight.ts';
import { sailingForecast } from './forecast.ts';
import { activeReport, inletReady, inletSignal, localReport } from './inlet-rescue.ts';
import { activeSeaMonster, monsterSpecies } from './sea-monster.ts';
import { atShipyard } from './harbor.ts';
import { bearingDegrees, compassName, destinationBearing, gearEffects, mailCourse, placeName } from './labels.ts';
import { breakerCourse } from './outer-chapters.ts';
import { passageSpare } from './passage-gear.ts';
import { lowSupplies, mailDeliveryBonus, passageCatalog, passageCue, passageDetail } from './passage-events.ts';
import { driftwoodPositions } from './driftwood.ts';
import { featuredQuest } from './quest-journal.ts';
import { questJournal } from './quests.ts';
import { gearCooldownSeconds, patchPlan, shipwrightRepair, waterBagGain } from './sailing.ts';
import { chartShowsPlace } from './survey.ts';
import { shipLimit } from './ship-upgrades.ts';
import type { Point, World } from './types.ts';

export const pilotQuestions=['我现在该去哪？','当前任务怎么完成？','我的船需要什么装备？','附近有什么值得探索的地方？'] as const;

function waterBagAdvice(w:World){
  const s=w.ship,slot=s.loadout.indexOf('waterBag');
  if(s.phase!=='sailing'||s.supplies>lowSupplies||slot<0||!s.inventory.waterBag||gearCooldownSeconds(s,'waterBag'))return '';
  const gain=waterBagGain(w);
  return gain?'按 Shift+'+(slot+1)+' 使用集雨水囊，当前可补 '+gain+' 点。':'';
}

function course(w:World){
  const s=w.ship;
  if(s.phase==='lost')return '救援船已到。点「返回'+s.lastPort+'」可回港修船、补满补给。';
  const task=featuredQuest(questJournal(w),s);
  if(s.phase==='port'&&(task?.canClaim||task?.id==='main-first'&&task.canAccept))
    return '就在'+s.lastPort+'办。打开港务所，'+(task.canClaim?'交付「'+task.title+'」并领奖。':'先领取「'+task.title+'」。');
  const trial=s.waveTrial,m=missionFor(trial?.sea);
  if(trial&&m){
    const bonus=waveBonus(w.progress,m.sea,trial.depth);
    if(trial.stage==='return')return '已带回 '+trial.depth+' 单位的测浪记录。回'+m.port+'自动交付，可领 '+bonus+' 金币。';
    if(trial.stage==='sampling')return (bonus?'已测 '+trial.depth+' 单位。':'逆浪试航，过紫白线会自动取样。')+
      '从'+m.gate+'原口折返，回'+m.port+'交付。直穿只算通航。请给掉头和回港留足补给。';
    if(!s.voyage.headSea&&s.supplies>lowSupplies)return '逆浪试航从'+m.port+'出发，沿白线经'+m.gate+'进'+m.sea+'。'+m.tip+'测到紫白线后掉头，回原港交记录。';
  }
  if(s.voyage.headSea)return '逆浪中无法补给，横移也会耗粮。沿航道直穿，余粮不足时掉头，顺浪退回'+s.voyage.headSea+'航口。';
  if(s.supplies<=lowSupplies&&!atShipyard(w))return '还剩 '+s.supplies+' 点补给。'+
    (waterBagAdvice(w)||'先按 M 查已发现的港口，回港补满。路上可用 F 打捞白带补给桶。');
  const destination=destinationBearing(w.progress,s);
  if(destination)return '你在海图上追踪的目的地是「'+destination+'」。按 M 可以查看或更换标记。';
  if(s.region===village&&!w.progress.tutorial)return '沿西湾主航线向东驶入引航港，抵港后就能交第一章。湾口灯在途中，有守灯人在船上时可以顺路送他回灯台。';
  if(task)return (task.nextStop?'下一站是'+task.nextStop+'。':'')+task.hint;
  return '你正位于'+s.region+'。在海图上选一处已测地标设为目的地，可以从船况栏查看方位。';
}

function fitting(w:World){
  const s=w.ship;
  const forecast=sailingForecast(w);
  let want=forecast.items[0];
  if(s.hp<=shipLimit(w,'hull')/2&&w.progress.aids.includes('patchHull')&&s.phase!=='port')want='patchHull';
  else if(s.pirates.some(p=>p.phase==='chase')&&s.inventory.sailfish)want='sailfish';
  const slot=s.loadout.indexOf(want);
  const fitted=s.loadout.map((id,i)=>'槽'+(i+1)+'：'+(id?gear[id].name:'空')).join('，');
  if(want==='breaker'){
    const course=breakerCourse(w);
    if(course)return fitted+'。'+course.hint;
  }
  if(want==='patchHull'){
    const plan=patchPlan(w);
    if(!plan.cost)return fitted+'。'+plan.reason+waterBagAdvice(w);
    if(slot>=0)return fitted+'。航行时按 Shift+'+(slot+1)+' 补漏，可修复 '+plan.cost+' 点船体，还剩 '+plan.supplies+' 点补给。按 B 可调整修复上限，每航次限一次。';
  }
  const name=gear[want].name;
  const detail=want===forecast.items[0]?forecast.advice+'建议带'+forecast.gear.join('、')+'。':'';
  let how=slot>=0?'已经装好'+name+'，航行时按 Shift+'+(slot+1)+' 发动。':
    atShipyard(w)?'现在可以按 B，在装备槽中选择'+name+'。':'下次靠港或登友岛后，按 B 装配'+name+'。';
  if(passageSpare(w)===want)how='本处可以补领'+name+'。按 B 打开背包，点「补领'+name+'」后选一个装备槽。';
  else if(want==='turtle'&&slot<0&&!s.inventory.turtle)how=w.progress.quests['main-first']==='claimed'?'背包里已没有护板。双帆灯还暗着时，可到南帆港或浮标站补领。':'背包里已没有护板。交付「湾口试航」可得一件。';
  else if(want==='breaker'&&!s.inventory.breaker)how='封港礁需要破礁锤。完成第十五章后，可在珊瑚港或鹰嘴渡补领。';
  else if(want==='ray'&&!s.inventory.ray)how='帆羽灯首次点亮需要蓄能。完成第二十章后，可在弦月渡或弦沙岛补领电鳐蓄能灯。';
  else if(isAid(want)&&!w.progress.aids.includes(want))how=gear[want].unlock;
  else if(!isAid(want)&&!s.inventory[want])how='还没有'+name+'，靠港或登上友岛后可查看商店。';
  return fitted+'。'+detail+how+gearEffects[want];
}

function explorationTip(w:World){
  const s=w.ship;
  const monster=activeSeaMonster(s);
  if(s.phase==='sailing'&&monster){
    const {name,note}=monsterSpecies[monster.kind];
    return name+'就在船边。'+note;
  }
  const job=s.inlet,report=activeReport(w);
  if(job&&report){
    if(job.aboard)return report.person+'已上船。'+report.reply+'送到灯塔、友岛或正式港交接。';
    if(report.region!==s.region)return '搜救「'+report.title+'」还在等你，回到'+report.region+'按 M 看浮标。';
    if(inletSignal(w)?.kind==='survivor'){
      const approach=s.aboard>=shipLimit(w,'berths')?'先交接乘客，留一个空舱。':
        inletReady(w)?'现在按 E 就能接人。':'靠到 45 单位内按 E 接人。';
      return '看到'+report.person+'了！'+approach;
    }
    return (report.marks[(job.trail??0)-1]?.clue??report.notice)+'岛岸会挡住求救信号。';
  }
  const local=localReport(w);
  if(local)return '这里有一份搜救通报「'+local.title+'」。按 J 打开「航线与任务」，接下后按 M 找蓝白浮标。';
  if(daylight(w).night)return '夜里出航按 L 切换船灯。亮灯找人，熄灯偏航时留意鲸歌。';
  return '';
}

function nearby(w:World){
  const s=w.ship,r=regions[s.region];
  const direction=(to:Point)=>compassName(bearingDegrees(s.point,to))+'方约 '+Math.round(distance(s.point,to))+' 单位';
  const cue=passageCue(w);
  if(cue){
    const {event}=cue,item=passageCatalog[event.kind];
    const near=event.drift?driftwoodPositions(event.point,event.drift,s.voyage.ms)
      .sort((a,b)=>distance(a,s.point)-distance(b,s.point))[0]:event.point;
    const where=event.net?.hit?'船底挂网了。':direction(near)+'处是'+(event.net?'网的中段':item.name)+'。';
    return where+passageDetail(w,event)+(cue.ready?'现在按 F 就能互动。':'');
  }
  const places=r.places.filter(p=>p.id!==s.berth&&chartShowsPlace(w.progress,r.id,p)&&['beacon','raft','island','exit','port'].includes(p.kind))
    .sort((a,b)=>distance(a.point,s.point)-distance(b.point,s.point)).slice(0,2);
  if(!places.length)return s.region+'的海图上还没有其他可指引的地标。沿主航线探索，附近的港口、救生圈与航标会陆续记上海图。';
  return places.map(p=>{
    const where=direction(p.point)+'是'+placeName(p,r,w.progress);
    if(isShipwright(p)){
      const repair=shipwrightRepair(w);
      return where+(repair?'，救起能修复 '+repair+' 点船体':'，目前船体完好')+'。接人后补给会消耗得更快。';
    }
    const hint=p.kind==='beacon'?(w.progress.lights[p.id]?'，灯已点亮':'，灯还暗着'):
      p.kind==='raft'?'，靠近可救人':p.kind==='island'?'，靠泊后按 E 登岛':'';
    return where+hint+'。';
  }).join('\n');
}

export function pilotAnswer(w:World,index:number){
  if(index===0){
    const mail=mailCourse(w);
    const bonus=mailDeliveryBonus;
    return course(w)+(mail?'\n'+mail+'。下一座正式港靠对地方，另得 '+bonus.coins+' 金币和 '+bonus.score+' 分。先去其他港也能免费转送。':'');
  }
  if(index===2)return fitting(w);
  if(index===3)return [explorationTip(w),nearby(w)].filter(Boolean).join('\n');
  const q=featuredQuest(questJournal(w),w.ship);
  if(!q)return '本局的任务都已经交付。打开航海笔记可以回看沿途见闻。';
  const prep=q.preparation?.text??'';
  if(q.canAccept)return '「'+q.title+'」现在可以领取。打开任务卡接单。'+q.goal+prep;
  return '「'+q.title+'」'+q.progress+'。'+prep+(q.canClaim?'在这里点「交付并领奖」。':q.hint)+(q.id==='main-first'&&!w.progress.tutorial?'首章只需驶入引航港。':'')+
    (q.outposts?'\n'+q.outposts.briefing+q.outposts.advice:'');
}

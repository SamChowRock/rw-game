import { aids, worldGearTuning, worldItems, type Gear, type Skill } from '../game/campaign.ts';
import { destinationRoute, nextKnownExit, oceanLights, oceanRegions, worldCoverage, type RouteLeg } from './survey.ts';
import { supplyProjection } from './logbook.ts';
import { distance, portLocation, village } from './atlas.ts';
import { hazardousEntryDamage } from './hazardous-seas.ts';
import { dangerousSeaClearance } from './outer-chapters.ts';
import { fastSail, recommendedHold } from './ship-upgrades.ts';
import type { Place, Point, Progress, Region, Ship, World } from './types.ts';

export const seals:Record<Skill,[string,string]>={
  breaker:['同舟共济','在一次交接中送下至少两名乘客。'],
  sailfish:['五星连珠','一次航次驶近五座不同的已亮海峡航标。'],
  turtle:['补过的船板','触礁后在友岛付费修船，再抵港。'],
  dolphin:['空海归航','交接至少两人，零触礁抵港。'],
  windlass:['双峡引航','穿过两条不同的已亮海峡，零触礁抵港。'],
  ray:['雾中余辉','在两座不同的已亮航标交接乘客。'],
  flyingfish:['脱离黑帆','驶离黑帆泊地超过 725 单位，让至少一艘追船在撞到邮船前返航。'],
  net:['浪间避炮','驶出岸炮锁定的落点。'],
};
export const sealHints:Partial<Record<Skill,string>>={
  sailfish:'看看一趟航程能串起多少座亮灯。',
  turtle:'带伤航行时，船匠或许能帮你。',
  dolphin:'让乘客安全上岸，也照看好自己的船底。',
  windlass:'去另一条亮灯的海峡，沿途小心暗礁。',
  ray:'几位守灯人都在等下一批乘客。',
};
export const gearEffects:Record<Gear,string>={
  waterBag:worldItems.waterBag.effect,
  breaker:'清除前方一片已点灯测绘或刚探出的暗礁，本航次有效。可永久清开浪齿埠入口的封港礁。',
  sailfish:'每槽最多装三面，每次消耗一面。发动后 '+fastSail.duration/1000+' 秒内，推进速度上限升为本船常速的 '+fastSail.multiplier+' 倍。持续掌舵或保持巡航会逐渐加速，从静止约需 2 秒加满。手动航行时松舵会减速。',
  turtle:'展开护板，抵挡下一次岸炮、海盗炮击或触礁的伤害。双帆灯首次校灯时要靠它护住船底。',
  dolphin:'看到橙色救生圈后吹哨，再按 E 接起视野内最近的一人。岛后搜救需要靠近接人。',
  ray:'下一盏暗灯的发信绿区两侧各加 '+worldGearTuning.signalWindowBonus/1000+' 秒，点亮时额外获得 150 分。帆羽灯首次点亮需要蓄能。',
  windlass:'抵消风力 '+worldGearTuning.windlassDuration/1000+' 秒。海流和惯性仍会带动船，掌舵可转向和加速。',
  flyingfish:'沿船头发射鱼群，每轮三尾，每次命中削减海盗船一点耐久。一舱共三轮，轮间装填 8 秒。',
  net:'在船位放下浮标，最多停留 7 秒。最先触网的一艘海盗船会暂时停航停火，浮标随即消失。',
  cruise:'靠近航线时发动，邮船会顺着船头接入航线，自动通过弯道和岔口。已选目的地且航路已测通时会驶向标记。手动掌舵可随时接管。',
  survey:aids.survey.effect+'。先报新港口或航标的方位和距离，其次看前方的遇险者和友岛。没有新地标时报告测绘进度。',
  bearing:'沿青色箭头找已发现的航标，按当前航迹估算进圈时间，偏航或远离时提醒修正。跨区需两端小地图和已走过的航路。按 J 换目标，指引持续 5 秒。',
  aboutFace:aids.aboutFace.effect,
  seaBrake:aids.seaBrake.effect,
  grapple:aids.grapple.effect,
  patchHull:aids.patchHull.effect,
  rescueBoat:aids.rescueBoat.effect,
  soundReefs:aids.soundReefs.effect,
  ballast:aids.ballast.effect,
  calmSeas:aids.calmSeas.effect,
};
export function counts(p:Progress){
  const {seas,lights}=worldCoverage(p);
  return '通航海区 '+seas+'/'+oceanRegions.length+'　航标 '+lights+'/'+oceanLights.length;
}
export function sailingTime(seconds:number){
  const rounded=Math.round(seconds),minutes=Math.floor(rounded/60),remainder=rounded%60;
  if(!minutes)return remainder+' 秒';
  return minutes+(remainder?' 分 '+remainder+' 秒':' 分钟');
}
export function routeProjection(w:World,legs:RouteLeg[]){
  const segments=legs.map(({port,seconds,waveCost},i)=>{
    const budget=supplyProjection(w,seconds,i>0,waveCost);
    return {port,shortage:budget.shortage,text:sailingTime(seconds)+' · '+budget.text};
  });
  const first=segments[0],short=segments.findIndex(leg=>leg.shortage);
  const stop=first.port?'先停'+first.port+'，补满后再启航':'';
  const hud=(stop?stop+'\n':'')+'常速约 '+first.text+(short>0?' · 第 '+(short+1)+' 段缺粮':'');
  return {segments,shortage:short>=0,stop,hud};
}
export function placeName(p:Place,r:Region,progress:Progress){
  if(p.kind==='exit'){
    const e=r.exits.find(e=>'航口/'+e.id===p.id);
    if(r.id===village&&progress.quests?.['main-first']!=='claimed')return '外海未开放 · 交付「湾口试航」';
    if(!e)return '通往未测海域';
    const permit=dangerousSeaClearance(progress,e.to);
    const destination=progress.visited.includes(e.to)?e.to:permit?'未测险海':'未测海域';
    const notice=permit?' · 建议补给舱 '+recommendedHold(e.to)+' 点'+(permit.cleared?' · 已获通行许可':' · 无证入境船体 −'+hazardousEntryDamage):'';
    return '通往'+destination+notice;
  }
  return p.name+(p.services?.includes('repair')?' 🔧 修船':'');
}
export const compassDegrees=(radians:number)=>(Math.round(radians*180/Math.PI)+450)%360;
const directions=['北','东北','东','东南','南','西南','西','西北'];
export const compassName=(degrees:number)=>directions[Math.round(degrees/45)%8];
export const bearingDegrees=(from:Point,to:Point)=>compassDegrees(Math.atan2(to[1]-from[1],to[0]-from[0]));
export function mailCourse(w:World){
  const s=w.ship,port=s.voyage.mailPort;
  if(!port)return '';
  const {region,place}=portLocation(port);
  const route=destinationRoute(w.progress,s);
  const addressed=route?.marker.region===region&&distance(route.marker.point,place.point)<1e-6;
  const exit=addressed?route.exit:nextKnownExit(w.progress,s.region,region);
  const target=exit??(region===s.region?place:null);
  const address='邮袋 → '+port;
  if(!target)return address+'（'+region+'）';
  const degrees=bearingDegrees(s.point,target.point);
  const leg=exit?'先到'+exit.id+'航口 · ':'';
  return address+' · '+leg+compassName(degrees)+' '+degrees+'° · '+Math.round(distance(s.point,target.point))+' 单位';
}
export function destinationBearing(p:Progress,ship:Ship):string;
export function destinationBearing(p:Progress,from:string,point:Point):string;
export function destinationBearing(p:Progress,ship:Ship|string,origin?:Point){
  const here=typeof ship==='string'?{region:ship,point:origin!}:ship;
  const route=destinationRoute(p,here);
  if(!route)return '';
  const {marker:m,exit,status,direction:to}=route;
  if(status==='arrived')return '⚑ '+m.label+' · 已抵达';
  if(status==='clearing')return '⚑ '+m.label+' · 请先清开封港礁';
  const label=m.label+(status==='approach'?' · 封港礁前暂停':'');
  if(!to)return label+' · 航路尚未测通';
  const deg=bearingDegrees(here.point,to);
  return '⚑ '+label+' · '+compassName(deg)+' '+String(deg).padStart(3,'0')+'°'+(exit?'（'+exit.id+'航口）':'');
}

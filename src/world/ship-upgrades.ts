import { headSeaDepth, unitsPerSupply } from './head-seas.ts';
import { worldGearTuning } from '../game/campaign.ts';
import { baseSpeed, regions, village } from './atlas.ts';
import type { Progress, Voyage, World } from './types.ts';

export const fastSail={multiplier:3,duration:4000,portStock:2} as const;

export const upgradeTracks = {
  hull: { name:'船体', unit:'点', limits:[12,16,20] },
  supplies: { name:'补给', unit:'点', limits:[36,60,90,120] },
  berths: { name:'救援舱', unit:'人', limits:[2,3,4] },
  gear: { name:'技能携带', unit:'槽', limits:[2,3] },
  speed: { name:'船速', unit:'单位/秒', limits:[baseSpeed,36,42,45] },
} as const;
export type UpgradeTrack = keyof typeof upgradeTracks;
const page=(sea:string,quest:string)=>({sea,quest});
export const blueprints = {
  bracing:{name:'船腹斜撑',track:'hull',pages:[
    page(village,'main-first'),page('潮门湾','side-qingfan'),page('北汊水道','side-shanmu'),
  ]},
  frames:{name:'杉木肋骨',track:'hull',pages:[
    page('松门峡','route-north'),page('鸣钟群岛','side-tongding'),page('断桅群礁','side-lansheng'),
  ]},
  dryLocker:{name:'防潮粮柜',track:'supplies',pages:[
    page('潮门湾','side-qingfan'),page('北汊水道','main-inner'),page('浮标群岛','side-bailu'),
  ]},
  waterRack:{name:'淡水桶架',track:'supplies',pages:[
    page('冰镜湾','route-north'),page('长礁海','route-east'),page('红树水巷','route-south'),
  ]},
  deepHold:{name:'远航储粮架',track:'supplies',pages:[
    page('白夜海','main-four'),page('鲸脊海沟','route-east'),page('月牙环礁','side-xiansha'),page('远星洋','main-far'),
  ]},
  foldingBunk:{name:'折叠救援铺',track:'berths',pages:[
    page('北汊水道','side-shanmu'),page('暮色浅滩','side-shuangwei'),page('珍珠浅湾','route-south'),
  ]},
  deckSeat:{name:'甲板救援座',track:'berths',pages:[
    page('鸣钟群岛','side-tongding'),page('风剪海峡','side-xiansha'),page('远星洋','main-world'),
  ]},
  instrumentRack:{name:'领航仪架',track:'gear',pages:[
    page('浮标群岛','side-bailu'),page('冰镜湾','route-north'),page('断桅群礁','side-lansheng'),page('风剪海峡','main-four'),
  ]},
  lightRigging:{name:'轻帆索具',track:'speed',pages:[
    page('潮门湾','main-first'),page('浮标群岛','main-inner'),page('暮色浅滩','side-shuangwei'),
  ]},
  oceanSails:{name:'远洋翼帆',track:'speed',pages:[
    page('冰镜湾','route-north'),page('鲸脊海沟','route-east'),page('珍珠浅湾','route-south'),page('远星洋','main-far'),
  ]},
  stormRig:{name:'风暴桅索',track:'speed',pages:[
    page('白夜海','route-north'),page('断桅群礁','side-lansheng'),page('风剪海峡','main-four'),page('远星洋','main-world'),
  ]},
} as const satisfies Record<string,{name:string;track:UpgradeTrack;pages:readonly {sea:string;quest:string}[]}>;
export type Blueprint = keyof typeof blueprints;
export const blueprintIds = Object.keys(blueprints) as Blueprint[];
const speedBlueprints=blueprintIds.filter(id=>blueprints[id].track==='speed');
const allPages=blueprintIds.flatMap(id=>blueprints[id].pages.map(p=>({...p,id})));
export const pagesForQuest=(quest:string)=>allPages.filter(p=>p.quest===quest);
export const isBlueprint=(id:unknown):id is Blueprint=>typeof id==='string'&&Object.hasOwn(blueprints,id);
export const shipSlots=[0,1,2] as const;
export type ShipSlot=typeof shipSlots[number];
export const slotNames=['槽一','槽二','槽三'] as const;
const shiftedDigitSymbols=['!','@','#'] as const;
export function slotForKey(key:string,shiftKey:boolean){
  if(!shiftKey)return;
  return shipSlots.find(slot=>{
    const digit=String(slot+1);
    return key==='Digit'+digit||key==='Numpad'+digit||key===digit||key===shiftedDigitSymbols[slot];
  });
}

// The original hold purchases are the first two fittings. Their cost and the
// paid tier rewind with the ship, while a completed blueprint belongs to the world.
const portFittings=[
  {id:'dryLocker',tier:1,price:6},
  {id:'waterRack',tier:2,price:9},
] as const;
export function hasFitting(w:World,id:Blueprint) {
  return w.progress.blueprints.includes(id)||portFittings.some(part=>part.id===id&&part.tier<=w.ship.tier);
}
export function hasCalledAtSea(w:World,sea:string) {
  return regions[sea].places.some(p=>p.kind==='port'&&w.progress.ports.includes(p.id));
}
export function supplyOffer(w:World) {
  const offer=portFittings.find(part=>!hasFitting(w,part.id));
  if(!offer)return;
  const missingSeas=blueprints[offer.id].pages.map(p=>p.sea).filter(sea=>!hasCalledAtSea(w,sea));
  return {...offer,missingSeas};
}
function upgradeLevel(w:World,track:UpgradeTrack) {
  return blueprintIds.filter(id=>blueprints[id].track===track&&hasFitting(w,id)).length;
}
export function cruisingSpeed(progress:Pick<Progress,'blueprints'>) {
  const level=speedBlueprints.reduce((total,id)=>total+Number(progress.blueprints.includes(id)),0);
  return upgradeTracks.speed.limits[level];
}
export function towingSpeed(rigSpeed:number,voyage?:Voyage){
  const rescueFactor=voyage?.towedSurvivor?1-worldGearTuning.towPenalty/100:1;
  return rigSpeed*rescueFactor*(voyage?.requests?.job?.kind==='tow' ? .8 : 1);
}
export function shipLimit(w:World,track:UpgradeTrack) {
  if(track==='speed')return cruisingSpeed(w.progress);
  return upgradeTracks[track].limits[upgradeLevel(w,track)];
}
// The recommendation follows from the actual crossing cost. Sailing never
// uses a ship's capacity to decide how much the waves consume.
export function recommendedHold(destination:string):number {
  const units=unitsPerSupply(destination);
  if(!units)return 0;
  return upgradeTracks.supplies.limits.find(n=>n>headSeaDepth/units)??0;
}
export function holdShortfall(w:World,destination:string):string {
  const required=recommendedHold(destination);
  if(!required)return '';
  const capacity=shipLimit(w,'supplies');
  if(capacity>=required)return '';
  const needsPlan=required===upgradeTracks.supplies.limits[3]&&!hasFitting(w,'deepHold');
  const advice=needsPlan?'可在「港口整备」查看「'+blueprints.deepHold.name+'」图页指南，补齐缺页。':
    '可到正式港的「港口整备」升级。';
  return '建议补给舱 '+required+' 点，当前 '+capacity+' 点。'+advice;
}
export function blueprintEffect(w:World,id:Blueprint) {
  const {track}=blueprints[id],{name,limits,unit}=upgradeTracks[track],level=upgradeLevel(w,track);
  const current=limits[level];
  return name+'上限 '+(hasFitting(w,id)?current+' '+unit+'，已安装':current+' → '+limits[level+1]+' '+unit);
}
export function syncFittings(w:World) {
  const s=w.ship;
  for(const id of blueprintIds)if(hasFitting(w,id))delete s.fragments[id];
  const slots=shipLimit(w,'gear');
  while(s.loadout.length<slots){s.loadout.push(null);s.slotReserves.push(0);s.rounds.push(0);}
}
function installBlueprint(w:World,id:Blueprint) {
  w.progress.blueprints.push(id);
  syncFittings(w);
  if(w.ship.phase==='port'){
    const track=blueprints[id].track;
    if(track==='hull')w.ship.hp=shipLimit(w,'hull');
    if(track==='supplies'){w.ship.supplies=shipLimit(w,'supplies');w.ship.used=0;}
  }
}
export function hasPage(w:World,id:Blueprint,sea:string) {
  return hasFitting(w,id)||!!w.ship.fragments[id]?.includes(sea);
}
export function localBlueprints(w:World,sea:string){
  return allPages.filter(p=>p.sea===sea&&!hasPage(w,p.id,sea)).map(p=>p.id);
}
export function collectFragment(w:World,id:Blueprint,sea=w.ship.region) {
  const plan=blueprints[id],s=w.ship;
  if(!plan.pages.some(p=>p.sea===sea)||hasPage(w,id,sea))return '';
  const pages=s.fragments[id]??=[];
  pages.push(sea);
  if(pages.length<plan.pages.length){
    return '取得「'+plan.name+'」'+sea+'图页（'+pages.length+'/'+plan.pages.length+'），按 B 查看。';
  }
  const effect=blueprintEffect(w,id);
  installBlueprint(w,id);
  return '集齐「'+plan.name+'」全部 '+plan.pages.length+' 页，'+effect+'。';
}

export function claimedQuestReward(p:Progress,id:string){
  return p.quests[id]==='claimed'||id==='main-world'&&p.originalWorldVictory==='claimed';
}
// Both facts are permanent. Replaying a checkpoint restores any guaranteed
// pages that were missing from its bag, even if the port call came first.
export function creditQuestPages(w:World) {
  const messages:string[]=[];
  for(const {id,sea,quest} of allPages){
    if(!claimedQuestReward(w.progress,quest)||hasPage(w,id,sea)||!hasCalledAtSea(w,sea))continue;
    messages.push(collectFragment(w,id,sea));
  }
  return messages;
}

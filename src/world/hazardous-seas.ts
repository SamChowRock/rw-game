import type { Difficulty } from '../game/game.ts';
import { entryBudget } from './wave-budget.ts';
import { dangerousSeaClearance } from './outer-chapters.ts';
import { holdShortfall } from './ship-upgrades.ts';
import type { World } from './types.ts';

type SeaHazard = {label:string; advice:string} & (
  | {kind:'battery'}
  | {kind:'pirates'; collision:Record<Difficulty,number>}
  | {kind:'reefs'|'storm'}
  | {kind:'wind-bands'; headings:readonly number[]}
);

export const hazardousSeas:Readonly<Partial<Record<string,SeaHazard>>>={
  裂冰峡:{
    kind:'battery',label:'重炮封峡',
    advice:'冰壁炮台连发六轮。首轮预判航向，红圈锁定后横切，再看下一轮。出港前可装龟甲护板挡一次炮击。',
  },
  黑帆海峡:{
    kind:'pirates',label:'黑帆夹击',collision:{easy:3,normal:4,hard:5},
    advice:'两艘黑帆船会夹击并开炮。驶出红圈，用快帆远离泊地、缠网拦一艘或用飞鱼回击。',
  },
  碎浪群礁:{
    kind:'reefs',label:'连环暗礁',
    advice:'先点亮附近航标，看清船道两侧的礁带，再从礁间水面通过。',
  },
  长雷洋:{
    kind:'storm',label:'常年暴雨',
    advice:'整片海常年暴雨。过峡前留意遇浪概率。避雷港外有六轮岸炮，红圈定住后转舵。',
  },
  回风海:{
    kind:'wind-bands',label:'交替强风',headings:[270,90,270,90],
    advice:'自西向东有四条风带，依次吹向西、东、西、东。当心风眼港外的双岬炮台，跨带时看罗盘和炮弹落点。',
  },
};

export const hazardousEntryDamage=12;

export function pirateCollisionDamage(sea:string,difficulty:Difficulty) {
  const hazard=hazardousSeas[sea];
  return hazard?.kind==='pirates'?hazard.collision[difficulty]:1;
}

export function waveSupplyWarning(w:World,destination:string){
  const budget=entryBudget(w,destination);
  if(!budget||budget.remaining>0)return '';
  if(budget.impossible)return '余粮不足，逆浪至少多耗 '+budget.minimum+' 点，无法穿越';
  return budget.estimate+'，约差 '+(1-budget.remaining)+' 点';
}

export function hazardousPassageWarning(w:World,destination:string){
  const permit=dangerousSeaClearance(w.progress,destination),hazard=hazardousSeas[destination];
  if(!permit||!hazard)return '';
  const name=w.progress.visited.includes(destination)?destination:'未测险海';
  const shortage=holdShortfall(w,destination);
  const lead=name+' · '+hazard.label+'。';
  const consequence=w.ship.hp<=hazardousEntryDamage?'，当前船体会沉没':'';
  const entry=permit.cleared?'已获通行许可，入境免扣船体。':
    '入境损失 '+hazardousEntryDamage+' 点船体'+consequence+'。主线第 '+permit.chapter+' 章开放后可免除。';
  const warning=waveSupplyWarning(w,destination);
  const caution=shortage?warning+'。'+shortage+'入境前会暂停，可选「进入试航」或返港整备。':
    warning?warning+'，建议先靠港补给。':'入口逆浪会额外消耗补给。';
  return lead+entry+caution;
}

import { dangerousSeaClearance } from './outer-chapters.ts';
import type { World } from './types.ts';

type SeaHazard = {label:string; advice:string} & (
  | {kind:'battery'; range:number; damage:number}
  | {kind:'pirates'|'reefs'|'storm'}
  | {kind:'wind-bands'; headings:readonly number[]}
);

export const hazardousSeas:Readonly<Partial<Record<string,SeaHazard>>>={
  裂冰峡:{
    kind:'battery',label:'重炮封峡',range:180,damage:4,
    advice:'绕开岸炮射界。红圈出现后立即横切，避开预判落点。',
  },
  黑帆海峡:{
    kind:'pirates',label:'黑帆夹击',
    advice:'泊地的两艘海盗船会从不同方向追来。可绕过泊地、开快帆脱身，或用飞鱼回击。',
  },
  碎浪群礁:{
    kind:'reefs',label:'连环暗礁',
    advice:'先点亮附近航标，看清船道两侧的礁带，再从礁间水面通过。',
  },
  长雷洋:{
    kind:'storm',label:'常年暴雨',
    advice:'整片海常年暴雨。过峡前点亮航标，留意航口的遇浪概率。',
  },
  回风海:{
    kind:'wind-bands',label:'交替强风',headings:[270,90,270,90],
    advice:'自西向东有四条风带，依次吹向西、东、西、东。跨带时跟着罗盘调整船头。',
  },
};

export const hazardousEntryDamage=12;

export function hazardousPassageWarning(w:World,destination:string){
  const permit=dangerousSeaClearance(w.progress,destination),hazard=hazardousSeas[destination];
  if(!permit||!hazard)return '';
  const name=w.progress.visited.includes(destination)?destination:'未测险海';
  const lead=name+' · '+hazard.label+'。';
  if(permit.cleared)return lead+'已获通行许可，入境免扣船体。';
  const consequence=w.ship.hp<=hazardousEntryDamage?'，当前船体会沉没':'';
  return lead+'入境损失 '+hazardousEntryDamage+' 点船体'+consequence+'。主线第 '+permit.chapter+' 章开放后可免除。';
}

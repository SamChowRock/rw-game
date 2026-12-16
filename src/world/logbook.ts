import type { Playtime, Progress, Trial, World } from './types.ts';

const duration=(value:unknown):value is number=>typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=Number.MAX_SAFE_INTEGER;

export function cleanPlaytime(raw:unknown):Playtime|undefined{
  const t=raw as Playtime|undefined;
  if(!t||!duration(t.totalMs)||!Array.isArray(t.chapters)||t.chapters.length>24||
    !t.chapters.every(ms=>duration(ms)&&ms<=t.totalMs))return;
  const result:Playtime={totalMs:t.totalMs,chapters:[...t.chapters]};
  if(t.partial===true)result.partial=true;
  if(duration(t.victoryMs)&&t.victoryMs<=t.totalMs)result.victoryMs=t.victoryMs;
  return result;
}

// This clock measures foreground play, including reading charts and working in port.
// Simulation time separately controls weather, supply consumption and cooldowns.
export function addPlaytime(w:World,ms:number,chapter:number){
  if(!duration(ms)||!ms||['setup','lost','paused','away'].includes(w.ship.phase))return;
  const t=w.progress.playtime??={totalMs:0,chapters:[],partial:true};
  t.totalMs+=ms;
  if(chapter>=0&&chapter<24){
    while(t.chapters.length<=chapter)t.chapters.push(0);
    t.chapters[chapter]+=ms;
  }
}
export function clockText(ms:number){
  const seconds=Math.floor(ms/1000),pad=(n:number)=>String(n).padStart(2,'0');
  return [Math.floor(seconds/3600),Math.floor(seconds/60)%60,seconds%60].map(pad).join(':');
}

export const supplyRate=(aboard:number,offCourse:boolean)=>(1+aboard*.5)*(offCourse?2:1);
export function supplyProjection(w:World,seconds:number){
  const s=w.ship;
  const crew=s.phase==='port'?s.voyage.requests?.ferry??0:s.aboard+Number(!!s.voyage.towedSurvivor);
  // Zero supplies loses the voyage before the harbor can receive the ship.
  const spent=seconds*supplyRate(crew,false)/10;
  const reserve=s.supplies-Math.floor(s.used+spent+1e-10);
  const text='预计耗粮 '+Number(spent.toFixed(1))+' 点 · '+(reserve>0?'余 '+reserve+' 点':'还差 '+(1-reserve)+' 点');
  return {text,shortage:reserve<=0};
}

export const trialRules={
  anchor:{name:'稳船点灯',hint:'定点抛锚期间点亮一座暗灯。'},
  sounding:{name:'辨礁领航',hint:'投锤探到暗礁，全航次零触礁抵港。'},
  storm:{name:'乘浪穿峡',hint:'在压舱过浪生效时穿过对应暴雨峡口。'},
} as const;
export const trialIds=Object.keys(trialRules) as Trial[];
function validTrials(raw:unknown){
  return trialIds.filter(id=>Array.isArray(raw)&&raw.includes(id));
}
function knownPlaces(p:Progress){
  return Object.values(p.charts).reduce((n,c)=>n+c.places.length,0);
}
export function startVoyageLog(w:World){
  const {ship:s,progress:p}=w;
  s.voyage.log={from:s.lastPort,distance:0,known:knownPlaces(p),rescued:0,coins:s.coins,trials:[]};
}
export function recordTrial(w:World,id:Trial){
  const log=w.ship.voyage.log;
  if(log&&!w.progress.trials?.includes(id)&&!log.trials.includes(id))log.trials.push(id);
}
export function completeVoyageLog(w:World){
  const {ship:s,progress:p}=w,log=s.voyage.log;
  if(!log)return '';
  log.trials=log.trials.filter(id=>!p.trials?.includes(id)&&(id!=='sounding'||s.voyage.groundings===0));
  if(log.trials.length){
    (p.trials??=[]).push(...log.trials);
    s.coins+=log.trials.length;
  }
  // Freeze deltas now. Later trading in this port does not change the receipt.
  log.coins=s.coins-log.coins;
  log.known=Math.max(0,knownPlaces(p)-log.known);
  return log.trials.length?'完成「'+log.trials.map(id=>trialRules[id].name).join('」「')+'」，获得 '+log.trials.length+' 金币。':'';
}

export function restoreLogbook(w:World){
  const {progress:p,ship:s}=w;
  const time=cleanPlaytime(p.playtime);
  if(time){
    if(!p.won)delete time.victoryMs;
    p.playtime=time;
  }else delete p.playtime;
  if(p.trials!==undefined)p.trials=validTrials(p.trials);
  const v=s.voyage,l=v.log;
  if(l){
    if(typeof l.from!=='string'||!p.ports.includes(l.from)||!duration(l.distance)||!Number.isSafeInteger(l.coins)||
      !duration(l.known)||!duration(l.rescued))delete v.log;
    else l.trials=validTrials(l.trials);
  }
  if(typeof v.detour!=='string'||v.detour.length>40)delete v.detour;
}

import { headSeaDepth, headSeaProgress } from './head-seas.ts';
import { regions } from './atlas.ts';
import { button, el, write } from './dom.ts';
import { dangerousSeaClearance } from './outer-chapters.ts';
import { gearCooldownSeconds } from './sailing.ts';
import { courseTo } from './sea-passengers.ts';
import { acceptWaveTrial, missionFor, returningToMouth, trialReturnEstimate, trialTarget, waveBonus, waveLines, waveMissions, wavePlan, type WaveMission } from './wave-trial.ts';
import type { World } from './types.ts';

type Act=(command:(w:World)=>unknown)=>void;
const deepest=waveLines.at(-1)!.depth;
const reserve=(n:number)=>n>0?'余 '+n+' 点':'差 '+(1-n)+' 点';
const known=(w:World,m:WaveMission)=>w.progress.waveRecords?.[m.sea]??0;
const license=(w:World,m:WaveMission)=>dangerousSeaClearance(w.progress,m.sea)!;

export function waveInstruction(w:World){
  const s=w.ship,job=s.waveTrial,m=missionFor(job?.sea);
  if(!m||!job)return '';
  const target=trialTarget(w),bonus=waveBonus(w.progress,job.sea,job.depth);
  if(job.stage==='return')return '已测 '+job.depth+' · 回'+m.port+'交付 +'+bonus+' 金币'+
    (target&&s.phase==='sailing'?'\n'+courseTo(s.point,target.point):'');
  if(job.stage==='outbound')return '逆浪试航 · 经'+m.gate+'进'+m.sea+
    (target&&s.phase==='sailing'?'\n航口在'+courseTo(s.point,target.point):'');
  const mouth=regions[s.region].exits.find(e=>e.id===m.gate)!;
  const depth=headSeaProgress(mouth,s.point);
  const next=waveLines.find(l=>l.depth>Math.max(known(w,m),job.depth));
  const retreat=returningToMouth(s,mouth.normal);
  const turn=gearCooldownSeconds(s,'aboutFace')||!w.progress.aids.includes('aboutFace')?'手动':'按 R ';
  const status=bonus?'已测 '+job.depth+' · '+(retreat?'原口返航':turn+'掉头返航')+' +'+bonus+' 金币':
    retreat?'未取新记录 · 原口返航':'逆浪试航 · 过线后'+turn+'掉头';
  const home=trialReturnEstimate(w,m);
  if(home.remaining<=2)return '试航 · 余粮紧张，立即返航'+(bonus?' · 已测 '+job.depth:'')+
    '\n'+m.gate+'在'+courseTo(s.point,mouth.point)+' · 回港约'+reserve(home.remaining);
  if(next&&target?.kind==='line'){
    const after=trialReturnEstimate(w,m,target.point);
    return status+'\n'+next.name+' '+next.depth+' · 还差 '+Math.ceil(next.depth-depth)+' 单位 · 测后回港约'+reserve(after.remaining);
  }
  return status+'\n'+m.gate+'在'+courseTo(s.point,mouth.point)+' · 回港约'+reserve(home.remaining);
}

function offer(m:WaveMission,act:Act){
  const root=document.createElement('article'),title=document.createElement('strong'),detail=document.createElement('p');
  const plan=document.createElement('div'),order=document.createElement('button');
  title.textContent=m.sea+' · '+m.gate;
  plan.className='wave-levels';
  const levels=waveLines.map(({name,depth})=>{
    const cell=document.createElement('div'),label=document.createElement('b'),reward=document.createElement('span'),food=document.createElement('small');
    label.textContent=name+' '+depth;
    cell.append(label,reward,food);plan.append(cell);
    return {cell,reward,food};
  });
  order.type='button';order.dataset.waveSea=m.sea;
  order.textContent='接下'+m.sea+'试航';
  order.onclick=()=>act(w=>acceptWaveTrial(w,m.sea));
  const heading=document.createElement('header');
  heading.append(title,order);
  root.append(heading,plan,detail);el('wave-offers').append(root);
  const entry=document.createElement('li');
  el('wave-entries').append(entry);
  return (w:World)=>{
    const s=w.ship,job=s.waveTrial,active=m.sea===job?.sea;
    const prior=known(w,m),done=prior===deepest,permit=license(w,m);
    const locked='交付第 '+(permit.chapter-1)+' 章取得许可';
    entry.textContent=m.sea+' · '+m.port+' → '+m.gate+'　'+(prior?'已测 '+prior:permit.cleared?'待试航':locked);
    root.hidden=job?!active:s.berth!==m.port;
    if(root.hidden)return;
    const atPort=s.phase==='port'&&s.berth===m.port;
    order.disabled=order.hidden=active||done||!permit.cleared||!atPort;
    plan.hidden=!permit.cleared;
    if(!permit.cleared){detail.textContent=locked+'。';return;}
    const budgets=atPort?wavePlan(w,m):undefined;
    levels.forEach(({cell,reward,food},i)=>{
      const line=waveLines[i],budget=budgets?.[i];
      const earned=prior>=line.depth,reached=(job?.depth??0)>=line.depth;
      cell.classList.toggle('wave-taken',reached||earned);
      reward.textContent=earned?'已交付':(reached?'已测 ':'')+'+'+waveBonus(w.progress,m.sea,line.depth)+' 金币';
      food.hidden=earned||!budget;
      if(budget){
        food.textContent=reserve(budget.remaining);
        food.classList.toggle('wave-short',budget.shortage||budget.remaining<=2);
      }
    });
    detail.textContent=done?'深测记录已交付，三档奖励已领齐。':
      job?.stage==='return'?'带回'+m.port+'后自动交付。':m.tip;
  };
}

export function createWaveTrialUI(act:Act,cancel:()=>void){
  const desk=el('wave-desk'),cue=button('wave-cue'),book=el('wave-book'),revoke=button('wave-cancel');
  const rows=waveMissions.map(m=>offer(m,act));
  revoke.onclick=cancel;
  cue.onclick=()=>{
    if(el('station-panel').hidden)button('station-toggle').click();
    if(el('pane-overview').hidden)button('station-overview').click();
    el('wave-title').focus({preventScroll:true});
    desk.scrollIntoView({block:'nearest'});
  };
  return (w:World)=>{
    const s=w.ship,job=s.waveTrial,port=s.phase==='port';
    const local=port?waveMissions.filter(m=>m.port===s.berth):[];
    const open=local.filter(m=>known(w,m)<deepest&&license(w,m).cleared);
    const show=!!job||local.length>0;
    desk.hidden=!show;
    cue.hidden=!job&&!open.length||!['sailing','port','ashore','moored'].includes(s.phase);
    const instruction=job?waveInstruction(w):'';
    if(!cue.hidden){
      write('wave-cue',instruction||'逆浪试航 · '+(open.length>1?open.length+' 份委托':open[0].sea)+'  ›');
      cue.classList.toggle('wave-ready',!!job?.depth);
      cue.classList.toggle('wave-short',job?.stage==='sampling'&&trialReturnEstimate(w,missionFor(job.sea)!).remaining<=2);
    }
    if(el('station-panel').hidden)return;
    book.hidden=!show&&!waveMissions.some(m=>license(w,m).cleared);
    if(book.hidden)return;
    const count=waveMissions.filter(m=>known(w,m)>0).length;
    const completed=waveMissions.filter(m=>known(w,m)===deepest).length;
    write('wave-total','测浪簿 · 已交付 '+count+'/'+waveMissions.length+'　深测 '+completed+'/'+waveMissions.length);
    for(const update of rows)update(w);
    if(!show)return;
    revoke.hidden=!job;
    write('wave-title',job?'逆浪试航 · 进行中':'逆浪试航');
    const brief=job?.stage==='return'?'':'过紫白线自动记录，按 R 从原口折返，回出发港领奖。直穿 '+headSeaDepth+' 单位只算通航。';
    const plan=port&&local.length&&job?.stage!=='return'?'按最深记录补差。余粮按常速沿白线往返估算，需给风浪和转向留余量。':'';
    write('wave-note',[instruction,brief,plan].filter(Boolean).join('\n'));
  };
}

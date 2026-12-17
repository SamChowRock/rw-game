import test from 'node:test';
import assert from 'node:assert/strict';
import { lossReview } from '../src/world/loss-review.ts';
import { pilotAnswer } from '../src/world/pilot-advice.ts';
import { waveInstruction } from '../src/world/wave-trial-ui.ts';
import { mainChapters, creditQuestRewards } from '../src/world/quests.ts';
import { portLocation, regions } from '../src/world/atlas.ts';
import { arrive, depart, lose, newWorld, recover } from '../src/world/harbor.ts';
import { cancelPassage, confirmPassage, pendingPassage, step } from '../src/world/sailing.ts';
import { hasSailed } from '../src/world/head-seas.ts';
import { loadWorld, saveWorld, loadCheckpoint, saveCheckpoint } from '../src/world/storage.ts';
import { acceptWaveTrial, cancelWaveTrial, trialTarget, wavePlan, waveMissions } from '../src/world/wave-trial.ts';
import type { World } from '../src/world/types.ts';

function home(port='霜桥港'){
  const w=newWorld('normal'),{region,place}=portLocation(port);
  Object.assign(w.ship,{region,berth:port,lastPort:port,point:[...place.point],seed:20});
  const p=w.progress;
  p.visited.push(region);p.ports.push(port);p.tutorial=true;
  p.quests['main-first']='claimed';p.quests['main-frost-bridge']='claimed';
  p.lights['裂冰灯']='lit';
  return w;
}
function mouth(w:World,id='裂冰灯'){
  const s=w.ship,e=regions[s.region].exits.find(x=>x.id===id)!;
  const [nx,ny]=e.normal,heading=Math.atan2(ny,nx);
  Object.assign(s,{point:[e.point[0]-.5*nx,e.point[1]-.5*ny],heading,helm:heading,speed:30,seed:20,anchorUntil:120000});
  delete s.voyage.velocity;
  step(w,50);
}
function start(w=home()){
  if(!w.ship.waveTrial)assert.ok(acceptWaveTrial(w,'裂冰峡'));
  else assert.equal(w.ship.waveTrial.stage,'outbound');
  assert.ok(depart(w));mouth(w);
  if(w.ship.phase==='paused')assert.ok(confirmPassage(w));
  assert.equal(w.ship.waveTrial?.stage,'sampling');
  return w;
}
function reach(w:World,depth:number){
  const s=w.ship;
  // Follow the ice route past the enemy island on the starboard side.
  Object.assign(s,{point:[1700-250*(depth+8)/940,1892-depth],speed:0,heading:-Math.PI/2,helm:null});
  delete s.voyage.velocity;
  step(w,10);
}
function dock(w:World){
  w.ship.point=[...portLocation('霜桥港').place.point];
  assert.ok(arrive(w,'霜桥港'));
}
function storage(){
  const data=new Map<string,string>();
  return {getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>data.set(k,v),
    removeItem:(k:string)=>data.delete(k),key:()=>null,clear:()=>data.clear(),length:0} as Storage;
}

test('试航限定出发港和许可，同港两份可选，接单不改变目标、测绘和通航',()=>{
  assert.equal(waveMissions.length,5);
  const w=home('燕尾渡'),before=structuredClone(w.progress);
  assert.equal(acceptWaveTrial(w,'裂冰峡'),false);
  assert.equal(acceptWaveTrial(w,'黑帆海峡'),false);
  assert.equal(acceptWaveTrial(w,'长雷洋'),false);
  assert.deepEqual(before,w.progress);
  w.progress.quests['main-swallow']='claimed';w.progress.quests['main-storm-signals']='claimed';
  const p=structuredClone(w.progress);
  assert.ok(acceptWaveTrial(w,'黑帆海峡'));
  assert.equal(trialTarget(w)?.label.includes('黑旗灯'),true);
  assert.equal(acceptWaveTrial(w,'长雷洋'),false);
  assert.ok(cancelWaveTrial(w));assert.ok(acceptWaveTrial(w,'长雷洋'));
  assert.equal(trialTarget(w)?.label.includes('雷鸣灯'),true);
  assert.deepEqual(w.progress,p);
  assert.ok(depart(w));assert.ok(cancelWaveTrial(w));
  assert.equal(acceptWaveTrial(w,'长雷洋'),false);
});

test('小舱保留原有入境确认，拒绝、未到第一线、刚到测线均不直接发钱或算通航',()=>{
  const w=home(),s=w.ship;
  assert.ok(acceptWaveTrial(w,'裂冰峡'));depart(w);mouth(w);
  assert.match(pendingPassage(w)!.detail,/测浪.*180.*回港.*余/);
  assert.equal(s.waveTrial?.stage,'outbound');
  assert.ok(cancelPassage(w));assert.equal(s.waveTrial?.stage,'outbound');
  mouth(w);assert.ok(confirmPassage(w));
  assert.deepEqual(trialTarget(w)?.point,[1650,1712]);
  reach(w,179.9);assert.equal(s.waveTrial?.depth,0);
  mouth(w);assert.equal(s.waveTrial?.stage,'outbound');
  mouth(w);assert.ok(confirmPassage(w));reach(w,180);
  assert.equal(s.waveTrial?.depth,180);
  assert.equal(trialTarget(w)?.level,2);
  assert.equal(s.coins,0);assert.equal(hasSailed(w.progress,'裂冰峡'),false);
  mouth(w);assert.equal(s.waveTrial?.stage,'return');assert.equal(trialTarget(w)?.kind,'port');
  assert.equal(s.coins,0);assert.equal(w.progress.waveRecords,undefined);
  dock(w);assert.equal(s.coins,2);assert.equal(s.voyage.log?.coins,2);
  assert.equal(w.progress.waveRecords?.['裂冰峡'],180);
  assert.equal(s.waveTrial,undefined);assert.equal(hasSailed(w.progress,'裂冰峡'),false);
});

test('按单次最深测线补差，重复浅测无奖，满档后不再接取',()=>{
  const w=home();
  for(const [depth,total] of [[180,2],[180,2],[360,4],[540,6]]){
    start(w);reach(w,depth);
    if(depth===540)assert.equal(trialTarget(w)?.kind,'return');
    mouth(w);dock(w);
    assert.equal(w.ship.coins,total);assert.equal(w.progress.waveRecords?.['裂冰峡'],depth);
  }
  assert.equal(acceptWaveTrial(w,'裂冰峡'),false);
  assert.equal(trialTarget(w),undefined);
});

test('转为直穿照常通航，另一航口、迷航救回和撤单不交测浪记录',()=>{
  const w=start(),s=w.ship;
  reach(w,540);reach(w,720);
  assert.ok(hasSailed(w.progress,'裂冰峡'));
  assert.equal(s.waveTrial?.stage,'outbound');assert.equal(s.waveTrial?.depth,0);
  mouth(w);dock(w);assert.equal(s.coins,0);
  assert.ok(cancelWaveTrial(w));start(w);reach(w,180);
  w.progress.lights['寒鸦灯']='lit';mouth(w,'寒鸦灯');
  assert.equal(s.waveTrial?.depth,0);
  lose(w,'迷航');recover(w);assert.equal(s.coins,0);
  assert.ok(cancelWaveTrial(w));start(w);reach(w,360);mouth(w);
  lose(w,'迷航');recover(w);
  assert.equal(s.waveTrial?.stage,'outbound');assert.equal(s.waveTrial?.depth,0);assert.equal(s.coins,0);
  assert.ok(cancelWaveTrial(w));assert.equal(s.waveTrial,undefined);
});

test('到线前提示测后回港余粮，掉头时不用等惯性消失就指向原航口',()=>{
  const w=start(),s=w.ship;
  assert.match(waveInstruction(w),/浅测 180.*测后.*余/s);
  assert.match(pilotAnswer(w,0),/试航.*裂冰灯/s);
  reach(w,180);
  assert.match(pilotAnswer(w,0),/已测 180.*霜桥港/s);
  assert.match(waveInstruction(w),/已测 180.*中测 360/s);
  s.heading=Math.PI/2;s.voyage.velocity=[0,-2];s.readyAt.aboutFace=s.voyage.ms+17000;
  assert.equal(trialTarget(w)?.kind,'return');
  assert.match(waveInstruction(w),/裂冰灯.*回港/);
  assert.doesNotMatch(waveInstruction(w),/中测|按 R/);
  mouth(w);
  assert.match(pilotAnswer(w,0),/霜桥港.*交付/);
});

test('回港口粮不足时提示立即折返，迷航复盘区分采样和交付',()=>{
  const w=start(),s=w.ship;
  reach(w,180);s.supplies=3;
  assert.match(waveInstruction(w),/立即返航/);
  assert.doesNotMatch(waveInstruction(w),/中测/);
  s.supplies=0;step(w,10);
  assert.equal(s.phase,'lost');
  assert.match(lossReview(w).tip,/试航.*回港/);
  recover(w);
  assert.equal(s.waveTrial?.stage,'outbound');
  assert.equal(s.waveTrial?.depth,0);
});

test('试航估粮含去回航时与单向顶浪，满载预算更紧，长雷洋浅测与深测分档',()=>{
  const w=home('燕尾渡'),task=waveMissions.find(m=>m.sea==='长雷洋')!;
  const levels=wavePlan(w,task);
  assert.deepEqual(levels.map(t=>t.depth),[180,360,540]);
  assert.ok(levels[0].cost>15&&levels[0].cost<36);
  assert.ok(levels[2].cost>45&&levels[2].shortage);
  w.ship.voyage.requests={ferry:2};
  assert.ok(wavePlan(w,task)[0].cost>levels[0].cost);
});

test('续玩保留已接委托，读回旧友岛不重发奖励，异常档不产生虚假深测',()=>{
  const store=storage(),w=home();
  for(const {id} of mainChapters.slice(0,7))w.progress.quests[id]='claimed';
  creditQuestRewards(w);w.ship.coins=0;
  assert.ok(acceptWaveTrial(w,'裂冰峡'));assert.ok(saveWorld(store,w));
  const next=loadWorld(store);
  assert.deepEqual(next.ship.waveTrial,w.ship.waveTrial);
  assert.ok(depart(next));
  const original=structuredClone(next.ship),region='潮门湾';
  next.progress.visited.push(region);
  const island=regions[region].places.find(p=>p.id==='青帆集')!;
  Object.assign(next.ship,{phase:'ashore',region,berth:island.id,point:[...island.point]});
  assert.ok(saveCheckpoint(store,next));
  next.ship=original;
  mouth(next);assert.ok(confirmPassage(next));reach(next,360);mouth(next);dock(next);
  assert.ok(saveWorld(store,next));
  const loaded=loadWorld(store);assert.equal(loaded.ship.coins,4);
  const old=loadCheckpoint(store,loaded)!;
  assert.equal(old.progress.waveRecords?.['裂冰峡'],360);assert.equal(old.ship.coins,4);
  loaded.progress.waveRecords={裂冰峡:400,未知:540};
  loaded.ship.waveTrial={sea:'裂冰峡',stage:'return',depth:540};
  store.setItem('fog-harbor-world-v1',JSON.stringify(loaded));
  const repaired=loadWorld(store);
  assert.equal(repaired.id,loaded.id);assert.equal(repaired.ship.coins,4);
  assert.equal(repaired.progress.waveRecords,undefined);assert.equal(repaired.ship.waveTrial,undefined);
});

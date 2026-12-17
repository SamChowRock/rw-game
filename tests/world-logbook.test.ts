import assert from 'node:assert/strict';
import test from 'node:test';
import { distance, portLocation, regions } from '../src/world/atlas.ts';
import { arrive, board, buySupplies, castOff, depart, fit, goAshore, lose, newWorld, recover } from '../src/world/harbor.ts';
import { chooseDetour, chooseItinerary, detourPlans, routePlans, trackedItinerary } from '../src/world/itineraries.ts';
import { addPlaytime, cleanPlaytime, clockText, supplyProjection } from '../src/world/logbook.ts';
import { optionalLights } from '../src/world/outer-chapters.ts';
import { cannonHit } from '../src/world/hull-damage.ts';
import { lossReview } from '../src/world/loss-review.ts';
import { mainChapters } from '../src/world/quests.ts';
import { cast, flash, moor, rescue, step } from '../src/world/sailing.ts';
import { handleRequest } from '../src/world/sea-requests.ts';
import { loadCheckpoint, loadWorld, saveCheckpoint, saveClock, saveWorld } from '../src/world/storage.ts';
import { observe, oceanLights, oceanRegions } from '../src/world/survey.ts';
import type { World } from '../src/world/types.ts';

function memory():Storage{
  const data=new Map<string,string>();
  return {get length(){return data.size;},key:i=>[...data.keys()][i]??null,clear:()=>data.clear(),
    getItem:k=>data.get(k)??null,setItem:(k,v)=>{data.set(k,v);},removeItem:k=>{data.delete(k);}};
}

function port(name='潮门港'){
  const w=newWorld('normal'),p=w.progress,{region,place}=portLocation(name);
  p.tutorial=true;
  p.quests['main-first']='claimed';
  p.visited.push(region);
  p.ports.push(name);
  w.ship.credited.push('quest/main-first');
  Object.assign(w.ship,{region,lastPort:name,berth:name,point:[...place.point],seed:2,coins:10});
  observe(p,region,place.point);
  return w;
}

function moveTo(w:World,id:string){
  const s=w.ship,place=regions[s.region].places.find(site=>site.id===id)!;
  s.point=[...place.point];s.latch=null;
}
function dock(w:World,id:string){
  moveTo(w,id);
  assert.ok(arrive(w,id));
}
function resume(w:World,store=memory()){
  assert.ok(saveWorld(store,w));
  const next=loadWorld(store);
  assert.equal(next.id,w.id);
  return next;
}

test('复盘分开统计载人航时与偏航加耗，旧存档没有明细时只从续玩开始记',()=>{
  const w=port(),s=w.ship;
  depart(w);
  Object.assign(s,{region:'鲸脊海沟',point:[4000,1500],seed:17,anchorUntil:120000,aboard:2,supplies:2});
  step(w,5500);
  assert.equal(s.phase,'lost');
  const review=lossReview(w);
  assert.match(review.food,/航时 1 点.*偏航 1 点/);
  assert.match(review.tip,/沿线|航道/);
  recover(w);depart(w);
  moveTo(w,'青帆集');moor(w);goAshore(w);
  delete s.voyage.log!.costs;
  const store=memory(),old=resume(w,store);
  assert.match(lossReview(old).food,/续玩/);
  s.voyage.log!.costs={...old.ship.voyage.log!.costs!,time:-9,off:3};
  assert.equal(lossReview(resume(w,store)).food,'续玩后 · 无消耗');
});

test('复盘只计护板没挡住的实际伤害，友岛读档续记，获救后清零',()=>{
  const w=port(),s=w.ship;
  depart(w);s.shield=true;
  cannonHit(s,6,'岸炮');
  cannonHit(s,3,'岸炮');
  moveTo(w,'青帆集');moor(w);goAshore(w);
  const next=resume(w);
  board(next);castOff(next);
  cannonHit(next.ship,15,'岸炮');
  lose(next,'岸炮命中');
  assert.match(lossReview(next).damage,/炮击 12 点/);
  assert.match(lossReview(next).tip,/红圈|护板/);
  recover(next);depart(next);
  assert.doesNotMatch(lossReview(next).damage,/炮击/);
});

test('按前台实际时间记录港内、海上和各章用时，暂停、离开和迷航不计时',()=>{
  const w=newWorld('easy'),s=w.ship;
  addPlaytime(w,6500,0);
  assert.ok(depart(w));
  addPlaytime(w,3750,0);
  assert.equal(s.voyage.ms,0,'查图或读任务可累计实际时间，不推进航行模拟');
  for(const phase of ['setup','paused','away','lost'] as const){
    s.phase=phase;
    addPlaytime(w,30000,1);
  }
  for(const phase of ['moored','ashore','port'] as const){
    s.phase=phase;
    addPlaytime(w,1250,1);
  }
  addPlaytime(w,500,-1);
  addPlaytime(w,Number.NaN,0);
  addPlaytime(w,-200,0);
  assert.deepEqual(w.progress.playtime,{totalMs:14500,chapters:[10250,3750]});
  assert.equal(clockText(18001999),'05:00:01');
});

test('旧档从更新后计时，独立时钟续存保留章节，损坏时间不影响原有存档',()=>{
  const old=port();
  delete old.progress.playtime;
  const store=memory(),w=resume(old,store);
  addPlaytime(w,4000,1);
  assert.deepEqual(w.progress.playtime,{partial:true,totalMs:4000,chapters:[0,4000]});
  assert.ok(saveWorld(store,w));
  w.ship.coins+=100;
  addPlaytime(w,750,1);
  assert.ok(saveClock(store,w));
  const next=loadWorld(store);
  assert.deepEqual(next.progress.playtime,{partial:true,totalMs:4750,chapters:[0,4750]});
  assert.equal(next.ship.coins,10);
  assert.equal(cleanPlaytime({totalMs:10,chapters:[11]}),undefined);
  assert.equal(cleanPlaytime({totalMs:10,chapters:[-1]}),undefined);
  assert.deepEqual(cleanPlaytime({totalMs:10,chapters:[10],victoryMs:11}),{totalMs:10,chapters:[10]});
  const damaged=port();
  damaged.progress.playtime={totalMs:-1,chapters:[]};
  const clean=resume(damaged);
  assert.equal(clean.progress.playtime,undefined);
  assert.equal(clean.ship.berth,'潮门港');
});

test('首次点亮全世界时冻结首胜用时，继续探索和存读档只增加累计时间',()=>{
  const w=port(),{progress:p,ship:s}=w;
  p.visited=[...new Set([...p.visited,...oceanRegions.map(r=>r.id)])];
  for(const id of oceanLights)if(id!=='北风灯')p.lights[id]='lit';
  assert.ok(depart(w));
  moveTo(w,'北风灯');
  s.voyage.ms=2000;
  addPlaytime(w,18000000,23);
  assert.ok(flash(w));
  assert.ok(p.won);
  assert.equal(p.playtime?.victoryMs,18000000);
  addPlaytime(w,4000,23);
  dock(w,'风口渡');
  const next=resume(w);
  assert.equal(next.progress.playtime?.victoryMs,18000000);
  assert.equal(next.progress.playtime?.totalMs,18004000);
  assert.equal(next.progress.playtime?.chapters[23],18004000);
});

test('航次统计实际行驶距离、两种救援、已测地标和净收入，登岛续玩后抵港结算一次',()=>{
  const w=port(),{ship:s,progress:p}=w;
  const places=()=>Object.values(p.charts).reduce((sum,c)=>sum+c.places.length,0);
  const known=places();
  assert.ok(depart(w));
  moveTo(w,'潮门湾/raft/2');
  const start=s.point;
  s.speed=30;s.helm=0;s.anchorUntil=1000;
  step(w,50);
  const sailed=distance(s.point,start);
  assert.ok(sailed>0);
  assert.equal(s.voyage.log!.distance,sailed);
  assert.ok(rescue(w));
  s.voyage.requests!.job={kind:'letter',point:[...s.point],center:[...s.point]};
  assert.ok(handleRequest(w));
  assert.equal(s.voyage.log!.rescued,2);
  moveTo(w,'青帆集');
  assert.ok(moor(w));assert.ok(goAshore(w));
  s.supplies-=6;
  assert.ok(buySupplies(w));
  assert.equal(s.coins,9);
  const store=memory(),next=resume(w,store);
  assert.deepEqual(next.ship.voyage.log,s.voyage.log);
  assert.ok(board(next));assert.ok(castOff(next));
  dock(next,'风口渡');
  const trip=next.ship.voyage.log!;
  const discovered=Object.values(next.progress.charts).reduce((sum,c)=>sum+c.places.length,0)-known;
  assert.ok(discovered>0);
  assert.deepEqual(trip,{from:'潮门港',rescued:2,distance:sailed,coins:1,known:discovered,trials:[]});
  assert.equal(next.ship.coins,11);
  next.ship.coins+=7;
  const settled=resume(next,store);
  assert.deepEqual(settled.ship.voyage.log,trip,'港内交易不会改写已结算的净收入');
  assert.ok(depart(settled));
  assert.equal(settled.ship.voyage.log?.from,'风口渡');
  assert.equal(settled.ship.voyage.log?.distance,0);
  assert.equal(settled.ship.voyage.log?.rescued,0);
});

test('稳船点灯只认抛锚期间的成功首亮，抵港发奖，同一局不重复',()=>{
  const w=port('北汊口'),{ship:s,progress:p}=w;
  p.aids.push('seaBrake');
  assert.ok(fit(w,0,'seaBrake'));
  for(const [index,lamp] of ['北风灯','松针灯'].entries()){
    assert.ok(depart(w));
    moveTo(w,lamp);
    assert.ok(cast(w,0));
    assert.equal(flash(w),false);
    assert.deepEqual(s.voyage.log?.trials,[]);
    s.voyage.ms=2000;
    assert.ok(flash(w));
    assert.deepEqual(s.voyage.log?.trials,index?[]:['anchor']);
    assert.equal(s.coins,10+index);
    dock(w,'北汊口');
    assert.equal(s.coins,11);
    assert.equal(s.voyage.log?.coins,index?0:1);
  }
  assert.deepEqual(resume(w).progress.trials,['anchor']);
});

test('回读挑战结算前的友岛存档补发奖励，反复读档和再抵港均不重复',()=>{
  const store=memory(),w=port(),s=w.ship;
  w.progress.aids.push('seaBrake');
  assert.ok(fit(w,0,'seaBrake'));
  assert.ok(depart(w));
  moveTo(w,'北风灯');
  assert.ok(cast(w,0));
  s.voyage.ms=2000;
  assert.ok(flash(w));
  moveTo(w,'青帆集');
  assert.ok(moor(w));assert.ok(goAshore(w));
  assert.equal(s.coins,10);
  assert.ok(saveCheckpoint(store,w));
  assert.ok(board(w));assert.ok(castOff(w));
  dock(w,'潮门港');
  assert.equal(s.coins,11);
  let current=resume(w,store);
  for(let i=0;i<2;i++){
    const back=loadCheckpoint(store,current);
    assert.ok(back);
    assert.deepEqual(back.progress.trials,['anchor']);
    assert.equal(back.ship.coins,11);
    current=resume(back,store);
  }
  assert.ok(board(current));assert.ok(castOff(current));
  dock(current,'潮门港');
  assert.equal(current.ship.coins,11);
  assert.deepEqual(current.ship.voyage.log?.trials,[]);
});

test('辨礁领航需要真正探到暗礁且全程未触礁，迷航清空待领奖挑战',()=>{
  const w=port(),{ship:s,progress:p}=w;
  p.aids.push('soundReefs');
  assert.ok(fit(w,0,'soundReefs'));
  for(const result of ['grounded','lost','clear','repeat']){
    // Each arrival draws a fresh wind. Keep the reef well inside the scan after drifting.
    s.seed=54;
    assert.ok(depart(w));
    s.point=[925,812];s.heading=Math.PI;
    assert.ok(cast(w,0));
    assert.deepEqual(s.voyage.log?.trials,[]);
    s.heading=0;step(w,50);
    assert.ok(s.voyage.sounding?.reefIds.includes('潮门湾/reef/4'));
    assert.deepEqual(s.voyage.log?.trials,result==='repeat'?[]:['sounding']);
    if(result==='grounded'){
      moveTo(w,'潮门湾/reef/4');
      step(w,50);
      assert.equal(s.voyage.groundings,1);
    }
    if(result==='lost'){
      lose(w,'迷航');
      assert.ok(recover(w));
      assert.equal(s.voyage.log,undefined);
    }else dock(w,'潮门港');
    const paid=result==='clear'||result==='repeat';
    assert.deepEqual(p.trials??[],paid?['sounding']:[]);
    assert.equal(s.coins,paid?11:10);
  }
});

test('乘浪穿峡验证压舱有效期与对应峡口，跨区坐标重置不计入航程',()=>{
  const w=port('避雷港'),{ship:s,progress:p}=w;
  s.tier=2;
  p.aids.push('ballast');
  p.lights['雷鸣灯']='lit';
  assert.ok(fit(w,0,'ballast'));
  for(const result of ['expired','other','braced','repeat']){
    const {region,place}=portLocation('避雷港');
    Object.assign(s,{region,lastPort:place.id,berth:place.id,point:[...place.point],seed:2});
    assert.ok(depart(w));
    const exit=regions[region].exits.find(e=>e.id==='雷鸣灯')!;
    const other=regions[region].exits.find(e=>e.id==='压浪灯')!;
    s.point=[...(result==='other'?other:exit).point];
    assert.ok(cast(w,0));
    if(result==='expired')s.voyage.ms=6000;
    s.point=[1,exit.point[1]];
    s.heading=s.helm=Math.PI;s.speed=30;s.anchorUntil=10000;
    step(w,50);
    assert.equal(s.region,'海燕水道');
    assert.equal(s.voyage.log?.distance,1);
    assert.deepEqual(s.voyage.log?.trials,result==='braced'?['storm']:[]);
    dock(w,'燕尾渡');
    assert.equal(s.voyage.log?.from,'避雷港');
    assert.equal(s.voyage.log?.coins,result==='braced'?1:0);
  }
  assert.deepEqual(p.trials,['storm']);
  assert.equal(s.coins,11);
});

test('海上临时改道只影响本航次，取消或抵港后恢复原计划，不改变章节进度',()=>{
  const w=port('礁南站'),p=w.progress;
  for(const q of mainChapters.slice(0,12))p.quests[q.id]='claimed';
  p.quests['main-south-post']='active';
  assert.ok(chooseItinerary(w,'礁门灯直返'));
  assert.deepEqual(detourPlans(w),[]);
  assert.ok(depart(w));
  assert.deepEqual(routePlans(w),[]);
  const [direct,detour]=detourPlans(w);
  assert.match(direct.name,/原定/);
  assert.match(detour.detail,/落霞灯、晚潮灯、红树灯/);
  const before=structuredClone(p);
  assert.ok(chooseDetour(w,detour.id));
  assert.equal(trackedItinerary(w)?.nextStop,'落霞灯');
  assert.ok(chooseDetour(w,null));
  assert.equal(trackedItinerary(w)?.nextStop,'礁门灯');
  assert.ok(chooseDetour(w,detour.id));
  assert.deepEqual(p,before);
  dock(w,'北灯埠');
  assert.equal(w.ship.voyage.detour,undefined);
  assert.equal(trackedItinerary(w)?.nextStop,'礁门灯');
});

test('顺路补灯只显示已发现的本区可选暗灯，在终章前排除主线必需的帆羽灯',()=>{
  const w=port('弦月渡'),{ship:s,progress:p}=w;
  for(const id of ['帆羽灯','月牙灯']){
    const lamp=regions[s.region].places.find(site=>site.id===id)!;
    observe(p,s.region,lamp.point);
  }
  assert.deepEqual(optionalLights(w),[]);
  p.quests['main-far']='claimed';
  assert.deepEqual(optionalLights(w),['月牙灯']);
  p.quests['main-thunder']='claimed';
  assert.deepEqual(optionalLights(w),['月牙灯']);
  p.lights['月牙灯']='perfect';
  assert.deepEqual(optionalLights(w),[]);
  delete p.lights['月牙灯'];
  p.quests['main-return-wind']='claimed';
  assert.deepEqual(optionalLights(w),[]);
});

test('沿线耗粮包含已用小数、已约渡客和拖艇乘客，刚好耗尽也算短缺',()=>{
  const w=port(),s=w.ship;
  s.supplies=3;s.used=.5;
  assert.deepEqual(supplyProjection(w,24),{shortage:false,text:'预计耗粮 2.4 点 · 余 1 点'});
  assert.deepEqual(supplyProjection(w,25),{shortage:true,text:'预计耗粮 2.5 点 · 还差 1 点'});
  s.voyage.requests={ferry:2};
  assert.deepEqual(supplyProjection(w,20),{shortage:true,text:'预计耗粮 4 点 · 还差 2 点'});
  s.phase='sailing';s.aboard=2;s.voyage.towedSurvivor='潮门湾/raft/2';
  assert.deepEqual(supplyProjection(w,10),{shortage:true,text:'预计耗粮 2.5 点 · 还差 1 点'});
});

test('海峡灯全亮后可空舱抛锚复校，绿区生效且不改灯级、点灯数和积分',()=>{
  const w=port(),s=w.ship,p=w.progress;
  p.aids.push('seaBrake');
  assert.ok(fit(w,0,'seaBrake'));
  p.lights['北风灯']='lit';
  assert.ok(depart(w));
  moveTo(w,'北风灯');
  assert.ok(cast(w,0));
  s.voyage.ms=2000;
  assert.equal(flash(w),false,'仍有暗灯时不能用复校代替首亮');
  for(const id of oceanLights)p.lights[id]='lit';
  s.voyage.ms=4000;
  assert.equal(flash(w),false,'复校也要对准绿区');
  assert.deepEqual(s.voyage.log?.trials,[]);
  s.voyage.ms=4900;
  assert.ok(flash(w));
  assert.deepEqual(s.voyage.log?.trials,['anchor']);
  assert.equal(s.voyage.lights,0);
  assert.equal(s.voyage.score,0);
  assert.equal(p.lights['北风灯'],'lit');
  assert.equal(flash(w),false);
  dock(w,'潮门港');
  assert.equal(s.coins,11);
  assert.ok(depart(w));
  moveTo(w,'北风灯');
  assert.ok(cast(w,0));
  s.voyage.ms=2000;
  assert.equal(flash(w),false);
});

test('旧版友岛读档建立续航起点，能领挑战金币，途中再存档保持起点',()=>{
  const w=port(),s=w.ship;
  w.progress.aids.push('seaBrake');
  assert.ok(fit(w,0,'seaBrake'));
  assert.ok(depart(w));
  moveTo(w,'青帆集');
  assert.ok(moor(w));assert.ok(goAshore(w));
  s.voyage.ms=12345;s.voyage.lights=1;
  delete s.voyage.log;
  const store=memory();
  store.setItem('fog-harbor-world-v1',JSON.stringify(w));
  const next=loadWorld(store);
  assert.equal(next.ship.phase,'ashore');
  assert.deepEqual(next.ship.voyage.log?.partial,{ms:12345,lights:1});
  const restored=resume(next,store);
  assert.ok(board(restored));assert.ok(castOff(restored));
  moveTo(restored,'北风灯');
  assert.ok(cast(restored,0));
  restored.ship.voyage.ms=14000;
  assert.ok(flash(restored));
  dock(restored,'风口渡');
  assert.deepEqual(restored.progress.trials,['anchor']);
  assert.equal(restored.ship.voyage.log?.coins,1);
  assert.equal(restored.ship.coins,11);
  assert.deepEqual(resume(restored,store).ship.voyage.log?.partial,{ms:12345,lights:1});
});

test('中途正式港交客补满后重新算粮，不把首段拖艇和已用余量带到第二段',()=>{
  const w=port(),s=w.ship;
  s.supplies=4;s.used=.5;
  assert.ok(depart(w));
  s.aboard=1;s.voyage.towedSurvivor='潮门湾/raft/2';
  assert.equal(supplyProjection(w,20).shortage,true);
  assert.deepEqual(supplyProjection(w,325,true),{shortage:false,text:'预计耗粮 32.5 点 · 余 4 点'});
  assert.deepEqual(supplyProjection(w,360,true),{shortage:true,text:'预计耗粮 36 点 · 还差 1 点'});
});

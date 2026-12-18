import assert from 'node:assert/strict';
import test from 'node:test';
import { depart, newWorld } from '../src/world/harbor.ts';
import { daylight, canSeeAtSea, toggleBowLamp, waitForLight } from '../src/world/daylight.ts';
import { rescue, step, visibleRaft } from '../src/world/sailing.ts';
import { grappleTarget, passageCue, useGrapple } from '../src/world/passage-events.ts';
import { loadWorld, saveWorld } from '../src/world/storage.ts';
import { isMapped } from '../src/world/survey.ts';

function crossing(){
  const w=newWorld('normal');
  w.progress.visited.push('潮门湾');
  w.progress.tutorial=true;
  depart(w);
  Object.assign(w.ship,{point:[990,1000],region:'潮门湾',seed:3,anchorUntil:60000,heading:0});
  return w;
}

test('八分钟昼夜轮换只计大世界航行，跨昼夜平滑收放视野，停泊和暂停时冻结',()=>{
  const w=crossing(),p=w.progress;
  p.sunMs=209950;
  assert.equal(daylight(w).period,'day');
  step(w,50);
  assert.equal(daylight(w).period,'dusk');
  step(w,22500);
  assert.equal(daylight(w).darkness,.5);
  for(const phase of ['moored','ashore','port','paused'] as const){
    w.ship.phase=phase;step(w,30000);assert.equal(p.sunMs,232500);
  }
  w.ship.phase='sailing';step(w,22500);
  assert.equal(daylight(w).night,true);
  assert.equal(daylight(w).radius,90);
  p.sunMs=457500;
  assert.equal(daylight(w).period,'dawn');assert.equal(daylight(w).darkness,.5);
  step(w,22500);assert.equal(daylight(w).period,'day');
  assert.equal(p.sunMs,0);
  const home=newWorld('easy');
  home.progress.sunMs=311000;depart(home);step(home,1000);
  assert.equal(daylight(home).darkness,0);
  assert.equal(home.progress.sunMs,311000);
  assert.equal(toggleBowLamp(home),false);
});

test('夜里船头灯随航向照亮前方，关灯后只测绘近处，救生圈、打捞和笔记都以可见为准',()=>{
  const w=crossing(),s=w.ship;
  w.progress.sunMs=300000;
  s.voyage.passage={random:17,bag:[],recent:[],remaining:900,
    active:[{kind:'mailbag',point:[855,1000],expiresAt:10000}]};
  assert.equal(canSeeAtSea(w,[1145,1000]),true);
  assert.equal(canSeeAtSea(w,[1146,1000]),false);
  assert.equal(canSeeAtSea(w,[1090,1100]),false);
  assert.equal(canSeeAtSea(w,[990,1090]),true);
  step(w,50);
  assert.equal(visibleRaft(w),undefined);
  assert.equal(passageCue(w),undefined);
  assert.equal(grappleTarget(w),undefined);
  assert.equal(useGrapple(w),false);
  assert.match(s.message,/船灯/);
  assert.equal(w.progress.sightings.length,0);
  assert.ok(!isMapped(w.progress,s.region,[860,1000]));
  assert.ok(toggleBowLamp(w));s.heading=Math.PI;
  step(w,50);
  assert.equal(visibleRaft(w),undefined);
  assert.ok(toggleBowLamp(w));step(w,50);
  assert.equal(visibleRaft(w)?.id,'潮门湾/raft/2');
  assert.equal(passageCue(w)?.event.kind,'mailbag');
  assert.equal(grappleTarget(w)?.event.kind,'mailbag');
  assert.equal(w.progress.sightings[0].kind,'mailbag');
  assert.ok(isMapped(w.progress,s.region,[860,1000]));
  assert.ok(w.progress.charts[s.region].places.includes('潮门湾/raft/2'));
});

test('夜间限定生物只在看清后入册，天亮后离场，已记录的习性保留',()=>{
  const w=crossing(),s=w.ship,p=w.progress;
  p.sunMs=434850;p.lampOff=true;
  s.voyage.passage={random:17,bag:[],recent:[],remaining:900,
    active:[{kind:'fireflySquid',point:[1110,1000],expiresAt:10000}]};
  step(w,50);
  assert.equal(passageCue(w),undefined);
  assert.deepEqual(p.sightings,[]);
  assert.ok(toggleBowLamp(w));
  step(w,50);
  assert.equal(passageCue(w)?.event.kind,'fireflySquid');
  step(w,50);
  assert.equal(daylight(w).period,'dawn');
  assert.equal(passageCue(w),undefined);
  assert.deepEqual(s.voyage.passage.active,[]);
  assert.deepEqual(p.sightings,[{kind:'fireflySquid',region:'潮门湾'}]);
});

test('在友岛等到夜晚会送走白天限定生物，不会误记或清掉全天种和漂流物',()=>{
  const w=crossing(),s=w.ship;
  Object.assign(s,{phase:'ashore',berth:'青帆集',point:[440,2600]});
  s.voyage.passage={random:1,remaining:900,bag:[],recent:[],active:[
    {kind:'kingfisher',point:[490,2600],expiresAt:10000},
    {kind:'shoal',point:[450,2600],expiresAt:10000},
    {kind:'mailbag',point:[390,2600],expiresAt:10000},
  ]};
  assert.ok(waitForLight(w));
  assert.deepEqual(s.voyage.passage.active.map(e=>e.kind),['shoal','mailbag']);
  assert.deepEqual(w.progress.sightings,[]);
});

test('看得见岛后求救信号却还够不到时，按 E 提示接人距离或满舱原因',()=>{
  const w=crossing(),s=w.ship;
  w.progress.sunMs=290000;
  s.inlet={id:'潮门湾',trail:1};
  s.point=[1390,1855];s.heading=Math.atan2(80,-90);
  assert.equal(rescue(w),false);
  assert.match(s.message,/补帆匠.*45/);
  s.point=[1325,1935];s.aboard=2;
  assert.equal(rescue(w),false);
  assert.match(s.message,/舱.*满.*交接/);
  assert.ok(!s.inlet.aboard);
});

test('夜间点亮灯塔在灯湾恢复视野，两灯连通后在联灯航道也生效',()=>{
  const w=crossing(),s=w.ship;
  w.progress.sunMs=260000;
  s.point=[1251,407];
  assert.equal(daylight(w).radius,90);
  w.progress.lights['北风灯']='lit';
  assert.equal(daylight(w).radius,155);
  s.point=[1000,650];assert.equal(daylight(w).radius,90);
  w.progress.lights['双帆灯']='perfect';
  assert.equal(daylight(w).radius,155);
  s.point=[920,650];assert.equal(daylight(w).radius,90);
});

test('候时只在正式港和登岛时生效，不动天气、航时和船况，存读档保留昼夜及船灯选择',()=>{
  const w=crossing(),s=w.ship,p=w.progress;
  assert.equal(waitForLight(w),false);
  Object.assign(s,{phase:'ashore',berth:'青帆集',point:[440,2600]});
  const before=[s.hp,s.supplies,s.voyage.ms,s.berthMs,s.seed];
  assert.ok(waitForLight(w));assert.ok(daylight(w).night);
  assert.deepEqual([s.hp,s.supplies,s.voyage.ms,s.berthMs,s.seed],before);
  s.phase='sailing';assert.ok(toggleBowLamp(w));s.phase='ashore';
  const data=new Map<string,string>();
  const storage:Storage={length:0,key:()=>null,getItem:k=>data.get(k)??null,setItem:(k,v)=>{data.set(k,v);},
    removeItem:k=>{data.delete(k);},clear:()=>data.clear()};
  assert.ok(saveWorld(storage,w));
  const restored=loadWorld(storage);
  assert.ok(daylight(restored).night);
  assert.equal(daylight(restored).lamp,false);
  assert.ok(waitForLight(restored));
  assert.equal(daylight(restored).period,'day');
  p.sunMs=-5;p.lampOff='wrong' as unknown as true;
  data.set('fog-harbor-world-v1',JSON.stringify(w));
  const cleaned=loadWorld(storage);
  assert.equal(cleaned.id,w.id);
  assert.equal(daylight(cleaned).period,'day');
  assert.ok(waitForLight(cleaned));assert.ok(daylight(cleaned).lamp);
});

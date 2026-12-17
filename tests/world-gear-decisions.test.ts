import assert from 'node:assert/strict';
import test from 'node:test';
import { depart, newWorld } from '../src/world/harbor.ts';
import { bearingReadout, cast, gearCooldownSeconds, rescue, turnAround, step } from '../src/world/sailing.ts';
import { usePassageFind } from '../src/world/passage-events.ts';
import { observe } from '../src/world/survey.ts';
import { regions } from '../src/world/atlas.ts';
import type { Point } from '../src/world/types.ts';

test('学会掉头后无需占槽，与旧快捷槽共享冷却，不改变其他装备',()=>{
  const w=newWorld('normal'),s=w.ship;depart(w);
  s.point=[800,480];s.loadout=['cruise','sailfish'];
  assert.equal(turnAround(w),false);
  w.progress.aids.push('aboutFace');
  assert.ok(turnAround(w));
  assert.deepEqual(s.loadout,['cruise','sailfish']);
  s.loadout[0]='aboutFace';step(w,1000);
  assert.equal(cast(w,0),false);
  s.voyage.ms=18000;
  assert.ok(cast(w,0));
  assert.equal(turnAround(w),false);
});

function doubleBack(equipped=true){
  const w=newWorld('normal'),s=w.ship;
  w.progress.aids.push('aboutFace','grapple');
  depart(w);
  Object.assign(s,{point:[800,480],heading:0,seed:1,anchorUntil:15000,loadout:[equipped?'aboutFace':null,'grapple']});
  s.voyage.passage={random:17,remaining:10000,bag:[],recent:[],active:[]};
  assert.ok(turnAround(w));
  step(w,1000);
  return w;
}

test('装备掉头后八秒内打捞、回旗或抛钩可折返一次，原冷却不重算',()=>{
  for(const kind of ['mailbag','fisher','cargo'] as const){
    const w=doubleBack(),s=w.ship;
    assert.equal(cast(w,0),false);
    s.voyage.passage!.active.push({kind,point:[kind==='cargo'?900:820,480],expiresAt:30000});
    assert.ok(kind==='cargo'?cast(w,1):usePassageFind(w));
    assert.match(s.message,/折返/);
    assert.equal(gearCooldownSeconds(s,'aboutFace'),0);
    assert.ok(cast(w,0));
    step(w,1000);assert.ok(Math.abs(s.heading)<1e-6);
    s.voyage.passage!.active.push({kind:'fisher',point:[820,480],expiresAt:30000});
    assert.ok(usePassageFind(w));
    assert.equal(turnAround(w),false);
    assert.equal(gearCooldownSeconds(s,'aboutFace'),16);
    assert.equal(s.readyAt.aboutFace,18000);
  }
});

test('接人可解锁折返，暂停不花时间，未装配、未接到或超时均不能抢转',()=>{
  for(const mode of ['equipped','tooLate','empty','basic','net']){
    const w=doubleBack(mode!=='basic'),s=w.ship;
    if(mode!=='empty')s.point=[...regions[s.region].places.find(p=>p.kind==='raft')!.point];
    step(w,7000);
    s.phase='paused';step(w,5000);s.phase='sailing';
    assert.equal(rescue(w),mode!=='empty');
    if(mode==='net')s.voyage.passage!.active.push({kind:'net',point:[...s.point],expiresAt:20000,net:{angle:0,halfLength:72}});
    step(w,mode==='tooLate'?1000:999);
    assert.equal(turnAround(w),mode==='equipped');
    if(mode==='net')assert.equal(s.voyage.returnTurn,undefined);
  }
});

test('海上补漏按自选上限花粮，仍只修实际缺损，至少留一粮且每航次仅一次',()=>{
  for(const [limit,hp,food,cost] of [[2,7,5,2],[1,5,10,1],[3,11,6,1],[4,6,3,2]]){
    const w=newWorld('normal'),s=w.ship;depart(w);
    s.loadout[0]='patchHull';w.progress.aids.push('patchHull');
    Object.assign(s,{hp,supplies:food,patchLimit:limit});
    assert.ok(cast(w,0));
    assert.deepEqual([s.hp,s.supplies],[hp+cost,food-cost]);
    assert.equal(cast(w,0),false);
    assert.equal(s.voyage.log?.costs?.patch,cost);
  }
});

test('瞭望在没有新港灯时优先报告前方遇险者，不重复报出已救者或旧地标',()=>{
  for(const rescued of [false,true]){
    const w=newWorld('normal'),s=w.ship;depart(w);
    s.loadout[0]='survey';s.region='鲸脊海沟';s.point=[4500,1100];s.heading=0;
    w.progress.visited.push(s.region);
    if(rescued)w.progress.rescued.push('鲸脊海沟/raft/9');
    assert.ok(cast(w,0));
    assert.match(s.message,rescued?/向西.*191.*遇险者/:/向东.*501.*落水船匠/);
    s.voyage.ms=15000;
    assert.ok(cast(w,0));
    assert.match(s.message,/没有新增|已测绘完/);
  }
});

test('测距按实际航迹投影估算到发信圈的时间，侧滑或远离时不报告虚假进圈倒计时',()=>{
  const w=newWorld('normal'),s=w.ship;depart(w);
  s.region='远星洋';w.progress.visited.push(s.region);
  const lamp=regions[s.region].places.find(p=>p.id==='望星灯')!;
  s.point=[lamp.point[0]+355,lamp.point[1]];
  observe(w.progress,s.region,lamp.point);
  s.loadout[0]='bearing';s.bearingId=lamp.id;
  assert.ok(cast(w,0));
  const read=(velocity:Point)=>{s.voyage.velocity=velocity;return bearingReadout(w);};
  assert.match(read([-2,0]),/接近 2\.0.*2 分 35 秒.*进圈/);
  assert.match(read([-58,0]),/接近 58\.0.*6 秒.*进圈/);
  assert.match(read([4,12]),/远离 4\.0/);
  assert.doesNotMatch(read([0,28]),/进圈/);
  assert.match(read([0,0]),/未接近|停船/);
});

test('跨海测距按航迹与航口边界的交点计时，擦过航口外沿不报到达',()=>{
  const w=newWorld('normal'),s=w.ship;depart(w);
  const sea=regions['潮门湾'],lamp=sea.places.find(p=>p.id==='北风灯')!;
  w.progress.visited.push(sea.id);
  observe(w.progress,sea.id,lamp.point);
  w.progress.crossings.push('引航水道');w.progress.quests['main-first']='claimed';
  s.point=[2900,500];s.bearingId=lamp.id;s.loadout[0]='bearing';
  assert.ok(cast(w,0));
  s.voyage.velocity=[10,6]; // At the boundary, 60 units off centre exceeds the opening's 55.
  assert.match(bearingReadout(w),/航迹偏右/);
  assert.doesNotMatch(bearingReadout(w),/秒到航口/);
  s.voyage.velocity=[10,5];
  assert.match(bearingReadout(w),/10 秒到航口/);
});

test('重复使用已生效的救援哨、蓄能灯、逆风锚会说明原因，不吃库存',()=>{
  for(const [item,hint] of [['dolphin',/已就位/],['ray',/已蓄能/],['windlass',/还剩.*秒/]] as const){
    const w=newWorld('normal'),s=w.ship;depart(w);
    s.point=[290,500];s.inventory[item]=2;s.loadout[0]=item;s.slotReserves[0]=1;
    assert.ok(cast(w,0));
    s.message='';s.voyage.ms=item==='windlass'?2000:15000;
    assert.equal(cast(w,0),false);assert.match(s.message,hint);
    assert.equal(s.inventory[item],1);
  }
});

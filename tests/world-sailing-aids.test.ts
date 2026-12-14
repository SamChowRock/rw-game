import assert from 'node:assert/strict';
import test from 'node:test';
import type { Aid } from '../src/game/campaign.ts';
import { portLocation, regions, village, westBayLamp } from '../src/world/atlas.ts';
import { arrive, board, castOff, depart, fit, handoverAtIsland, newWorld } from '../src/world/harbor.ts';
import { cast, flash, gearCooldownSeconds, rescue, steer, step } from '../src/world/sailing.ts';
import { stormPassageRisk } from '../src/world/storm-passage.ts';
import { cruiseHeading, windAt, windFor, windMotion } from '../src/world/wind.ts';

function sailWith(aid:Aid){
  const w=newWorld('hard');
  w.progress.aids.push(aid);
  assert.ok(fit(w,0,aid));
  assert.ok(depart(w));
  Object.assign(w.ship,{point:[800,480],seed:39});
  return w;
}
function near(actual:number,expected:number){
  assert.ok(Math.abs(actual-expected)<.001,`expected ${expected}, got ${actual}`);
}

test('收帆掉头接管巡航，在一秒内转半圈、减至半速，然后交还手动舵',()=>{
  const w=sailWith('aboutFace'),s=w.ship;
  s.heading=.4;s.speed=30;s.cruise=[{region:village,point:[1500,480]}];
  assert.ok(cast(w,0));
  assert.equal(s.cruise,null);
  step(w,500);near(s.heading,.4+Math.PI/2);near(s.speed,22.5);
  s.phase='paused';step(w,5000);near(s.heading,.4+Math.PI/2);
  s.phase='sailing';step(w,500);near(s.heading,.4-Math.PI);near(s.speed,15);
  assert.equal(cast(w,0),false);assert.equal(gearCooldownSeconds(s,'aboutFace'),17);
  steer(w,s.heading);step(w,100);assert.ok(s.speed>15);
});

test('海上补漏只花实际修复所需的补给，靠岛后不能重复使用，正式港解缆可再次使用',()=>{
  const w=sailWith('patchHull'),s=w.ship;
  assert.equal(cast(w,0),false);
  s.hp=7;s.supplies=1;assert.equal(cast(w,0),false);
  s.supplies=3;assert.ok(cast(w,0));
  assert.deepEqual([s.hp,s.supplies],[9,1]);
  s.phase='ashore';s.region='潮门湾';s.berth='青帆集';s.supplies=10;
  assert.ok(board(w));assert.ok(castOff(w));assert.equal(cast(w,0),false);
  const port=portLocation('潮门港');
  s.point=[...port.place.point];assert.ok(arrive(w,port.place.id));assert.ok(depart(w));
  s.hp=6;assert.ok(cast(w,0));assert.deepEqual([s.hp,s.supplies],[10,32]);
  s.latch=null;s.point=[...port.place.point];assert.ok(arrive(w,port.place.id));assert.ok(depart(w));
  s.hp=11;assert.ok(cast(w,0));assert.deepEqual([s.hp,s.supplies],[12,35]);
});

function towThirdSurvivor(){
  const w=sailWith('rescueBoat'),s=w.ship;
  s.point=[290,500];assert.equal(cast(w,0),false);assert.ok(rescue(w));
  s.point=[640,500];assert.ok(rescue(w));
  s.escort=true;s.point=[1170,546];assert.equal(cast(w,0),false);
  s.point=[1170,545];s.speed=30;assert.ok(cast(w,0));
  return w;
}

test('放艇救人只拖一人，单独记载乘客、减速并消耗三人份补给',()=>{
  const w=towThirdSurvivor(),s=w.ship;
  assert.equal(s.aboard,2);assert.equal(s.voyage.towedSurvivor,'西湾救生圈2');
  assert.ok(w.progress.rescued.includes('西湾救生圈2'));assert.equal(cast(w,0),false);
  near(windFor(w).fullDrive,27);near(s.speed,27);
  s.point=[800,480];s.anchorUntil=5000;s.heading=0;steer(w,0);
  step(w,4000);near(s.speed,27);near(s.point[0],908);assert.equal(s.supplies,35);
  s.boostUntil=s.voyage.ms+4000;near(windFor(w).fullDrive,81);
});

for(const where of ['岛','灯','港'] as const)test('放艇救人的拖艇在'+where+'与舱内乘客一起交接',()=>{
  const w=towThirdSurvivor(),s=w.ship;
  if(where==='岛'){
    s.region='潮门湾';s.phase='ashore';s.berth='青帆集';
    assert.equal(fit(w,0,null),false);
    assert.equal(fit(w,0,'cruise'),false);
    assert.ok(handoverAtIsland(w));
    assert.ok(fit(w,0,null));
  }else if(where==='灯'){
    s.point=[...westBayLamp.point];w.progress.lights[westBayLamp.id]='lit';
    assert.ok(flash(w));
  }else{
    const port=portLocation('引航港');
    s.point=[...port.place.point];assert.ok(arrive(w,port.place.id));
  }
  assert.deepEqual([s.aboard,s.voyage.towedSurvivor,s.voyage.delivered,s.voyage.score,s.coins],
    [0,undefined,3,900,3]);
  assert.equal(s.voyage.doubleDelivery,true);
  near(windFor(w).fullDrive,30);
});

const north=regions['潮门湾'].exits.find(mouth=>mouth.id==='北风灯')!;
function stormApproach(seed:number){
  const w=sailWith('ballast'),s=w.ship;
  Object.assign(s,{region:'潮门湾',point:[north.point[0],1],heading:-Math.PI/2,helm:-Math.PI/2,speed:30,anchorUntil:20000,seed});
  w.progress.lights[north.id]='lit';
  return w;
}

test('压舱过浪仅可在暴雨警报下发动，经过指定峡口消耗保护并将两档浪击分别减半',()=>{
  const clear=stormApproach(1);
  assert.equal(cast(clear,0),false);assert.equal(gearCooldownSeconds(clear.ship,'ballast'),0);
  for(const [seed,hp] of [[4,12],[9,9],[17,6]]){
    const w=stormApproach(seed),s=w.ship;
    s.point=[north.point[0],250];assert.equal(cast(w,0),false);
    s.point=[north.point[0],1];assert.ok(cast(w,0));
    assert.equal(gearCooldownSeconds(s,'ballast'),40);
    step(w,100);
    assert.equal(s.region,north.to);assert.equal(s.hp,hp);
    assert.equal(s.voyage.ballastGuard,undefined);
  }
});

test('压舱倒计时结束后按原浪击结算，风平浪静不改变过峡风险',()=>{
  const w=stormApproach(17),s=w.ship;
  w.progress.aids.push('calmSeas');s.loadout[1]='calmSeas';
  const risk=stormPassageRisk(w,north);
  assert.ok(cast(w,0));assert.ok(cast(w,1));
  assert.equal(stormPassageRisk(w,north),risk);
  s.point=[north.point[0],100];s.helm=null;s.speed=0;step(w,6000);
  delete s.voyage.velocity;
  s.point=[north.point[0],1];s.helm=s.heading;s.speed=30;step(w,100);
  assert.equal(s.phase,'lost');assert.equal(s.hp,0);
});

test('共用北风灯的白桩水道和普通航口各自结算压舱保护',()=>{
  const gate=regions['潮门湾'].tideGate!.mouth;
  for(const protectGate of [false,true]){
    const w=stormApproach(9),s=w.ship;
    const approachGate=()=>{s.point=[gate.point[0]-1,gate.point[1]];s.heading=0;s.helm=0;};
    if(protectGate)approachGate();
    assert.ok(cast(w,0));
    approachGate();step(w,100);
    assert.equal(s.region,gate.to);
    assert.equal(s.hp,protectGate?9:6);
  }
});

test('同一帧跨过压舱截止时刻时，按船越过航口的先后判定保护',()=>{
  for(const [gap,hp] of [[.15,9],[.6,6]]){
    const w=stormApproach(9),s=w.ship;
    assert.ok(cast(w,0));
    s.voyage.ms=5990;s.point=[north.point[0],gap];
    step(w,50);
    assert.equal(s.hp,hp);
  }
});

test('风平浪静仅改变邮船所受风力，满十五秒后逐渐恢复当地漂速',()=>{
  const w=sailWith('calmSeas'),s=w.ship;
  s.difficulty='normal';
  const actual=windFor(w);
  assert.equal(actual.type,'storm');assert.equal(actual.speed,28);
  assert.ok(cast(w,0));assert.equal(gearCooldownSeconds(s,'calmSeas'),60);
  const wind=windFor(w);
  assert.equal(wind.type,actual.type);assert.equal(wind.force,actual.force);assert.equal(wind.heading,actual.heading);
  assert.equal(wind.speed,28);
  for(const [heading,full] of [[0,34],[Math.PI,26],[Math.PI/2,30.26549]]){
    s.heading=heading;near(windMotion(s,wind).topSpeed,full);
  }
  s.speed=30;s.heading=cruiseHeading(s,wind,-Math.PI/2);
  const motion=windMotion(s,wind);near(motion.velocity[0],0);
  s.cruise=[{region:village,point:[800,300]}];step(w,200);near(s.point[0],800);
  s.cruise=null;s.speed=0;s.voyage.ms=14975;delete s.voyage.velocity;
  const x=s.point[0];step(w,50);
  assert.equal(windFor(w).calmSpeed,undefined);
  near(s.point[0]-x,.051875); // 25 ms of calm drift, then 25 ms accelerating with the gale.
  step(w,1200);near(windMotion(s,windFor(w)).speed,7);
});

test('风平浪静跨风区时重取当地晴天风速，并保留同一区域的环境风况',()=>{
  const w=sailWith('calmSeas'),s=w.ship;
  s.region='回风海';s.point=[200,100];s.difficulty='normal';
  const weather=windAt(s,s.point);
  assert.ok(cast(w,0));
  assert.deepEqual(windAt(s,s.point),weather);
  near(windMotion(s,windFor(w)).speed,2);
  s.point=[200,1000];near(windMotion(s,windFor(w)).speed,2);
  s.point=[970,140];near(windMotion(s,windFor(w)).speed,1.5);
});

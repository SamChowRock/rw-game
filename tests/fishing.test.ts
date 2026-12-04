import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, bow, initial,useSkill } from '../src/game/game.ts';
import { emptyInventory } from '../src/game/campaign.ts';
import { fishingState,fishTick,reloadTime,resolveFishingGear,shipTier,snareTime,type FishingTarget } from '../src/game/fishing.ts';
import { readLogbook,recordVoyage,newLogbook } from '../src/game/save.ts';
import type { Site,Contact } from '../src/game/enemies.ts';

const island:Site={kind:'pirate',home:[0,0],at:.4,lane:1,radius:50};
const chase:Contact={phase:'chase',position:[20,0],target:[45,0],since:0};

test('飞鱼只沿发射时航向飞行，一轮三尾、八秒装填，三轮耗尽清槽',()=>{
  let s=advance(initial('rescue',1,{...emptyInventory(),flyingfish:1},'normal',undefined,['flyingfish',null]),{type:'resume',now:0});
  const heading=bow(s).direction;
  s=useSkill(s,{type:'cast',slot:0});
  assert.deepEqual(s.shots.map(shot=>shot.direction),[heading,heading,heading]);
  assert.deepEqual([s.rounds[0],s.inventory.flyingfish,s.loadout[0]],[2,0,'flyingfish']);
  const restored=readLogbook(JSON.stringify(recordVoyage(newLogbook(),s))).voyage;
  assert.deepEqual(restored.shots,s.shots);assert.deepEqual(restored.rounds,s.rounds);
  assert.equal(useSkill(s,{type:'cast',slot:0}),s);
  for (let i=1;i<=2;i++) s=useSkill({...s,motionTime:i*reloadTime},{type:'cast',slot:0});
  assert.deepEqual([s.rounds[0],s.loadout[0]],[0,null]);
});

test('逐尾计算命中，低级船一击沉没，高级船需三击；偏离固定航向会落空',()=>{
  for(const level of [1,5,9]) {
    const tier=shipTier(level);
    let state=fishingState();
    for(let hit=1;hit<=tier;hit++) {
      state.shots=[{origin:[0,0],direction:[1,0],at:0}];
      state={...state,...fishTick(state,island,chase,chase,tier,100,0)};
      assert.equal(state.pirateHits,hit);
      assert.equal(state.shots.length,0);
    }
    assert.equal(state.pirateHits,tier);
  }
  const offAxis=fishingState();
  offAxis.shots=[{origin:[0,50],direction:[1,0],at:0}];
  assert.equal(fishTick(offAxis,island,chase,chase,3,100,0).pirateHits,0);
});

test('飞鱼在射程末端只击中先遇到的船',()=>{
  const target=(x:number):FishingTarget=>({before:[x,0],after:[x,0],atSea:true,hits:0,snaredUntil:0});
  const state=fishingState();
  state.shots=[{origin:[0,0],direction:[1,0],at:0}];
  const far=target(242),near=target(235),outOfReach=target(245);
  assert.equal(resolveFishingGear(state,[far,near],1,1100,1000).shots.length,0);
  assert.deepEqual([far.hits,near.hits],[0,1]);
  assert.equal(resolveFishingGear(state,[outOfReach],1,1100,1000).shots.length,0);
  assert.equal(outOfReach.hits,0);
});

test('浮标消耗一件并留在船位，触网才计时，过期或已触发不会二次困船',()=>{
  const run=advance(initial('rescue',1,{...emptyInventory(),net:1},'normal',undefined,[null,'net']),{type:'resume',now:0});
  const set=useSkill(run,{type:'cast',slot:1});
  assert.deepEqual(set.net?.point,bow(run).point);
  assert.equal(set.inventory.net,0);assert.equal(set.loadout[1],null);
  for(const tier of [1,2,3]){
    const laid={...fishingState(),net:{point:chase.position,at:0}};
    const result=fishTick(laid,island,chase,chase,tier,100,0);
    assert.equal(result.snaredUntil,100+snareTime(tier));
    assert.equal(result.net,null);
    assert.equal(fishTick({...laid,...result},island,chase,chase,tier,200,100).snaredUntil,result.snaredUntil);
    assert.equal(fishTick(laid,island,chase,chase,tier,7100,7000).snaredUntil,0);
  }
  assert.ok(snareTime(1)>snareTime(2) && snareTime(2)>snareTime(3));
});

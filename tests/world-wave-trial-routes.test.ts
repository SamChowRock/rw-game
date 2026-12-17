import assert from 'node:assert/strict';
import test from 'node:test';
import { distance, portLocation, regions } from '../src/world/atlas.ts';
import { depart, newWorld } from '../src/world/harbor.ts';
import { hasSailed, headSeaProgress } from '../src/world/head-seas.ts';
import { outerChapters } from '../src/world/outer-chapters.ts';
import { confirmPassage, pendingPassage, steer, step, turnAround } from '../src/world/sailing.ts';
import { recommendedHold, shipLimit } from '../src/world/ship-upgrades.ts';
import type { Point } from '../src/world/types.ts';
import { acceptWaveTrial } from '../src/world/wave-trial.ts';
import { steerAlong } from './world-pilot.ts';

// Each ship has a permit and a lit entrance. Only the coral voyage meets the recommended capacity.
// Fix only the departure forecast. Sail both ways using the actual wind and hazards.
const routes=[
  {port:'霜桥港',gate:'裂冰灯',sea:'裂冰峡',tier:0,depth:180,coins:2,seed:1},
  {port:'燕尾渡',gate:'黑旗灯',sea:'黑帆海峡',tier:0,depth:360,coins:4,seed:14},
  {port:'珊瑚港',gate:'浪齿灯',sea:'碎浪群礁',tier:1,depth:540,coins:6,seed:2},
  {port:'燕尾渡',gate:'雷鸣灯',sea:'长雷洋',tier:1,depth:360,coins:4,seed:1},
  {port:'弦月渡',gate:'帆羽灯',sea:'回风海',tier:2,depth:540,coins:6,seed:16},
] as const;

for(const {port,gate,sea,tier,depth,coins,seed} of routes)test(port+'经'+gate+'入'+sea+'测至 '+depth+'，原口折返，回港领奖但不计通航',()=>{
  const w=newWorld('normal'),s=w.ship,p=w.progress;
  const {region,place}=portLocation(port),coast=regions[region],rough=regions[sea];
  const out=coast.exits.find(e=>e.id===gate)!,back=rough.exits.find(e=>e.id===gate)!;
  const fork=coast.routes.find(line=>line.at(-1)===out.point)![0];
  const inland=rough.routes.find(line=>line.at(-1)===back.point)![0];
  const chapter=outerChapters.findIndex(c=>c.hazardousSea===sea);
  p.tutorial=true;p.quests['main-first']='claimed';p.quests[outerChapters[chapter-1].id]='claimed';
  p.visited.push(region);p.ports.push(port);p.lights[gate]='lit';p.aids.push('aboutFace');
  Object.assign(s,{region,berth:port,lastPort:port,point:[...place.point],tier,seed});
  s.supplies=shipLimit(w,'supplies');
  assert.ok(acceptWaveTrial(w,sea));
  assert.ok(depart(w));

  function sail(to:Point,done:()=>boolean){
    const from=s.point;
    for(let i=0;i<1400;i++){
      if(done())return;
      assert.equal(s.phase,'sailing',s.region+' '+s.point+' '+s.message);
      steerAlong(w,from,to);
      step(w,150);
    }
    assert.fail(s.region+' 未到 '+to+'，船位 '+s.point+' '+s.message);
  }
  sail(fork,()=>distance(s.point,fork)<15);
  sail(out.point,()=>s.phase==='paused'||s.region===sea);
  if(shipLimit(w,'supplies')<recommendedHold(sea)){
    assert.ok(pendingPassage(w));
    assert.ok(confirmPassage(w));
  }else assert.equal(pendingPassage(w),undefined);
  assert.equal(s.region,sea);
  sail(inland,()=>headSeaProgress(back,s.point)>=depth);
  assert.equal(s.waveTrial?.depth,depth);
  steer(w,null);
  assert.ok(turnAround(w));
  step(w,1000);
  sail(back.point,()=>s.region===region);
  assert.equal(s.waveTrial?.stage,'return');
  assert.equal(s.coins,0);
  assert.equal(p.waveRecords?.[sea],undefined);
  sail(fork,()=>distance(s.point,fork)<15);
  sail(place.point,()=>s.phase==='port');
  assert.equal(s.lastPort,port);
  assert.ok(s.settlement!.supplies>0);
  assert.equal(s.voyage.groundings,0);
  assert.equal(s.waveTrial,undefined);
  assert.equal(s.coins,coins);
  assert.equal(p.waveRecords?.[sea],depth);
  assert.equal(hasSailed(p,sea),false);
});

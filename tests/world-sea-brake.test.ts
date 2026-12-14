import test from 'node:test';
import assert from 'node:assert/strict';
import { portLocation, regions } from '../src/world/atlas.ts';
import { planDriftwood, woodLifetimeMs } from '../src/world/driftwood.ts';
import { arrive, board, castOff, depart, fit, goAshore, newWorld } from '../src/world/harbor.ts';
import { cast, flash, gearCooldownSeconds, moor, seaBrakeActive, steer, step, toggleTack, turnAround } from '../src/world/sailing.ts';
import { windFor, windMotion } from '../src/world/wind.ts';
import type { Point } from '../src/world/types.ts';

function underway(){
  const w=newWorld('normal'),s=w.ship;
  w.progress.aids.push('seaBrake');
  assert.ok(fit(w,0,'seaBrake'));assert.ok(depart(w));
  Object.assign(s,{seed:39,point:[800,480],latch:null,speed:30,helm:0,yaw:.2});
  s.voyage.velocity=[58,0];
  return w;
}

test('braking stops cruise and momentum instantly but the storm, rations and voyage clock keep running',()=>{
  const w=underway(),s=w.ship,v=s.voyage,start=[...s.point];
  s.helm=null;s.cruise=[{region:s.region,point:[1500,480]}];s.used=.6;
  assert.equal(windFor(w).speed,28);
  assert.ok(cast(w,0));
  assert.equal(v.seaBrakeUntil,5000);assert.equal(s.readyAt.seaBrake,25000);
  assert.deepEqual([s.speed,s.yaw,s.helm,s.cruise,v.velocity],[0,0,null,null,[0,0]]);
  assert.equal(windMotion(s,windFor(w)).speed,0);
  steer(w,Math.PI/2);step(w,1247);
  assert.equal(s.helm,null);assert.equal(s.heading,0);
  s.phase='paused';step(w,30000);assert.equal(v.ms,1247);s.phase='sailing';
  step(w,3752);assert.deepEqual(s.point,start);assert.equal(s.supplies,35);
  step(w,1);assert.deepEqual(s.point,start);assert.equal(v.seaBrakeUntil,undefined);
  assert.equal(gearCooldownSeconds(s,'seaBrake'),20);
  steer(w,0);step(w,100);
  assert.ok(s.speed>0&&s.speed<1);assert.ok(s.point[0]>start[0]);
});

test('the same slot releases early, without refunding or restarting the original cooldown',()=>{
  const w=underway(),s=w.ship;
  assert.ok(cast(w,0));step(w,1250);
  assert.ok(cast(w,0));assert.equal(s.voyage.seaBrakeUntil,undefined);
  assert.equal(s.readyAt.seaBrake,25000);assert.equal(s.loadout[0],'seaBrake');
  assert.equal(cast(w,0),false);
  s.anchorUntil=30000;
  step(w,23749);assert.equal(cast(w,0),false);
  step(w,1);assert.ok(cast(w,0));
});

test('the brake holds in the moon current where the windlass still permits drift and steering',()=>{
  const w=underway(),s=w.ship;
  s.region='远星洋';w.progress.lights['月轮灯']='lit';
  s.point=[...regions[s.region].moonStream!.bend.point];
  s.loadout[1]='windlass';s.inventory.windlass=1;
  const start=[...s.point];
  assert.ok(windFor(w).current);assert.ok(cast(w,1));assert.ok(cast(w,0));
  step(w,1200);assert.deepEqual(s.point,start);
  assert.equal(toggleTack(w),false);
  assert.ok(cast(w,0));assert.equal(s.anchorUntil,6000);
  step(w,500);assert.notDeepEqual(s.point,start);
  steer(w,Math.PI/2);step(w,250);assert.ok(s.heading>0&&s.speed>0);
});

test('off Qingfan, braking for two seconds clears the moving wood that coasting carries the hull into',()=>{
  for(const response of ['continue','coast','brake']){
    const w=underway(),s=w.ship,point:Point=[560,2550];
    Object.assign(s,{region:'潮门湾',point:[440,2550],seed:2,yaw:0});
    delete s.voyage.velocity;
    const drift=planDriftwood(regions[s.region],s,point,0);
    assert.ok(drift);
    s.voyage.passage={random:123,remaining:500,bag:[],recent:['logs'],active:[
      {kind:'logs',point,drift,expiresAt:woodLifetimeMs},
    ]};
    step(w,2200);
    if(response==='coast')steer(w,null);
    if(response==='brake')assert.ok(cast(w,0));
    step(w,2000);
    if(response==='brake')assert.ok(cast(w,0));
    steer(w,0);step(w,4800);
    assert.ok(s.point[0]>590,response);
    assert.equal(s.hp,response==='brake'?12:11,response);
  }
});

test('a brake interrupts a turn and prevents conflicting movement commands without spending gear',()=>{
  const w=underway(),s=w.ship;
  w.progress.aids.push('aboutFace');
  s.loadout[1]='aboutFace';assert.ok(cast(w,1));step(w,300);
  const heading=s.heading;
  assert.ok(cast(w,0));assert.equal(s.voyage.turnabout,undefined);
  delete s.readyAt.aboutFace;
  assert.equal(turnAround(w),false);
  s.inventory.windlass=1;s.inventory.sailfish=1;
  for(const item of ['aboutFace','sailfish','cruise','windlass'] as const){
    s.loadout[1]=item;
    assert.equal(cast(w,1),false);assert.equal(s.readyAt[item],undefined);
  }
  assert.equal(s.inventory.windlass,1);assert.equal(s.inventory.sailfish,1);
  step(w,1500);assert.equal(s.heading,heading);
});

test('a crew can run out of supplies and lose the ship before automatic release',()=>{
  const w=underway(),s=w.ship;
  s.supplies=1;s.used=.999;
  assert.ok(cast(w,0));step(w,1000);
  assert.equal(s.phase,'lost');assert.equal(seaBrakeActive(s),false);
});

test('a caught hull cannot spend the brake cooldown, but a ship held by its own anchor can signal',()=>{
  const w=underway(),s=w.ship;
  s.voyage.passage={random:1,bag:[],recent:[],remaining:500,active:[
    {kind:'net',point:[...s.point],expiresAt:4000,net:{angle:0,halfLength:72,hit:true}},
  ]};
  assert.equal(cast(w,0),false);assert.equal(s.readyAt.seaBrake,undefined);
  step(w,4000);
  s.point=[1475,482];assert.ok(cast(w,0));step(w,2000);
  assert.ok(flash(w));assert.ok(w.progress.lights['湾口灯']);
  assert.equal(s.voyage.seaBrakeUntil,9000);
});

test('mooring raises the brake and retains the original cooldown, a new departure resets it',()=>{
  const w=underway(),s=w.ship;
  s.region='潮门湾';s.point=[440,2560];
  assert.ok(cast(w,0));assert.ok(moor(w));assert.ok(goAshore(w));
  assert.equal(s.voyage.seaBrakeUntil,undefined);
  step(w,50000);assert.ok(board(w));assert.ok(castOff(w));
  assert.equal(gearCooldownSeconds(s,'seaBrake'),25);
  s.point=[...portLocation('潮门港').place.point];assert.ok(arrive(w,'潮门港'));
  assert.ok(depart(w));assert.ok(cast(w,0));
});

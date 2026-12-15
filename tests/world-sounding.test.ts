import assert from 'node:assert/strict';
import test from 'node:test';
import { board, castOff, depart, newWorld } from '../src/world/harbor.ts';
import { missingChartQuest } from '../src/world/quests.ts';
import { cast, steer, step } from '../src/world/sailing.ts';
import * as sounding from '../src/world/sounding.ts';
import { loadWorld } from '../src/world/storage.ts';
import { chartShowsPlace } from '../src/world/survey.ts';
import { regions, village } from '../src/world/atlas.ts';
import type { Point } from '../src/world/types.ts';

function withSounding(point:Point,heading=0,region='潮门湾') {
  const w=newWorld('normal');
  depart(w);
  w.progress.aids.push('soundReefs');
  w.ship.loadout[0]='soundReefs';
  Object.assign(w.ship,{point,heading,region});
  w.ship.voyage.ms=1000;
  return w;
}

test('sounding detects a hidden reef edge in uncharted water even when every vertex is beyond 120',()=>{
  // The open edge between (1014,808) and (1010,843) enters the arc east of the bow.
  const w=withSounding([893,812]),s=w.ship;
  assert.ok(missingChartQuest(w.progress,s.region));
  const charts=structuredClone(w.progress.charts);
  assert.ok(cast(w,0));
  const scan=s.voyage.sounding!;
  assert.deepEqual(scan.reefIds,['潮门湾/reef/4']);
  assert.equal(scan.region,s.region);
  assert.equal(scan.until,9000);
  assert.equal(s.readyAt.soundReefs,25000);
  s.point[0]+=50;s.heading=Math.PI;s.anchorUntil=2000;step(w,50);
  assert.deepEqual(scan.origin,s.point);
  assert.equal(scan.heading,Math.PI);
  assert.deepEqual(sounding.soundingInView(s),[]);
  assert.deepEqual(scan.reefIds,['潮门湾/reef/4']);
  assert.deepEqual(w.progress.charts,charts);
  const reef=regions[s.region].places.find(p=>p.id==='潮门湾/reef/4')!;
  assert.equal(chartShowsPlace(w.progress,s.region,reef),false);
  assert.equal(cast(w,0),false);
});

for(const [seed,detectMs,impactMs] of [[79,400,2950],[166,600,4700]]){
  test('a moving sounding gives time to steer round an unlit reef on the Whale Ridge route, seed '+seed,t=>{
    const w=withSounding([5450,1100],0,'鲸脊海沟'),s=w.ship;
    w.progress.visited.push(s.region);
    Object.assign(s,{speed:30,helm:0,seed,latch:null});
    s.voyage.passage={random:1,remaining:9900,bag:[],recent:[],active:[]};
    assert.ok(cast(w,0));
    assert.deepEqual(s.voyage.sounding?.reefIds,[]);
    step(w,detectMs-50);
    assert.deepEqual(s.voyage.sounding?.reefIds,[]);
    step(w,50);
    assert.deepEqual(s.voyage.sounding?.reefIds,['鲸脊海沟/reef/8']);
    assert.match(s.message,/探.*暗礁/);
    const straight=structuredClone(w);
    step(straight,impactMs-detectMs-50);
    assert.equal(straight.ship.hp,12);
    step(straight,50);assert.equal(straight.ship.hp,6);
    steer(w,Math.PI/4);step(w,1000);steer(w,0);
    while(s.phase==='sailing'&&s.point[0]<5750&&s.voyage.ms<12000)step(w,50);
    assert.ok(s.point[0]>=5750);assert.equal(s.hp,12);
    assert.equal(chartShowsPlace(w.progress,s.region,regions[s.region].places.find(p=>p.id==='鲸脊海沟/reef/8')!),false);
    t.diagnostic('detected at '+detectMs+' ms, straight impact at '+impactMs+' ms, detour passed at '+(s.voyage.ms-1000)+' ms');
  });
}

test('turning sweeps both sides of a channel without duplicate alerts, and pause freezes the eight-second window',()=>{
  const w=withSounding([7450,1090],Math.PI/4,'断桅群礁'),s=w.ship;
  s.anchorUntil=20000;
  assert.ok(cast(w,0));
  const scan=s.voyage.sounding!;
  assert.deepEqual(scan.reefIds,['断桅群礁/reef/4']);
  s.heading=-Math.PI/4;step(w,50);
  assert.deepEqual(scan.reefIds,['断桅群礁/reef/4','断桅对礁']);
  assert.deepEqual(sounding.soundingInView(s),['断桅对礁']);
  s.message='另一条航行消息';s.heading=Math.PI/4;step(w,50);
  assert.equal(s.message,'另一条航行消息');assert.equal(scan.reefIds.length,2);
  const before=structuredClone(scan);
  s.phase='paused';step(w,30000);
  assert.deepEqual(sounding.activeSounding(s),before);
  s.phase='sailing';step(w,7899);
  assert.equal(sounding.activeSounding(s)?.until,9000);
  step(w,1);
  assert.equal(s.voyage.sounding,undefined);
  assert.equal(s.readyAt.soundReefs,25000);
});

test('a legacy island snapshot resumes the sweep at the ship without resetting known reefs or the clock',()=>{
  const w=withSounding([893,812]),s=w.ship;
  assert.ok(cast(w,0));
  Object.assign(s,{phase:'ashore',berth:'青帆集',point:[440,2550],heading:Math.PI/2});
  s.voyage.ms=6000;
  const store:Storage={length:1,key:()=>null,clear(){},setItem(){},removeItem(){},
    getItem:key=>key==='fog-harbor-world-v1'?JSON.stringify(w):null};
  const restored=loadWorld(store),ship=restored.ship;
  assert.deepEqual(ship.voyage.sounding,{region:s.region,origin:s.point,heading:s.heading,until:9000,reefIds:['潮门湾/reef/4']});
  step(restored,10000);
  assert.ok(board(restored));assert.ok(castOff(restored));
  ship.anchorUntil=20000;step(restored,2999);
  assert.ok(sounding.activeSounding(ship));
  step(restored,1);assert.equal(sounding.activeSounding(ship),undefined);
  assert.equal(ship.readyAt.soundReefs,25000);
});

test('a breaker can clear a still-unlit reef during the eight-second sounding, without revealing it on the chart',()=>{
  const w=withSounding([893,812]),s=w.ship;
  s.loadout[1]='breaker';s.inventory.breaker=1;
  assert.equal(cast(w,1),false);
  assert.equal(s.inventory.breaker,1);
  assert.ok(cast(w,0));
  const expired=structuredClone(w);expired.ship.voyage.ms=9000;
  assert.equal(cast(expired,1),false);
  // The contact remains in the forward half of the ship but outside the new, narrower scan cone.
  s.anchorUntil=12000;s.heading=-Math.PI/3;step(w,7000);
  assert.deepEqual(sounding.soundingInView(s),[]);
  assert.ok(cast(w,1));
  assert.deepEqual(s.voyage.cleared,['潮门湾/reef/4']);
  assert.equal(s.inventory.breaker,0);
  const reef=regions[s.region].places.find(p=>p.id==='潮门湾/reef/4')!;
  assert.equal(chartShowsPlace(w.progress,s.region,reef),false);
});

test('sounding includes contact on both 45-degree rays and at 120 units, with clear water just outside',()=>{
  const positions:{point:Point;hit:boolean}[]=[
    {point:[1009,752],hit:true}, {point:[1009,751.99],hit:false},
    {point:[999,980],hit:true}, {point:[999,980.01],hit:false},
    {point:[890,843],hit:true}, {point:[889.99,843],hit:false},
  ];
  for(const {point,hit} of positions){
    const w=withSounding(point);
    assert.ok(cast(w,0));
    assert.deepEqual(w.ship.voyage.sounding!.reefIds,hit?['潮门湾/reef/4']:[],String(point));
    if(!hit)assert.match(w.ship.message,/水深充足/);
  }
});

test('sounding follows the heading at the cast and omits cleared reefs',()=>{
  const aft=withSounding([1080,858]);
  assert.ok(cast(aft,0));
  assert.deepEqual(aft.ship.voyage.sounding!.reefIds,[]);
  const west=withSounding([1080,858],Math.PI);
  assert.ok(cast(west,0));
  assert.deepEqual(west.ship.voyage.sounding!.reefIds,['潮门湾/reef/4']);

  const bay=withSounding([1590,500],0,village);
  bay.ship.voyage.cleared.push('西湾南礁');
  assert.ok(cast(bay,0));
  assert.deepEqual(bay.ship.voyage.sounding!.reefIds,['西湾北礁']);
  bay.ship.voyage.ms=25000;
  bay.ship.voyage.cleared.push('西湾北礁');
  assert.ok(cast(bay,0));
  assert.deepEqual(bay.ship.voyage.sounding!.reefIds,[]);
  assert.match(bay.ship.message,/水深充足/);
});

test('crossing to another sea clears local marine effects and keeps their sailing cooldowns',()=>{
  const w=withSounding([2999,500],0,village),s=w.ship;
  // Keep a storm at the mouth from sinking the ship before the cooldown check.
  s.seed=2;
  w.progress.quests['main-first']='claimed';
  w.progress.aids.push('grapple');s.loadout[1]='grapple';
  s.voyage.passage={random:4,remaining:300,bag:[],recent:[],
    active:[{kind:'mailbag',point:[2950,500],expiresAt:5000}]};
  assert.ok(cast(w,0));assert.ok(cast(w,1));
  s.speed=30;s.helm=0;s.anchorUntil=9000;
  step(w,200);
  assert.equal(s.region,'潮门湾');
  assert.equal(s.voyage.sounding,undefined);
  assert.equal(s.voyage.grappleMarker,undefined);
  assert.equal(s.readyAt.soundReefs,25000);
  assert.equal(s.readyAt.grapple,21000);
});

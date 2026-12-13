import assert from 'node:assert/strict';
import test from 'node:test';
import { depart, newWorld } from '../src/world/harbor.ts';
import { missingChartQuest } from '../src/world/quests.ts';
import { cast, step } from '../src/world/sailing.ts';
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
  s.point[0]+=50;s.heading=Math.PI;
  assert.deepEqual(scan.origin,[893,812]);
  assert.equal(scan.heading,0);
  assert.deepEqual(w.progress.charts,charts);
  const reef=regions[s.region].places.find(p=>p.id==='潮门湾/reef/4')!;
  assert.equal(chartShowsPlace(w.progress,s.region,reef),false);
  assert.equal(cast(w,0),false);
});

test('a breaker can clear a still-unlit reef during the eight-second sounding, without revealing it on the chart',()=>{
  const w=withSounding([893,812]),s=w.ship;
  s.loadout[1]='breaker';s.inventory.breaker=1;
  assert.equal(cast(w,1),false);
  assert.equal(s.inventory.breaker,1);
  assert.ok(cast(w,0));
  const expired=structuredClone(w);expired.ship.voyage.ms=9000;
  assert.equal(cast(expired,1),false);
  s.voyage.ms=8000;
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

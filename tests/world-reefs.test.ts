import assert from 'node:assert/strict';
import test from 'node:test';
import { reefAt, regions, village, waterLamp, westBayLamp } from '../src/world/atlas.ts';
import { depart, newWorld } from '../src/world/harbor.ts';
import { cast, flash, step } from '../src/world/sailing.ts';
import { chartShowsPlace, observe } from '../src/world/survey.ts';
import type { Point } from '../src/world/types.ts';

const bay=regions[village], shoal:Point=[1680,546], fairway:Point=[1680,500];
function trial(){
  const w=newWorld('easy');
  depart(w);
  w.ship.point=[...fairway];
  return w;
}

test('unlit submerged water is absent from sight, survey, old charts and breaker targeting',()=>{
  const w=trial(),reef=reefAt(bay,shoal)!;
  assert.ok(reef);
  assert.equal(reefAt(bay,fairway),undefined);
  observe(w.progress,village,shoal,620);
  assert.ok(!w.progress.charts[village].places.includes(reef.id));
  w.progress.charts[village].places.push(reef.id);
  w.progress.lights['北风灯']='lit';
  assert.equal(chartShowsPlace(w.progress,village,reef),false);
  w.ship.loadout[0]='breaker';w.ship.inventory.breaker=1;
  w.ship.point=[1600,546];w.ship.heading=0;
  assert.equal(cast(w,0),false);
  assert.equal(w.ship.inventory.breaker,1);
});

test('entering a hidden area costs actual hull once, even away from its centre, and a lethal hit keeps its cause',()=>{
  const w=trial(),s=w.ship;
  s.point=[1712,546];
  step(w,50);
  assert.equal(s.hp,7);
  assert.match(s.message,/撞到未知暗礁.*损失 5 点/);
  assert.equal(s.voyage.reefImpact?.damage,5);
  step(w,500);
  assert.equal(s.hp,7);
  s.point=[...fairway];step(w,50);
  s.hp=2;s.point=[...shoal];step(w,50);
  assert.equal(s.phase,'lost');
  assert.match(s.message,/撞到未知暗礁.*损失 2 点/);
  assert.equal(s.voyage.groundings,2);
});

test('lighting the local beacon reveals the surveyed field on that shore and makes a later hit less severe',()=>{
  const w=trial(),s=w.ship,reef=reefAt(bay,shoal)!;
  observe(w.progress,village,shoal);
  assert.equal(waterLamp(bay,shoal)?.id,westBayLamp.id);
  s.point=[...westBayLamp.point];s.voyage.ms=2000;
  assert.ok(flash(w));
  assert.equal(chartShowsPlace(w.progress,village,reef),true);
  s.point=[...shoal];step(w,50);
  assert.equal(s.hp,9);
  assert.match(s.message,/撞到已照明暗礁.*损失 3 点/);
  s.point=[...fairway];step(w,50);
  s.shield=true;s.point=[...shoal];step(w,50);
  assert.equal(s.hp,9);assert.equal(s.shield,false);
});

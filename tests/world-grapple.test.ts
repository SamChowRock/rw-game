import assert from 'node:assert/strict';
import test from 'node:test';
import { depart, newWorld } from '../src/world/harbor.ts';
import { usePassageFind, type PassageEvent } from '../src/world/passage-events.ts';
import { cast } from '../src/world/sailing.ts';
import type { Point } from '../src/world/types.ts';

function withGrapple(active:PassageEvent[], point:Point=[820,500]) {
  const w=newWorld('normal');
  depart(w);
  w.progress.aids.push('grapple');
  w.ship.loadout[0]='grapple';
  w.ship.point=point;
  w.ship.voyage.ms=1000;
  w.ship.voyage.passage={random:12,remaining:250,bag:[],recent:[],active};
  return w;
}

test('the grapple pulls only the nearest eligible object and pays the full cargo reward once',()=>{
  const mail:PassageEvent={kind:'mailbag',point:[940,500],expiresAt:2000};
  const cargo:PassageEvent={kind:'cargo',point:[820,390],expiresAt:2000,cargoItem:'net',fragment:'bracing'};
  const fisher:PassageEvent={kind:'fisher',point:[830,500],expiresAt:2000};
  const w=withGrapple([mail,cargo,fisher]),s=w.ship;
  assert.ok(cast(w,0));
  assert.deepEqual(s.voyage.passage!.active,[mail,fisher]);
  assert.deepEqual(s.point,[820,500]);
  assert.deepEqual(s.voyage.grappleMarker?.target,[820,390]);
  assert.deepEqual(s.voyage.grappleMarker?.origin,[820,500]);
  assert.equal(s.voyage.grappleMarker?.region,s.region);
  assert.ok(s.voyage.grappleMarker!.until>s.voyage.ms);
  assert.equal(s.coins,1);
  assert.equal(s.inventory.net,1);
  assert.deepEqual(s.fragments.bracing,[s.region]);
  assert.deepEqual(w.progress.sightings,[{kind:'cargo',region:s.region}]);
  assert.match(s.message,/缠网浮标/);
  assert.equal(s.readyAt.grapple,21000);
  assert.equal(cast(w,0),false);
  assert.equal(s.coins,1);
});

test('a full barrel and an expired mailbag leave the grapple ready until a catch comes in range',()=>{
  const barrel:PassageEvent={kind:'supplyBarrel',point:[822,500],expiresAt:2000};
  const expired:PassageEvent={kind:'mailbag',point:[823,500],expiresAt:1000};
  const far:PassageEvent={kind:'mailbag',point:[975.01,500],expiresAt:2000};
  const w=withGrapple([barrel,expired,far]),s=w.ship;
  assert.equal(cast(w,0),false);
  assert.equal(s.readyAt.grapple,undefined);
  assert.ok(!Object.hasOwn(s.voyage,'grappleMarker'));
  assert.equal(s.voyage.passage!.active.length,3);
  far.point=[975,500];
  assert.ok(cast(w,0));
  assert.equal(s.voyage.score,40);
  assert.deepEqual(s.voyage.grappleMarker?.target,[975,500]);
  assert.deepEqual(s.voyage.passage!.active,[barrel,expired]);
  assert.equal(usePassageFind(w),false);
});

test('a grappled barrel uses the fitted hold limit and preserves partially consumed rations',()=>{
  const w=withGrapple([{kind:'supplyBarrel',point:[740,500],expiresAt:3000}]),s=w.ship;
  s.tier=1;s.supplies=58;s.used=.75;
  assert.ok(cast(w,0));
  assert.equal(s.supplies,60);
  assert.equal(s.used,.75);
  assert.deepEqual(s.voyage.passage!.active,[]);
  assert.equal(s.coins,0);
});

test('grappling skips a nearer object behind even the tip of a headland or a collinear beach edge',()=>{
  const approaches:{from:Point;blocked:Point;reachable:Point}[]=[
    {from:[150,389.25],blocked:[171,389.25],reachable:[150,309.25]},
    {from:[129,494],blocked:[170,494],reachable:[129,574]},
  ];
  for(const {from,blocked,reachable} of approaches){
    const mail:PassageEvent={kind:'mailbag',point:blocked,expiresAt:2000};
    const cargo:PassageEvent={kind:'cargo',point:reachable,expiresAt:2000,cargoItem:'ray'};
    const w=withGrapple([mail,cargo],from);
    assert.ok(cast(w,0));
    assert.deepEqual(w.ship.voyage.grappleMarker?.target,reachable);
    assert.equal(w.ship.inventory.ray,1);
    assert.equal(w.ship.voyage.score,0);
    assert.deepEqual(w.ship.voyage.passage!.active,[mail]);
  }
});

test('passing wildlife, boats and nets are never grapple targets',()=>{
  const w=withGrapple([
    {kind:'terns',point:[820,501],expiresAt:2000},
    {kind:'fisher',point:[820,502],expiresAt:2000},
    {kind:'net',point:[820,503],expiresAt:2000},
  ]);
  assert.equal(cast(w,0),false);
  assert.match(w.ship.message,/可打捞|可收取/);
  assert.equal(w.ship.readyAt.grapple,undefined);
  assert.equal(w.ship.voyage.passage!.active.length,3);
});

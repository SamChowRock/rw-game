import test from 'node:test';
import assert from 'node:assert/strict';
import { distance, regions, routeDistance, village } from '../src/world/atlas.ts';
import { depart, fit, newWorld } from '../src/world/harbor.ts';
import { cast, offRoute, steer, step } from '../src/world/sailing.ts';
import { activeSeaMonster } from '../src/world/sea-monster.ts';
import type { Point, World } from '../src/world/types.ts';
import { windFor } from '../src/world/wind.ts';

// Open water south of the eastbound fairway in Whale Ridge Trench.
function offshore(seed=17) {
  const w=newWorld('normal');
  assert.ok(fit(w,0,'sailfish'));
  assert.ok(depart(w));
  Object.assign(w.ship,{region:'鲸脊海沟',point:[4000,1500],seed,anchorUntil:120000});
  return w;
}
function awaitWake(w:World) {
  for(let i=0;i<150&&w.ship.voyage.seaMonster?.phase!=='wake';i++)step(w,100);
  const wake=w.ship.voyage.seaMonster;
  assert.ok(wake?.phase==='wake','sustained deviation brings a visible wake');
  return wake;
}

for(const [weather,seed,strength] of [['clear',234,2],['overcast',10,19],['storm',79,28]] as const){
  for(const phase of ['wake','chase'] as const){
    test(weather+' downwind sailing makes a '+phase+' retreat even on the starter rig',()=>{
      const w=offshore(seed),s=w.ship;
      awaitWake(w);
      if(phase==='chase')step(w,8000);
      const monster=activeSeaMonster(s)!;
      assert.equal(monster.phase,phase);
      const wind=windFor(w);
      assert.deepEqual([wind.type,wind.speed,wind.heading],[weather,strength,90]);
      s.anchorUntil=0;steer(w,0);
      const start=monster.point;
      step(w,500);
      if(phase==='chase')assert.ok(Math.abs(distance(monster.point,start)-12)<.01);
      step(w,1400);
      assert.equal(s.voyage.seaMonster?.phase,phase);
      step(w,100);
      assert.equal(s.voyage.seaMonster?.phase,'cooldown');
      assert.match(s.message,/顺风.*海怪/);
      assert.equal(s.hp,12);assert.equal(s.voyage.escaped,false);
      assert.equal(routeDistance(regions[s.region],s.point),400);
    });
  }
}

test('a brief helm release resets the wind run even between two enemy ticks',()=>{
  const w=offshore(234),s=w.ship;
  awaitWake(w);s.anchorUntil=0;steer(w,0);step(w,1000);
  steer(w,null);step(w,40);
  steer(w,0);step(w,1960);
  assert.equal(s.voyage.seaMonster?.phase,'wake');
  step(w,100);assert.equal(s.voyage.seaMonster?.phase,'cooldown');
  assert.match(s.message,/顺风.*海怪/);
});

test('automatic cruise can hold the same downwind run as the wake turns into a chase',()=>{
  const w=offshore(234),s=w.ship;
  awaitWake(w);step(w,7200);s.anchorUntil=0;
  s.cruise=[{region:s.region,point:[4500,1500]}];
  step(w,800);assert.equal(s.voyage.seaMonster?.phase,'chase');
  step(w,1100);assert.equal(s.voyage.seaMonster?.phase,'chase');
  step(w,100);assert.equal(s.voyage.seaMonster?.phase,'cooldown');
  assert.match(s.message,/顺风.*海怪/);
});

test('wind escape requires sailing within 45 degrees of downwind under active wind',()=>{
  for(const [angle,helm,anchored,escapes] of [
    [45,true,false,true],[46,true,false,false],[90,true,false,false],[180,true,false,false],
    [0,false,false,false],[0,true,true,false],
  ] as const){
    const w=offshore(234),s=w.ship;
    awaitWake(w);if(!anchored)s.anchorUntil=0;
    s.heading=angle*Math.PI/180;steer(w,helm?s.heading:null);step(w,2100);
    assert.equal(s.voyage.seaMonster?.phase,escapes?'cooldown':'wake',String([angle,helm,anchored]));
  }
});

test('offshore warnings vary by voyage and leave a grace period on every sustained deviation',()=>{
  const times=new Set<number>();
  for(const seed of [6,17,28,39,50,61]){
    const w=offshore(seed),s=w.ship;
    step(w,5000);
    s.point=[4000,1100];step(w,20000);
    assert.equal(s.hp,12);assert.equal(s.voyage.seaMonster,undefined);
    s.point=[4000,1500];const began=s.voyage.ms;
    const wake=awaitWake(w),delay=s.voyage.ms-began;
    assert.ok(delay>=6000&&delay<=14100);
    assert.ok(distance(s.point,wake.point)>50&&distance(s.point,wake.point)<155);
    times.add(delay);
  }
  assert.ok(times.size>1,'voyages have different warning times');
  const home=offshore();home.ship.region=village;home.ship.point=[810,165];
  step(home,60000);
  assert.equal(home.ship.voyage.seaMonster,undefined);assert.equal(home.ship.hp,12);
});

test('correcting toward the route during the wake escapes even before regaining the lane',()=>{
  const w=offshore(),s=w.ship,region=regions[s.region];
  awaitWake(w);
  steer(w,-Math.PI/2);step(w,4900);
  assert.ok(offRoute(region,s.point));
  assert.ok(routeDistance(region,s.point)<=360);
  assert.equal(s.voyage.seaMonster?.phase,'cooldown');
  assert.match(s.message,/水迹|海怪/);
  assert.equal(s.hp,12);
});

test('a stock ship facing away in a storm has time to turn back from a drift',()=>{
  const w=newWorld('hard'),s=w.ship;
  assert.ok(depart(w));
  Object.assign(s,{region:'潮门湾',point:[535,655],heading:-Math.PI/2,seed:17});
  awaitWake(w);
  step(w,500);
  const headwind=structuredClone(w);
  steer(headwind,Math.PI/2);step(headwind,7500);
  assert.equal(headwind.ship.voyage.seaMonster?.phase,'chase');
  steer(w,Math.PI/4);step(w,7500); // Oblique to the gale, still moving toward the fairway.
  assert.equal(s.hp,12);
  assert.equal(s.voyage.seaMonster?.phase,'cooldown');
  assert.match(s.message,/水迹散开/);
});

test('a monster visibly closes the gap, hits once, and gives the ship time before another encounter',()=>{
  const w=offshore(),s=w.ship;
  const wake=awaitWake(w);
  s.phase='paused';const held=structuredClone(wake);step(w,30000);
  assert.deepEqual(s.voyage.seaMonster,held);
  s.phase='sailing';step(w,7900);
  assert.equal(s.voyage.seaMonster?.phase,'wake');assert.equal(s.hp,12);
  step(w,100);
  const chase=activeSeaMonster(s);
  assert.ok(chase?.phase==='chase');const from:Point=[...chase.point];
  step(w,500);
  assert.ok(distance(from,chase.point)>20,'the pursuit is faster than the basic ship');
  assert.equal(s.hp,12);
  const fatal=structuredClone(w);fatal.ship.hp=2;
  for(let i=0;i<20&&s.hp===12;i++)step(w,100);
  step(fatal,2000);
  assert.equal(s.hp,10);assert.match(s.message,/海怪.*2/);
  assert.equal(fatal.ship.phase,'lost');assert.match(fatal.ship.message,/海怪/);
  step(w,29900);assert.equal(s.hp,10);assert.equal(s.voyage.seaMonster?.phase,'cooldown');
  assert.equal(s.voyage.escaped,false,'pirate evasion is a separate port achievement');
});

test('a marked fairway and a fast sail can each end a chase without hull damage',()=>{
  const w=offshore();awaitWake(w);step(w,8000);
  assert.equal(w.ship.voyage.seaMonster?.phase,'chase');
  const returning=structuredClone(w);
  returning.ship.point=[4000,1275];step(returning,100);
  assert.equal(returning.ship.voyage.seaMonster?.phase,'cooldown');
  assert.equal(returning.ship.hp,12);
  steer(w,0);assert.ok(cast(w,0));step(w,4300);
  assert.ok(offRoute(regions[w.ship.region],w.ship.point));
  assert.equal(w.ship.voyage.seaMonster?.phase,'cooldown');assert.equal(w.ship.hp,12);
});

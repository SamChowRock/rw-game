import test from 'node:test';
import assert from 'node:assert/strict';
import { baseSpeed, distance, landAt, portLocation, regions, village } from '../src/world/atlas.ts';
import { batteryShot } from '../src/world/encounters.ts';
import { depart, fit, newWorld } from '../src/world/harbor.ts';
import { cast, flash, nearbyRaft, steer, step } from '../src/world/sailing.ts';
import { passageCue } from '../src/world/passage-events.ts';
import type { Point } from '../src/world/types.ts';
import { steerAlong } from './world-pilot.ts';

const bearing = (from: Point, to: Point) => Math.atan2(to[1] - from[1], to[0] - from[0]);

for (const [port, offsetX] of [['松门港', 80], ['鹰嘴渡', -80]] as const) {
  const { region, place: quay } = portLocation(port);
  const site = regions[region].places.find(p => p.kind === 'fort')!;
  const waypoint: Point = [site.point[0] + offsetX, site.point[1]];

  for (const difficulty of ['easy', 'normal', 'hard'] as const) {
    test(`${region} on ${difficulty}: the fort responds to the captain’s approach and turn`, () => {
      const world = newWorld(difficulty), ship = world.ship;
      Object.assign(ship, { region, point: [...quay.point], berth: port, lastPort: port });
      world.progress.tutorial = true;
      world.progress.ports.push(port);
      world.progress.visited.push(region);
      assert.ok(depart(world));
      ship.seed = 22;

      // Correct the approach for any sideways drift while the landmark is ahead.
      while (ship.phase === 'sailing' && !ship.contact && ship.voyage.ms < 240000) {
        steerAlong(world, quay.point, waypoint);
        step(world, 100);
      }
      assert.equal(ship.contact?.phase, 'warning');
      const range = distance(ship.point, site.point);
      assert.ok(range > 87 && range <= 90);
      assert.equal(ship.hp, 12);
      step(world, 400); // Allow time to notice the marked impact.
      assert.ok(ship.contact && ship.contact.phase === 'warning');
      // The shortest approach reaches this decision just before the rig is at full speed.
      assert.ok(ship.speed >= .9 * baseSpeed && ship.speed <= baseSpeed);

      const straight = structuredClone(world);
      step(straight, 4500);
      assert.equal(straight.ship.phase, 'sailing');
      assert.equal(straight.ship.hp, 10);
      assert.equal(straight.ship.voyage.evadedShell, false);

      // Hold the single arrow pointing most directly away from the visible enemy.
      const away = bearing(ship.contact.position, ship.point), quarterTurn = Math.PI / 2;
      steer(world, Math.round(away / quarterTurn) * quarterTurn);
      step(world, 4500);
      assert.equal(ship.phase, 'sailing');
      assert.equal(ship.hp, 12);
      assert.equal(ship.voyage.evadedShell, true);
    });
  }
}

for (const region of ['北汊水道', '浮标群岛', '长礁海']) {
  test(region+' dispatches two pirates from separate bearings at the 450-unit boundary', () => {
    const w = newWorld('normal'), s = w.ship, r = regions[region];
    const berth = r.places.find(p => p.kind === 'pirate')!;
    assert.ok(fit(w,0,'sailfish'));
    assert.ok(depart(w));
    Object.assign(s, {region, point:[berth.point[0]-451,berth.point[1]], anchorUntil:60000});
    step(w,100);
    assert.equal(s.enemyId,null);
    s.point = [berth.point[0]-450,berth.point[1]];
    step(w,100);
    assert.equal(s.enemyId,berth.id);
    assert.equal(s.pirates.length,2);
    const [a,b] = s.pirates.map(p => p.position);
    assert.ok(Math.cos(bearing(s.point,a)-bearing(s.point,b)) < .01, 'at least a quarter turn separates the approaches');
    for(const p of s.pirates){
      assert.equal(p.phase,'chase');
      assert.equal(landAt(r,p.position),null);
    }
    step(w,500);
    for(const [i,origin] of [a,b].entries()){
      assert.ok(distance(s.pirates[i].position,s.point)<distance(origin,s.point));
    }

    const escaping = structuredClone(w);
    steer(escaping,-Math.PI/2);
    assert.ok(cast(escaping,0));
    step(escaping,4500);
    assert.equal(escaping.ship.hp,12);
    assert.equal(escaping.ship.voyage.escaped,false,'the patrol still has the ship inside the berth limit');
    assert.ok(escaping.ship.pirates.every(p=>p.phase==='chase'));
    step(w,4500);
    assert.equal(s.hp,11,'the first shot lands while the second is in flight');
    assert.equal(s.voyage.escaped,false);
    assert.deepEqual(s.pirates.map(p=>p.phase),['chase','chase']);
    step(w,2000);
    assert.equal(s.hp,10);
    assert.deepEqual(s.voyage.enemies[berth.id].hits,[0,0],'the ships circle at range without ramming');
    step(w,13000);
    assert.equal(s.hp,9,'a sustained pursuit includes a second salvo');
  });
}

test('only the distance from the berth ends a pursuit, even if a pirate falls behind',()=>{
  const w=newWorld('normal'),s=w.ship,r=regions['北汊水道'];
  const berth=r.places.find(p=>p.kind==='pirate')!;
  assert.ok(depart(w));
  const [x,y]=berth.point;
  Object.assign(s,{region:r.id,point:[x-450,y],anchorUntil:60000});
  step(w,100);
  const spread=structuredClone(w),other=spread.ship;
  s.point=[x-725,y];step(w,100);
  assert.deepEqual(s.pirates.map(p=>p.phase),['chase','chase']);
  s.point=[x-726,y];step(w,100);
  assert.deepEqual(s.pirates.map(p=>p.phase),['return','return']);
  assert.ok(s.voyage.escaped);
  step(w,12000);
  assert.equal(s.pirates.length,0,'both boats make it home');
  s.point=[x-450,y];step(w,1000);
  assert.equal(s.pirates.length,0,'the same patrol cannot launch twice this voyage');

  const [lead]=other.pirates;
  other.point=[lead.position[0]+550,lead.position[1]];step(spread,100);
  assert.deepEqual(other.pirates.map(p=>p.phase),['chase','chase']);
  other.point=[other.pirates[0].position[0]+551,lead.position[1]];step(spread,100);
  assert.deepEqual(other.pirates.map(p=>p.phase),['chase','chase']);
  assert.equal(other.voyage.escaped,false);
});

test('the offshore gun still opens fire at 90 and hits only within 12 of its marked impact',()=>{
  const w=newWorld('normal'),s=w.ship,r=regions['松门峡'];
  const fort=r.places.find(p=>p.kind==='fort')!;
  assert.ok(depart(w));
  Object.assign(s,{region:r.id,point:[fort.point[0]-91,fort.point[1]],anchorUntil:60000});
  step(w,100);assert.equal(s.enemyId,null);
  s.point=[fort.point[0]-90,fort.point[1]];
  step(w,100);assert.equal(s.contact?.phase,'warning');
  const miss=structuredClone(w);
  s.point=[s.point[0]-12,s.point[1]];
  miss.ship.point=[miss.ship.point[0]-12.1,miss.ship.point[1]];
  step(w,1800);step(miss,1800);
  assert.equal(s.hp,10);assert.equal(miss.ship.hp,12);
  assert.ok(miss.ship.voyage.evadedShell);
});

function lookout() {
  const fort = regions[village].places.find(p => p.kind === 'fort');
  assert.ok(fort, 'a hostile lookout guards the village main route');
  return fort;
}

function nearLookout(health = 12, lit = false) {
  const w = newWorld('normal'), fort = lookout();
  if (lit) w.progress.lights['湾口灯'] = 'lit';
  assert.ok(depart(w));
  Object.assign(w.ship, { point: [fort.point[0], 500], hp: health, seed: 22, anchorUntil: 60000 });
  step(w, 100);
  assert.equal(w.ship.enemyId, fort.id);
  return w;
}

test('staying inside successive dark barrages can sink an undamaged ship', () => {
  const w = nearLookout(), s = w.ship;
  step(w, 1000);
  assert.equal(s.hp, 10, 'the opening barrage costs two hull points on normal');
  step(w, 1900);
  assert.equal(s.hp, 7, 'the next marked impact causes its own damage');
  step(w, 5700);
  assert.equal(s.phase, 'lost');
  assert.equal(s.hp, 0);
});

test('an activated hull plate prevents the first lethal barrage without counting as a dodge', () => {
  const w = newWorld('normal'), s = w.ship;
  assert.ok(fit(w, 0, 'turtle'));
  assert.ok(depart(w));
  Object.assign(s, { point: [lookout().point[0], 500], hp: 2, anchorUntil: 60000 });
  step(w, 100);
  const bare = structuredClone(w);
  assert.ok(cast(w, 0));
  step(w, 1000);
  step(bare, 1000);
  assert.equal(bare.ship.phase, 'lost', 'fitting alone has no effect until the plate is activated');
  assert.equal(s.phase, 'sailing');
  assert.equal(s.hp, 2);
  assert.equal(s.shield, false);
  assert.equal(s.voyage.evadedShell, false);
  assert.match(s.message, /龟甲护板.*挡/);
  step(w, 1900);
  assert.equal(s.phase, 'lost', 'the next barrage needs a fresh plate or a dodge');
});

for (const [difficulty,opening] of [['easy',1],['normal',2],['hard',3]] as const) {
  test(`the west bay crossing can outrun the subsequent dark barrages on ${difficulty}`, () => {
    const w = newWorld(difficulty), s = w.ship, fort = lookout();
    const start = portLocation('西湾邮埠').place.point, finish = portLocation('引航港').place.point;
    const lamp = regions[village].places.find(p => p.id === '湾口灯')!;
    assert.ok(depart(w));
    s.seed = 22;
    assert.ok(fort.point[0] < lamp.point[0], 'outbound captains pass the island before the lamp');
    const launches: number[] = [];
    let firstHit = false, phase = s.contact?.phase;
    while (s.phase === 'sailing' && s.voyage.ms < 250000) {
      steerAlong(w, start, finish);
      step(w, 100);
      const c = s.contact;
      if (c) {
        assert.equal(nearbyRaft(w), undefined, 'there is room to finish a rescue before the next lesson');
        assert.ok(!passageCue(w)?.ready);
      }
      if (c && c.phase !== phase) {
        assert.equal(s.enemyId, fort.id);
        if (c.phase === 'warning') launches.push(c.since);
        if (c.phase === 'impact' && !firstHit) {
          assert.ok(s.point[0] < lamp.point[0] - 45);
          assert.equal(s.hp, 12-opening);
          assert.equal(s.voyage.evadedShell, false);
          firstHit = true;
        }
      }
      phase = c?.phase;
    }
    assert.equal(s.lastPort, '引航港');
    assert.ok(firstHit);
    assert.ok(launches.length >= 3, 'several dense rounds fit into a straight crossing');
    assert.equal(s.settlement?.health, 8-opening, 'opening damage and four points from the dark fog');
    assert.ok(w.progress.seals['引航港']?.includes('net'));
  });
}

test('a previously lit Bay Lamp leaves a slow, dodgeable single shot', () => {
  const w = nearLookout(12, true), s = w.ship;
  const launch = s.contact!.since, initial = [...s.contact!.target];
  steer(w, Math.PI / 2);
  step(w, 700);
  assert.deepEqual(s.contact!.target, s.point);
  assert.notDeepEqual(s.contact!.target, initial);
  steer(w, 0);
  step(w, 700);
  const locked = [...s.contact!.target];
  assert.deepEqual(locked, s.point);
  steer(w, -Math.PI / 2);
  step(w, 2500);
  assert.deepEqual(s.contact!.target, locked);
  assert.ok(distance(s.point, s.contact!.target) > 11);
  assert.equal(s.contact!.since, launch);
  step(w, 100);
  assert.equal(s.contact?.phase, 'impact');
  assert.equal(s.hp, 12);
  assert.ok(s.voyage.evadedShell);
});

test('a captain inside a marked outer splash has not dodged the barrage', () => {
  const w = nearLookout(), s = w.ship;
  step(w, 2000);
  const shot = batteryShot(w)!;
  assert.equal(shot.phase, 'locked');
  assert.equal(shot.targets.length, 3);
  const outer = shot.targets[0];
  assert.ok(distance(outer, shot.contact.target) > 11);
  s.point = [...outer];
  step(w, shot.remainingMs);
  assert.equal(s.contact?.phase, 'impact');
  assert.equal(s.voyage.evadedShell, false);
  assert.equal(s.hp, 7);
});

test('sailing clear ends the sparse volley and the lookout shore lets a novice turn back to open water', () => {
  const w = nearLookout(12, true), s = w.ship, fort = lookout();
  step(w, 2000);
  s.point = [fort.point[0] - 250, 500];
  step(w, 4000);
  assert.equal(s.contact, null);
  s.point = [...fort.point];
  step(w, 500);
  assert.equal(s.phase, 'sailing');
  assert.equal(s.contact, null);
  assert.equal(s.hp, 12);
  steer(w, -Math.PI / 2);
  step(w, 5000);
  assert.ok(distance(s.point, fort.point) > 45);
});

test('a fast sail crossing still takes the opening hit in the dark', () => {
  const w = newWorld('normal'), s = w.ship;
  assert.ok(fit(w, 0, 'sailfish')); assert.ok(depart(w));
  s.point = [lookout().point[0] - 160, 500]; s.speed = baseSpeed; s.anchorUntil = 10000;
  steer(w, 0); assert.ok(cast(w, 0)); step(w, 2200);
  assert.equal(s.hp, 10);
  assert.ok(s.point[0] < regions[village].places.find(p => p.id === '湾口灯')!.point[0]);
});

for (const [at, rating] of [[2000, 'perfect'], [2900, 'lit']] as const) {
  test(`a ${rating} Bay Lamp signal relieves an ongoing barrage immediately`, () => {
    const w = newWorld('normal'), s = w.ship;
    assert.ok(depart(w));
    s.point = [1475, 482]; s.anchorUntil = 60000;
    step(w, at);
    assert.equal(s.hp, 10);
    assert.equal(batteryShot(w)?.targets.length, 3);
    assert.ok(flash(w)); assert.equal(w.progress.lights['湾口灯'], rating);
    assert.equal(batteryShot(w)?.targets.length, 1);
    assert.equal(s.contact?.phase, 'warning');
    assert.equal(s.contact?.since, at, 'any pending dense shot is withdrawn');
    assert.match(s.message, /炮火/);
    step(w, 3900); assert.equal(s.contact?.phase, 'warning');
    step(w, 100); assert.equal(s.contact?.phase, 'impact');
    assert.equal(s.hp, 8, 'the new single shot uses the lit-lamp damage');
  });
}

test('lighting the lamp after the last barrage lands leaves the water clear', () => {
  const w = newWorld('normal'), s = w.ship;
  assert.ok(depart(w));
  s.point = [1445, 482]; s.anchorUntil = 60000;
  step(w, 1100);
  // Alternate between two spots outside each other's splash but inside the gun's range.
  for(let round=2;round<=8;round++){
    step(w, 1000);
    assert.equal(batteryShot(w)?.phase, 'locked');
    s.point=[round%2===0?1475:1445,482];
    step(w, 900);
  }
  assert.equal(s.contact?.phase, 'impact'); assert.equal(batteryShot(w)?.round, 8);
  assert.equal(s.hp, 10);
  assert.ok(flash(w));
  assert.equal(s.contact, null);
  step(w, 5000);
  assert.equal(s.contact, null);
});

// These are navigable points on the chapter approaches, outside the beaches and reefs.
for(const [region,point,normalDamage] of [
  ['裂冰峡',[1560,1380],4],['珊瑚泻湖',[1225,1210],3],
  ['长雷洋',[1510,1270],4],['回风海',[1650,1200],4],
] as const)for(const [difficulty,adjustment] of [['easy',-1],['normal',0],['hard',1]] as const){
  test(region+' '+difficulty+' 主航道的连射能从满船体打沉，龟甲只挡一轮',()=>{
    const damage=normalDamage+adjustment;
    const w=newWorld(difficulty),s=w.ship;
    assert.ok(fit(w,0,'turtle'));assert.ok(depart(w));
    Object.assign(s,{region,point:[...point],anchorUntil:60000});
    step(w,100);
    assert.ok(batteryShot(w),region+' enters the battery firing lane');
    const guarded=structuredClone(w);
    assert.ok(cast(guarded,0));
    for(let i=1;i<=Math.ceil(12/damage);i++){
      for(let ms=0;ms<5000&&s.hp===12-(i-1)*damage;ms+=100){
        step(w,100);step(guarded,100);
      }
      assert.equal(s.hp,Math.max(0,12-i*damage));
      assert.equal(guarded.ship.hp,12-(i-1)*damage);
    }
    assert.equal(s.phase,'lost');assert.equal(guarded.ship.phase,'sailing');
    assert.equal(guarded.ship.shield,false);
  });
}

for(const [region,point,heading,damage] of [
  ['长雷洋',[1510,1270],0,4],['回风海',[1650,1200],-Math.PI/2,4],['珊瑚泻湖',[1225,1210],0,3],
] as const){
  test(region+' 红圈锁定后从低速起步，快帆能在同样风况下抢出落点',()=>{
    const w=newWorld('normal'),s=w.ship;
    assert.ok(fit(w,0,'sailfish'));assert.ok(depart(w));
    Object.assign(s,{region,point:[...point],heading,seed:1});
    step(w,700);assert.equal(batteryShot(w)?.phase,'locked');
    const boosted=structuredClone(w);
    steer(w,heading);steer(boosted,heading);assert.ok(cast(boosted,0));
    step(w,1400);step(boosted,1400);
    assert.equal(s.hp,12-damage);assert.equal(boosted.ship.hp,12);
    assert.ok(boosted.ship.voyage.evadedShell);
  });
}

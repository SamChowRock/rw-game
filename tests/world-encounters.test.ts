import test from 'node:test';
import assert from 'node:assert/strict';
import { baseSpeed, distance, sight, portLocation, regions, village } from '../src/world/atlas.ts';
import { depart, newWorld } from '../src/world/harbor.ts';
import { nearbyRaft, steer, step } from '../src/world/sailing.ts';
import { passageCue } from '../src/world/passage-events.ts';
import type { Point } from '../src/world/types.ts';
import { steerAlong } from './world-pilot.ts';

// Aim for open water on the charted flank. At 30 units/s the first two
// approaches pass the pirates before they can close, even without turning.
const passages = [
  ['北汊口', 'pirate', -80, 0, 0],
  ['浮标站', 'pirate', 0, -65, 0],
  ['礁南站', 'pirate', 0, -80, 1],
  ['松门港', 'fort', 80, 0, 2],
  ['鹰嘴渡', 'fort', -80, 0, 2],
] as const;

const bearing = (from: Point, to: Point) => Math.atan2(to[1] - from[1], to[0] - from[0]);

for (const [port, kind, offsetX, offsetY, straightDamage] of passages) {
  const { region, place: quay } = portLocation(port);
  const site = regions[region].places.find(p => p.kind === kind)!;
  const waypoint: Point = [site.point[0] + offsetX, site.point[1] + offsetY];
  const alertPhase = kind === 'fort' ? 'warning' : 'chase';

  for (const difficulty of ['easy', 'normal', 'hard'] as const) {
    test(`${region} on ${difficulty}: the ${kind} responds to the captain’s approach and turn`, () => {
      const world = newWorld(difficulty), ship = world.ship;
      Object.assign(ship, { region, point: [...quay.point], berth: port, lastPort: port });
      world.progress.tutorial = true;
      world.progress.ports.push(port);
      world.progress.visited.push(region);
      assert.ok(depart(world));
      ship.seed = 22;

      // Correct the approach for any sideways drift while the landmark is ahead.
      while (ship.phase === 'sailing' && !ship.contact && ship.voyage.ms < 90000) {
        steer(world, bearing(ship.point, waypoint));
        step(world, 100);
      }
      assert.equal(ship.contact?.phase, alertPhase);
      const range = distance(ship.point, site.point);
      assert.ok(range > 87 && range <= 90);
      assert.equal(ship.hp, 12);
      step(world, 400); // Allow time to notice the black sail or the marked impact.
      assert.ok(ship.contact && ship.contact.phase === alertPhase);
      // The shortest approach reaches this decision just before the rig is at full speed.
      assert.ok(ship.speed >= .95 * baseSpeed && ship.speed <= baseSpeed);

      const straight = structuredClone(world);
      step(straight, 4500);
      assert.equal(straight.ship.phase, 'sailing');
      assert.equal(straight.ship.hp, 12 - straightDamage);
      assert.equal(straight.ship.voyage.escaped, kind === 'pirate' && straightDamage === 0);
      assert.equal(straight.ship.voyage.evadedShell, false);

      if (kind === 'pirate') {
        const coasting = structuredClone(world);
        steer(coasting, null);
        step(coasting, 4500);
        assert.equal(coasting.ship.hp, 11, 'the pirate catches a captain who releases the helm');
        assert.equal(coasting.ship.voyage.escaped, false);
      }

      // Hold the single arrow pointing most directly away from the visible enemy.
      const away = bearing(ship.contact.position, ship.point), quarterTurn = Math.PI / 2;
      steer(world, Math.round(away / quarterTurn) * quarterTurn);
      step(world, 4500);
      assert.equal(ship.phase, 'sailing');
      assert.equal(ship.hp, 12);
      assert.equal(kind === 'fort' ? ship.voyage.evadedShell : ship.voyage.escaped, true);
    });
  }
}

function lookout() {
  const fort = regions[village].places.find(p => p.kind === 'fort');
  assert.ok(fort, 'a hostile lookout guards the village main route');
  return fort;
}

function nearLookout(health = 12) {
  const w = newWorld('normal'), fort = lookout();
  assert.ok(depart(w));
  Object.assign(w.ship, { point: [fort.point[0], 500], hp: health, seed: 22, anchorUntil: 60000 });
  step(w, 100);
  assert.equal(w.ship.enemyId, fort.id);
  return w;
}

for (const difficulty of ['easy', 'normal', 'hard'] as const) {
  test(`the full-speed west bay crossing clears the lookout after two rounds on ${difficulty}`, () => {
    const w = newWorld(difficulty), s = w.ship, fort = lookout();
    const start = portLocation('西湾邮埠').place.point, finish = portLocation('引航港').place.point;
    const lamp = regions[village].places.find(p => p.id === '湾口灯')!;
    assert.ok(depart(w));
    s.seed = 22;
    const launches: number[] = [], impacts: number[] = [];
    let phase = s.contact?.phase;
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
        assert.ok(s.point[0] > lamp.point[0] + 200 && s.point[0] < finish[0] - sight);
        if (c.phase === 'warning') launches.push(c.since);
        if (c.phase === 'impact') impacts.push(c.since);
      }
      phase = c?.phase;
    }
    assert.equal(s.lastPort, '引航港');
    assert.equal(launches.length, 2);
    assert.equal(impacts.length, launches.length);
    for (let i = 0; i < launches.length; i++) {
      assert.equal(impacts[i] - launches[i], 4000);
      if (i) assert.equal(launches[i] - impacts[i - 1], 1400);
    }
    assert.equal(s.settlement?.health, 8, 'only the unlit fog bank damaged the ship');
    assert.ok(w.progress.seals['引航港']?.includes('net'));
  });
}

test('the shell follows the turning ship, then leaves a fixed landing spot with time to escape', () => {
  const w = nearLookout(), s = w.ship;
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

test('three stationary hits cost at most one hull point, always spare the last point, and never count as dodges', () => {
  for (const health of [12, 1]) {
    const w = nearLookout(health), s = w.ship;
    for (let shot = 1; shot <= 3; shot++) {
      step(w, 4000);
      assert.equal(s.contact?.phase, 'impact');
      assert.equal(s.hp, Math.max(1, health - 1));
      assert.equal(s.voyage.evadedShell, false);
      step(w, 1400);
      assert.equal(s.contact?.phase, shot < 3 ? 'warning' : undefined);
    }
    s.point = [lookout().point[0] + 280, 500];
    step(w, 500);
    s.point = [lookout().point[0], 500];
    step(w, 7000);
    assert.equal(s.contact, null);
    assert.equal(s.phase, 'sailing');
  }
});

test('sailing clear ends the volley and the lookout shore lets a novice turn back to open water', () => {
  const w = nearLookout(), s = w.ship, fort = lookout();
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

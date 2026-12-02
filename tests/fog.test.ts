import { sailTo } from './pilot.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { advance,lightLanes,steering,fogEntry, health, initial, voyageGates, voyages, voyageRules } from '../src/game/game.ts';
import { channel,aligned } from '../src/game/channels.ts';
import { stages } from '../src/game/campaign.ts';
import { newLogbook, recordVoyage, readLogbook } from '../src/game/save.ts';

for (const difficulty of ['easy','normal','hard'] as const) {
  test(difficulty + ' 入雾扣四点生命，点亮免伤且刷新不会重复结算', () => {
    // Start on an easterly course so one second of travel advances one second along the chart.
    const start = advance({...initial('rescue', 1, undefined, difficulty),phase:'paused'}, {type:'resume', now:0});
    const duration = voyageRules(start).duration;
    const entry = fogEntry(start, 0) * duration;
    const before = advance(start, {type:'frame', now:entry-1});
    assert.equal(health(before), 12);
    const hit = advance(before, {type:'frame', now:entry});
    assert.equal(health(hit), 8);
    const saved = readLogbook(JSON.stringify(recordVoyage(newLogbook(), hit))).voyage;
    const resumed = advance(saved,{type:'resume',now:0});
    assert.equal(health(advance(resumed,{type:'frame',now:1})),8);
    const lit = sailTo(start,duration*.15,0,true);
    assert.equal(health(sailTo(lit,entry,0)),12);
  });
}

test('长帧穿过三片未驱散的雾即耗尽生命', () => {
  const start = advance(initial('calm'), {type:'resume', now:0});
  const lost = advance(start,{type:'frame',now:voyages.calm.duration});
  assert.deepEqual([lost.nextFog,health(lost),lost.phase], [3,0,'lost']);
});

test('十关航标都在可航水道，错道点灯后任意船位穿雾均受伤一次', () => {
  for (let level = 1; level <= 10; level++) {
    const start = advance({...initial('rescue',level),phase:'paused'}, {type:'resume',now:0});
    const layout = stages[level-1].lights;
    layout.forEach((lane,i)=>assert.ok(channel(level,voyageGates(start)[i]).lanes.includes(lane)));
    const duration = voyageRules(start).duration;
    const time = voyageGates(start)[0] * duration;
    const entry = fogEntry(start,0) * duration;
    for (const lane of [-1,-.75,-.5,-.25,0,.25,.5,.75,1]) {
      let ship={...start,elapsed:time,motionTime:time,last:time,lane:0,turn:{at:time,position:lane,velocity:0},nextEncounter:stages[level-1].route.filter(e=>e.at<=voyageGates(start)[0]).length};
      if (!lightLanes(ship,0).some(target=>aligned(level,voyageGates(start)[0],steering(ship).position,target))) {
        ship = advance(ship, {type:'flash',now:time});
        assert.deepEqual(ship.marks, []);
      }
      // Begin immediately outside the fog to isolate its damage from earlier docking or reefs.
      ship={...ship,elapsed:entry-1,last:entry-1,motionTime:entry-1,marks:['miss'],
        nextEncounter:stages[level-1].route.filter(event=>event.at*duration<entry).length};
      const before = health(ship);
      ship = advance(ship, {type:'frame',now:entry});
      assert.equal(ship.nextFog,1);
      assert.ok(health(ship)<=before-4);
      assert.equal(health(advance(ship,{type:'frame',now:entry+1})),health(ship));
    }
  }
});

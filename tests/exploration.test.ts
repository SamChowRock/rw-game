import { sailTo } from './pilot.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { initial, advance, visibility,voyageRules } from '../src/game/game.ts';
import { charted, visitedLines } from '../src/game/exploration.ts';
import { newLogbook, readLogbook, recordVoyage } from '../src/game/save.ts';

test('视野扫过邻道即记入海图，远处航标在发现前隐藏，离开与刷新后仍可见', () => {
  const depart = advance(initial('rescue'),{type:'resume',now:0});
  assert.equal(visibility(depart)(.32,.5),false);
  const first = sailTo(depart,.15*voyageRules(depart).duration,0);
  
  assert.ok(charted(first.chart,.15,0));
  assert.equal(charted(first.chart,.15,1),false);
  const later = sailTo(first,.32*voyageRules(depart).duration,0);
  assert.equal(visibility(later)(.15,0),true);
  assert.equal(visibility(later)(.87,-1),false);
  assert.ok(visitedLines(1,later.chart).length>=1);
  const restored = readLogbook(JSON.stringify(recordVoyage(newLogbook(),later)));
  const retry = initial('rescue',1,undefined,'normal',restored.charts[0]);
  assert.ok(visibility(retry)(.15,0));
  assert.equal(visibility(retry)(.87,-1),false);
  assert.equal(visibility(initial('rescue',2,undefined,'normal',restored.charts[1]))(.32,.5),false);
});

test('练习测绘同一片海域，原有救援航程和背包继续保留', () => {
  const book=newLogbook();
  const practice=sailTo(advance(initial('calm'),{type:'resume',now:0}),6500*6,0);
  const saved=recordVoyage(book,practice);
  assert.equal(saved.voyage.mode,'rescue');
  assert.equal(saved.voyage.elapsed,0);
  assert.deepEqual(saved.voyage.inventory,book.voyage.inventory);
  assert.ok(visibility(saved.voyage)(.26,0));
});

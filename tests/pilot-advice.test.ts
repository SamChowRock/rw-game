import test from 'node:test';
import assert from 'node:assert/strict';
import { newWorld, fit, depart, arrive } from '../src/world/harbor.ts';
import { pilotAnswer } from '../src/world/pilot-advice.ts';
import { portLocation } from '../src/world/atlas.ts';

test('引航员按实际槽位、补给与任务状态回答',()=>{
  const w=newWorld('normal');
  assert.match(pilotAnswer(w,0),/先领取「湾口试航」/);
  fit(w,1,'turtle');
  assert.match(pilotAnswer(w,2),/Shift\+2/);
  depart(w);w.ship.supplies=4;
  assert.match(pilotAnswer(w,0),/还剩 4 点/);
  w.progress.quests['main-first']='active';
  const port=portLocation('引航港').place;
  w.ship.point=[...port.point];
  assert.ok(arrive(w,port.id));
  assert.match(pilotAnswer(w,0),/引航港.*交付「湾口试航」/);
  assert.match(pilotAnswer(w,1),/交付并领奖/);
});

test('探索回答仅使用已发现地点和当前可见事件，询问不会测绘',()=>{
  const w=newWorld('normal');
  const original=structuredClone(w);
  assert.doesNotMatch(pilotAnswer(w,3),/湾口灯/);
  assert.deepEqual(w,original);
  depart(w);
  w.ship.voyage.passage={random:1,remaining:2000,bag:[],recent:[],active:[
    {kind:'mailbag',point:[...w.ship.point],expiresAt:10000},
  ]};
  assert.match(pilotAnswer(w,3),/漂流邮袋.*按 F/);
  w.ship.voyage.ms=10001;
  assert.doesNotMatch(pilotAnswer(w,3),/漂流邮袋/);
});

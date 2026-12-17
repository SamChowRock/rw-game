import test from 'node:test';
import assert from 'node:assert/strict';
import { newWorld, fit, depart, arrive } from '../src/world/harbor.ts';
import { pilotAnswer } from '../src/world/pilot-advice.ts';
import { portLocation } from '../src/world/atlas.ts';
import { cast } from '../src/world/sailing.ts';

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

test('船体受损时按补漏预览提示开支，本航次已用或余粮不足时不再催玩家发动',()=>{
  const w=newWorld('normal'),s=w.ship;
  w.progress.aids.push('patchHull');
  assert.ok(fit(w,0,'patchHull'));assert.ok(depart(w));
  s.hp=4;s.patchLimit=1;s.supplies=1;
  assert.match(pilotAnswer(w,2),/余粮不足/);
  assert.doesNotMatch(pilotAnswer(w,2),/Shift\+1/);
  s.supplies=5;
  assert.match(pilotAnswer(w,2),/Shift\+1.*修复 1 点船体.*还剩 4 点补给/);
  assert.ok(cast(w,0));
  assert.match(pilotAnswer(w,2),/本航次已经补漏/);
  assert.doesNotMatch(pilotAnswer(w,2),/Shift\+1/);
});

test('低补给时优先推荐可用水囊及当前天气的收益，冷却、用完和未装配时指引返港',()=>{
  const w=newWorld('normal'),s=w.ship;
  w.progress.aids.push('patchHull');
  s.inventory.waterBag=3;
  assert.ok(fit(w,0,'patchHull'));assert.ok(fit(w,1,'waterBag',2));assert.ok(depart(w));
  Object.assign(s,{seed:0,point:[820,500],supplies:1,hp:5});
  const before=structuredClone(w);
  assert.match(pilotAnswer(w,0),/还剩 1 点.*Shift\+2.*集雨水囊.*补 8 点/);
  assert.match(pilotAnswer(w,2),/余粮不足.*Shift\+2.*集雨水囊/);
  assert.deepEqual(w,before);
  assert.ok(cast(w,1));
  s.supplies=4;
  assert.match(pilotAnswer(w,0),/回港补满/);
  assert.doesNotMatch(pilotAnswer(w,0),/Shift\+2/);
  s.voyage.ms+=20000;s.seed=2;
  assert.match(pilotAnswer(w,0),/Shift\+2.*集雨水囊.*补 3 点/);
  assert.ok(cast(w,1));s.voyage.ms+=20000;s.supplies=3;
  assert.equal(s.inventory.waterBag,1);
  assert.doesNotMatch(pilotAnswer(w,0),/Shift\+2/);
  assert.match(pilotAnswer(w,0),/回港补满/);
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

test('猫引航员按当前搜救线索、夜视范围与海怪出没给提示，隔岸不报遇险者位置',()=>{
  const w=newWorld('normal'),s=w.ship;
  w.progress.tutorial=true;
  w.progress.sunMs=290000;
  w.progress.visited.push('潮门湾');
  depart(w);
  Object.assign(s,{point:[1300,1781],region:'潮门湾'});
  assert.match(pilotAnswer(w,3),/两面来风.*J/);
  s.inlet={id:'潮门湾',trail:1};
  assert.match(pilotAnswer(w,3),/断绳.*往南/);
  assert.doesNotMatch(pilotAnswer(w,3),/补帆匠/);
  s.point=[1390,1855];s.heading=Math.atan2(80,-90);
  assert.match(pilotAnswer(w,3),/补帆匠.*45.*E/);
  w.progress.lampOff=true;
  assert.doesNotMatch(pilotAnswer(w,3),/补帆匠/);
  s.voyage.seaMonster={kind:'whale',phase:'wake',point:[1480,1855],until:8000,initialRouteDistance:310};
  assert.match(pilotAnswer(w,3),/星灯鲸.*L.*2 秒/);
  delete s.voyage.seaMonster;
  delete s.inlet;w.progress.inletRescues=['潮门湾'];
  assert.match(pilotAnswer(w,3),/夜.*按 L/);
});

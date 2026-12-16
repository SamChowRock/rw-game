import assert from 'node:assert/strict';
import test from 'node:test';
import { regions } from '../src/world/atlas.ts';
import { depart, newWorld } from '../src/world/harbor.ts';
import { step } from '../src/world/sailing.ts';
import { seaAlerts } from '../src/world/sea-alerts.ts';
import type { World } from '../src/world/types.ts';
import { windFor } from '../src/world/wind.ts';

function alerts(w:World){
  return seaAlerts(w,{wind:windFor(w),ready:id=>id==='turtle'?'龟甲护板 Shift+2':'',offCourse:false});
}

test('首航首轮、追踪、锁定、装填显示各自提示，护板建议和伤害只出现在详情里',()=>{
  const w=newWorld('normal');
  depart(w);
  Object.assign(w.ship,{point:[1415,470],anchorUntil:60000});
  step(w,100);
  const first=alerts(w);
  assert.equal(first.time+first.action,'1.0 秒后落弹，首轮跟船');
  assert.doesNotMatch(first.summary,/Shift|命中扣/);
  assert.match(first.report,/命中扣 2 点.*护板 Shift\+2/);
  step(w,1000);
  assert.equal(alerts(w).time,'');
  assert.match(alerts(w).summary,/装填/);
  step(w,700);
  assert.equal(alerts(w).action,'等红圈锁定');
  step(w,500);
  const locked=alerts(w);
  assert.equal(locked.time+locked.action,'0.7 秒后落弹，驶离红圈');
  assert.match(locked.report,/命中扣 3 点/);
});

test('多处落点重叠时只对最先落下的一轮倒计时，其他危险保留在左上和详情',()=>{
  const w=newWorld('normal');
  depart(w);
  Object.assign(w.ship,{point:[1415,470],anchorUntil:60000});
  step(w,1800);
  w.ship.voyage.pirateShells=[{at:100,origin:[1415,400],target:[1415,470]}];
  const result=alerts(w);
  assert.equal(result.time+result.action,'0.9 秒后落弹，驶离红圈');
  assert.match(result.summary,/哨岛.*海盗炮击/);
  assert.match(result.report,/龟甲护板.*海盗炮击/s);
});

test('致命航口在左上直接标明风险，许可条件保留在详情中',()=>{
  const w=newWorld('normal');
  depart(w);
  const r=Object.values(regions).find(region=>region.exits.some(exit=>exit.to==='裂冰峡'))!;
  const mouth=r.exits.find(exit=>exit.to==='裂冰峡')!;
  Object.assign(w.ship,{region:r.id,point:mouth.point,hp:12,seed:1});
  const result=alerts(w);
  assert.ok(result.critical);
  assert.match(result.summary,/入境船体 −12，将沉没/);
  assert.match(result.report,/第 8 章/);
});

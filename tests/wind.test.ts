import test from 'node:test';
import assert from 'node:assert/strict';
import { initial, advance, steering, bow, voyageRules, wind, weather } from '../src/game/game.ts';
import { conditions } from '../src/game/weather.ts';
import { relativeWindLabel } from '../src/game/wind.ts';
import { tracks } from '../src/game/exploration.ts';
import { emptyInventory } from '../src/game/campaign.ts';
import { newLogbook, recordVoyage, readLogbook } from '../src/game/save.ts';

test('转舵改变相对风向，海浪仍沿罗盘所指的八方风向传播', () => {
  const ship = { ...initial('calm'), weatherSeed: 42, courseDirection: [0, -1] as [number, number] };
  const diagonal = Math.SQRT1_2;
  // 北、东北、东、东南、南、西南、西、西北，海图的 y 轴朝南。
  for (const [windSeed, x, y] of [[6,0,-1], [4,diagonal,-diagonal], [14,1,0], [10,diagonal,diagonal],
    [15,0,1], [23,-diagonal,diagonal], [3,-1,0], [1,-diagonal,-diagonal]]) {
    const s = { ...ship, windSeed };
    const breeze = wind(s);
    assert.ok(Math.abs(Math.cos(breeze.bearing) - x) < 1e-9);
    assert.ok(Math.abs(Math.sin(breeze.bearing) - y) < 1e-9);
    assert.equal(breeze.force, conditions[weather(s).type].force);
    const turned = wind({ ...s, courseDirection: [1, 0] });
    assert.equal(turned.bearing, breeze.bearing);
    assert.notEqual(turned.angle, breeze.angle);
  }
});

test('同一阵东风在转舵时分别提示助推、受阻和左、右舷侧推', () => {
  const ship = { ...initial('calm'), windSeed: 14 };
  const label = (x:number,y:number) => relativeWindLabel(wind({ ...ship, courseDirection: [x,y] }).angle);
  assert.equal(label(1,0), '顺风助推');
  assert.equal(label(-1,0), '逆风受阻');
  assert.equal(label(0,-1), '横风 · 偏向右舷');
  assert.equal(label(0,1), '横风 · 偏向左舷');
  assert.equal(label(1,-1), '助推 · 偏向右舷');
  assert.equal(label(-1,1), '受阻 · 偏向左舷');
});

test('连续拖舵无法绕过横向限速，顺风仍推进航程', () => {
  let s=advance(initial('calm'),{type:'resume',now:0});
  s=advance(s,{type:'helm',lane:-1,now:0});
  s=advance(s,{type:'frame',now:19000});
  assert.ok(steering(s).position<-.1);
  const before=steering(s).position;
  for (let i=0;i<20;i++) {
    s=advance(s,{type:'helm',lane:i%2?.99:1,now:19000});
    assert.equal(steering(s).position,before);
  }
  const origin=bow(s).point, progress=s.elapsed;
  s=advance(s,{type:'frame',now:19500});
  const distance=Math.hypot(bow(s).point[0]-origin[0],bow(s).point[1]-origin[1]);
  assert.ok(s.elapsed>progress);
  assert.ok(distance<=tracks[0].total*500/voyageRules(s).duration+1);
});

test('逆风锚只装一件，停风期间转舵、暂停和读档都不会延长有效时间', () => {
  let s=advance(initial('rescue',1,{...emptyInventory(),windlass:2},'normal',undefined,['windlass',null]),{type:'resume',now:0});
  s=advance(s,{type:'cast',slot:0,now:2000});
  s=advance(s,{type:'helm',lane:1,now:2000});
  s=advance(s,{type:'pause',now:2500});
  assert.deepEqual([s.elapsed,s.anchorLeft,s.inventory.windlass,s.loadout[0]],[2000,1000,1,null]);
  assert.ok(steering(s).position>0 && steering(s).position<=.5);
  const saved=readLogbook(JSON.stringify(recordVoyage(newLogbook(),s))).voyage;
  s=advance(saved,{type:'resume',now:9000});
  const jump=advance(s,{type:'frame',now:10500});
  const split=advance(advance(s,{type:'frame',now:10000}),{type:'frame',now:10500});
  assert.ok(Math.abs(jump.elapsed-2500)<1e-8);
  assert.equal(jump.anchorLeft,0);
  assert.deepEqual(jump,split);
});

test('快帆加快沿船头的推进，转舵与停风仍按实际时间进行', () => {
  let s=advance(initial('rescue',1,{...emptyInventory(),windlass:1,sailfish:1},'normal',undefined,['windlass','sailfish']),{type:'resume',now:0});
  s=advance(s,{type:'cast',slot:0,now:0});
  s=advance(s,{type:'cast',slot:1,now:0});
  s=advance(s,{type:'helm',lane:1,now:0});
  const held=advance(s,{type:'frame',now:500});
  assert.equal(held.elapsed,0);
  assert.ok(steering(held).position<=.5);
  const done=advance(held,{type:'frame',now:4000});
  assert.deepEqual([done.motionTime,done.anchorLeft],[4000,0]);
  assert.ok(Math.abs(done.elapsed-4300)<1e-8);
  assert.ok(Math.abs(Math.atan2(done.courseDirection[1],done.courseDirection[0])-.42*Math.PI)<1e-5);
});

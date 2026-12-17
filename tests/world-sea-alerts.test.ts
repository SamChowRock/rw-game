import assert from 'node:assert/strict';
import test from 'node:test';
import { harborReef, regions } from '../src/world/atlas.ts';
import { batteryShot, lookoutRules, shellRadius } from '../src/world/encounters.ts';
import { depart, newWorld } from '../src/world/harbor.ts';
import { pirateFire } from '../src/world/pirates.ts';
import { cast, step } from '../src/world/sailing.ts';
import { seaAlerts } from '../src/world/sea-alerts.ts';
import { observe } from '../src/world/survey.ts';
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

test('海盗红圈外只留状态，重回边界恢复紧急提醒',()=>{
  const w=newWorld('normal'),s=w.ship;
  depart(w);
  s.voyage.pirateShells=[{at:0,origin:[100,100],target:[...s.point]}];
  s.point[0]+=pirateFire.radius+.1;
  const safe=alerts(w);
  assert.equal(safe.time+safe.action,'');
  assert.equal(safe.critical,false);
  assert.match(safe.summary,/海盗炮击.*已在圈外/);
  assert.doesNotMatch(safe.report,/驶离红圈/);
  s.point[0]=s.voyage.pirateShells[0].target[0]+pirateFire.radius;
  s.voyage.ms=1000;
  assert.equal(alerts(w).time+alerts(w).action,'1.6 秒后落弹，驶离红圈');
});

test('齐射要离开所有落点才降级，较早的圈外落点不抢占圈内倒计时',()=>{
  const w=newWorld('normal'),s=w.ship;
  depart(w);
  Object.assign(s,{point:[1415,470],anchorUntil:60000});
  step(w,2300);
  const shot=batteryShot(w)!;
  const [x,y]=shot.targets[2];
  s.point=[x+lookoutRules.radius,y];
  s.voyage.pirateShells=[{at:100,origin:[1415,400],target:[1415,470]}];
  assert.equal(alerts(w).time+alerts(w).action,'0.7 秒后落弹，驶离红圈');
  s.point[0]+=.1;
  assert.equal(alerts(w).action,'');
  assert.match(alerts(w).summary,/哨岛.*已在圈外.*海盗炮击.*已在圈外/);
  s.voyage.pirateShells=[{at:700,origin:[1415,400],target:[...s.point]}];
  assert.equal(alerts(w).time+alerts(w).action,'1.0 秒后落弹，驶离红圈');
});

test('普通岸炮按实际落点半径判断是否出圈',()=>{
  const w=newWorld('normal'),s=w.ship;
  depart(w);
  s.contact={phase:'warning',position:[100,100],target:[...s.point],since:0};
  s.point[1]+=shellRadius;
  assert.equal(alerts(w).action,'驶离红圈');
  s.point[1]+=.1;
  assert.equal(alerts(w).action,'');
  assert.match(alerts(w).summary,/岸炮.*已在圈外/);
});

test('封港礁未清时普通暗礁提醒保留最后一把锤，仍可自行决定使用',()=>{
  const w=newWorld('normal'),s=w.ship,p=w.progress;
  p.quests['main-shoal-marks']='claimed';
  p.quests['main-breakers']='active';
  p.lights['回声灯']='lit';
  p.crossings.push('回声灯');
  s.inventory.breaker=1;
  s.loadout[1]='breaker';
  depart(w);
  s.region=harborReef.region;
  p.visited.push(s.region);
  const reef=regions[s.region].places.find(site=>site.id==='回声灯左齿礁')!;
  s.point=[reef.point[0]-60,reef.point[1]];
  s.heading=0;
  observe(p,s.region,s.point);
  const report=()=>seaAlerts(w,{wind:windFor(w),ready:id=>id==='breaker'?'锤鲨破礁锤 Shift+2':'',offCourse:false}).report;
  assert.match(report(),/回声灯左齿礁.*仅剩 1 把.*留给.*封港礁/);
  assert.doesNotMatch(report(),/可用锤鲨破礁锤|Shift\+2/);
  s.inventory.breaker=2;
  assert.match(report(),/可用锤鲨破礁锤 Shift\+2/);
  s.inventory.breaker=1;
  p.harborReefCleared=true;
  assert.match(report(),/可用锤鲨破礁锤 Shift\+2/);
  delete p.harborReefCleared;
  s.point=[harborReef.point[0]-60,harborReef.point[1]];
  assert.match(report(),/可用锤鲨破礁锤 Shift\+2清出进港水道/);
  s.point=[reef.point[0]-60,reef.point[1]];
  assert.ok(cast(w,1));
  assert.ok(s.voyage.cleared.includes(reef.id));
});

test('封港礁详情按缺锤、未装和冷却分别给出指引',()=>{
  const w=newWorld('normal'),s=w.ship;
  w.progress.quests['main-shoal-marks']='claimed';
  w.progress.crossings.push('回声灯');
  depart(w);
  s.region=harborReef.region;
  s.point=[harborReef.point[0]-70,harborReef.point[1]];
  assert.match(alerts(w).report,/回声灯.*鹰嘴渡.*补领/);
  s.inventory.breaker=1;
  assert.match(alerts(w).report,/装配背包里的锤鲨破礁锤/);
  assert.doesNotMatch(alerts(w).report,/补领/);
  s.loadout[0]='breaker';
  s.readyAt.breaker=s.voyage.ms+2500;
  assert.match(alerts(w).report,/冷却中.*3 秒后可用/);
  assert.doesNotMatch(alerts(w).report,/补领/);
});

test('舱容危险提示不会遮住无证入境致命警报，许可条件保留在详情中',()=>{
  const w=newWorld('normal');
  depart(w);
  const r=Object.values(regions).find(region=>region.exits.some(exit=>exit.to==='裂冰峡'))!;
  const mouth=r.exits.find(exit=>exit.to==='裂冰峡')!;
  Object.assign(w.ship,{region:r.id,point:mouth.point,hp:12,seed:1});
  const risk=alerts(w);
  assert.ok(risk.critical);
  assert.match(risk.summary,/建议补给舱 60/);
  assert.match(risk.report,/当前 36.*港口整备/);
  assert.match(risk.report,/无法穿越.*进入试航/);
  assert.match(risk.summary,/入境船体 −12，将沉没/);
  assert.match(risk.report,/第 8 章/);
  w.ship.tier=1;
  const result=alerts(w);
  assert.ok(result.critical);
  assert.match(result.summary,/入境船体 −12，将沉没/);
  assert.match(result.report,/第 8 章/);
  assert.doesNotMatch(result.report,/进入试航/);
});

test('舱容偏小时仍提示峡口暴雨和入境许可',()=>{
  const w=newWorld('normal');
  depart(w);
  w.progress.quests['main-swallow']='claimed';
  const mouth=regions['长雷洋'].exits.find(e=>e.to==='黑帆海峡')!;
  Object.assign(w.ship,{region:'长雷洋',point:mouth.point});
  const result=alerts(w);
  assert.ok(result.critical);
  assert.match(result.summary,/遇浪风险/);
  assert.match(result.report,/已获通行许可/);
  assert.match(result.report,/建议补给舱 60 点/);
  assert.doesNotMatch(result.summary+result.report,/暂不能通行/);
});

test('海上满级舱余粮只够抵消逆浪时提醒补粮，避免误报升舱或暂停',()=>{
  const w=newWorld('normal');
  w.ship.tier=2;
  w.progress.blueprints.push('deepHold');
  w.progress.quests['main-return-lamps']='claimed';
  depart(w);
  const mouth=regions['月牙环礁'].exits.find(e=>e.to==='回风海')!;
  Object.assign(w.ship,{region:'月牙环礁',point:mouth.point,supplies:90});
  const result=alerts(w);
  assert.ok(result.critical);
  assert.match(result.summary,/余粮不足，无法穿越/);
  assert.match(result.report,/余粮不足.*90 点/);
  assert.doesNotMatch(result.report,/升级|进入试航/);
  w.ship.supplies=91;
  assert.match(alerts(w).summary,/常速直穿预计差 2 点/);
  assert.doesNotMatch(alerts(w).summary,/无法穿越/);
  w.ship.supplies=120;
  assert.doesNotMatch(alerts(w).summary,/余粮不足/);
});

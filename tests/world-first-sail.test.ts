import assert from 'node:assert/strict';
import test from 'node:test';
import { depart, newWorld } from '../src/world/harbor.ts';
import { firstHelmAdvice, sailLessonDue } from '../src/world/first-sail-guide.ts';
import { nearbyRaft, rescue, steer, step, windFor } from '../src/world/sailing.ts';
import { openWaterMotion, windAt } from '../src/world/wind.ts';

function firstLeg(seed:number,difficulty:'easy'|'normal'|'hard'){
  const w=newWorld(difficulty);
  w.ship.seed=seed;
  delete w.progress.pilotIntroPending;
  w.progress.pilotLessons={outfit:true};
  assert.ok(depart(w));
  assert.equal(sailLessonDue(w),'helm');
  w.progress.firstSailLesson='rescue';
  steer(w,0);
  return w;
}

test('简单和普通的首段掌舵教学，按住右方向键即可进入第一只救生圈的救援范围',()=>{
  for(const difficulty of ['easy','normal'] as const)for(let seed=1;seed<=200;seed++){
    const w=firstLeg(seed,difficulty);
    for(let t=0;t<10000&&!sailLessonDue(w);t+=50)step(w,50);
    assert.equal(nearbyRaft(w)?.id,'西湾救生圈0',difficulty+' · '+seed);
    assert.equal(sailLessonDue(w),'rescue');
    assert.equal(w.ship.aboard,0,'接人仍须亲自操作');
  }
});

test('教学稳帆只影响本船受风，接到守灯人、离开第一段、跳过教学或困难模式按原风况航行',()=>{
  const w=firstLeg(3,'normal'),s=w.ship;
  assert.equal(windAt(s,s.point).speed,28);
  const motion=()=>openWaterMotion(s,windFor(w),30).velocity;
  assert.match(firstHelmAdvice(w),/稳帆/);
  assert.equal(windFor(w).speed,28);
  assert.equal(motion()[1],-6);
  const hard=firstLeg(3,'hard');
  assert.equal(openWaterMotion(hard.ship,windFor(hard),30).velocity[1],-28);
  assert.doesNotMatch(firstHelmAdvice(hard),/稳帆/);
  delete w.progress.firstSailLesson;
  assert.equal(motion()[1],-28);
  w.progress.firstSailLesson='rescue';
  s.point=[350,500];
  assert.equal(motion()[1],-28);
  s.point=[260,500];
  assert.ok(rescue(w));
  assert.equal(motion()[1],-28);
});

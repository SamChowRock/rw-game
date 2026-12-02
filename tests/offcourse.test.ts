import test from 'node:test';
import assert from 'node:assert/strict';
import { stages } from '../src/game/campaign.ts';
import { channelLines, tracks } from '../src/game/exploration.ts';
import { onCourse } from '../src/game/offcourse.ts';
import { advance, gates, health, initial, voyageRules, type State } from '../src/game/game.ts';
import { newLogbook, readLogbook, recordVoyage } from '../src/game/save.ts';

// Open water between two marked routes in the first reach.
function betweenRoutes():State {
  const base=initial('rescue',1,undefined,'easy'), f=.812, lane=.38;
  const marks=gates.filter(at=>at<f).map(()=>'perfect' as const);
  return {...base,phase:'sailing',elapsed:f*voyageRules(base).duration,lane:0,turn:{at:0,position:lane,velocity:0},
    nextEncounter:stages[0].route.filter(e=>e.at<f).length,marks,nextFog:marks.length};
}
function frame(s:State,now:number) {return advance(s,{type:'frame',now});}

test('未探索的航线和峡口同样安全，航线之间的开阔水域会触发偏航',()=>{
  for (const line of channelLines(1)) {
    const i=Math.floor((line.length-1)/2);
    assert.ok(onCourse(1,line[i]));
  }
  assert.ok(onCourse(1,tracks[0].lanePosition(.427,0)));
  assert.equal(onCourse(1,tracks[0].lanePosition(.82,.38)),false);
});

test('连续偏航 12 秒首次扣血，每 6 秒再扣，长短帧一致且致命时停止',()=>{
  const s=betweenRoutes();
  assert.equal(health(frame(s,11999)),12);
  assert.equal(health(frame(s,12000)),11);
  const one=frame(s,18000);
  let many=s;
  for (let now=75;now<=18000;now+=75) many=frame(many,now);
  assert.deepEqual([one.offCourseMs,one.offCourseDamage,health(one)],[18000,2,10]);
  assert.deepEqual([many.offCourseMs,many.offCourseDamage,health(many)],[18000,2,10]);
  const lost=frame({...s,shoreDamage:11},19000);
  assert.deepEqual([lost.phase,lost.last,health(lost)],['lost',12000,0]);
});

test('换回任一条航线会清除偏航计时，已经扣除的生命保留',()=>{
  const warned=frame(betweenRoutes(),12000);
  const turning=advance(warned,{type:'helm',lane:1,now:warned.last});
  const back=frame(turning,17500);
  assert.deepEqual([back.offCourseMs,health(back)],[0,11]);
  const again=frame(advance(back,{type:'helm',lane:-1,now:17500}),23000);
  assert.ok(again.offCourseMs>0 && again.offCourseMs<=5500);
  assert.equal(health(again),11);
});

test('暂停、靠岸和读档保留偏航宽限，旧存档以零偏航损伤恢复',()=>{
  const paused=advance(betweenRoutes(),{type:'pause',now:10500});
  const book=recordVoyage(newLogbook(),paused);
  const restored=readLogbook(JSON.stringify(book)).voyage;
  assert.equal(frame(restored,95000).offCourseMs,10500);
  assert.equal(frame({...restored,phase:'moored'},95000).offCourseMs,10500);
  const resumed=advance(restored,{type:'resume',now:95000});
  assert.equal(health(frame(resumed,96500)),11);
  const {offCourseMs,offCourseDamage,...old}=paused;
  const migrated=readLogbook(JSON.stringify({...book,voyage:old})).voyage;
  assert.deepEqual([migrated.phase,migrated.elapsed,migrated.offCourseMs,migrated.offCourseDamage],['paused',paused.elapsed,0,0]);
});

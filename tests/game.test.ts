import { channel } from '../src/game/channels.ts';
import { sailTo } from './pilot.ts';
import {stages} from '../src/game/campaign.ts';
import {voyageTimeScale as scale} from '../src/game/atlas.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import { NEVER } from 'rxjs';
import { TestScheduler } from 'rxjs/testing';
import { encounterLanes,lightLanes,steering, lightLane, advance, gates, initial, voyageStates, voyages, type State } from '../src/game/game.ts';

const leave = () => advance(initial('calm'), { type: 'resume', now: 0 });
const first = gates[0] * voyages.calm.duration;

test('早到、有效灯区、标心、自动漏标的边界', () => {
  const flash = (now:number) => {
    const s={...leave(),elapsed:now,last:now,motionTime:now};
    return advance(s,{type:'flash',now});
  };
  assert.deepEqual(flash(200).marks, []);
  assert.deepEqual(flash(first - 700).marks, ['miss']);
  assert.equal(flash(first - voyages.calm.window).score, 100);
  assert.equal(flash(first + voyages.calm.perfect).score, 150);
  assert.deepEqual(flash(first + voyages.calm.window).marks, ['lit']);
  const late = advance(leave(),{type:'frame',now:first+voyages.calm.window+1});
  assert.deepEqual(late.marks, ['miss']);
  const hit = flash(first);
  assert.deepEqual(advance(hit, { type: 'flash', now: hit.last + 50 }).marks, ['perfect']);
});

test('两种难度都可满分抵港，错过第三座时停止', () => {
  for (const mode of ['calm', 'swift'] as const) {
    let s = advance(initial(mode), { type: 'resume', now: 0 });
    for (const [index, gate] of gates.entries()) {
      s = sailTo(s,gate*voyages[mode].duration,lightLane(s,index),true);
    }
    s = sailTo(s,voyages[mode].duration,0);
    assert.equal(s.phase, 'arrived');
    assert.equal(s.score, 750);
  }
  const loss = advance(leave(), { type: 'frame', now: voyages.calm.duration });
  assert.deepEqual(loss.marks, ['miss', 'miss', 'miss']);
  assert.equal(loss.phase, 'lost');
  assert.equal(advance(loss, { type: 'flash', now: 26000 }), loss);
});

test('暂停和切到后台冻结航程，恢复后仅累计在场时间', () => {
  const t = new TestScheduler((a,b)=>assert.deepEqual(a,b));
  t.run(({hot,cold,expectSubscriptions,flush})=>{
    const frames = cold('--x----x');
    const states: State[] = [];
    const sub = voyageStates(hot('s', {s:'calm' as const}), hot('----------p'), hot('----h-h'), hot('------f'),
      frames, ()=>t.now()).subscribe(s=>states.push(s));
    t.schedule(()=>sub.unsubscribe(),16);
    expectSubscriptions(frames.subscriptions).toBe(['^---!', '----------^-----!']);
    flush();
    assert.deepEqual(states.map(s=>[s.phase,s.motionTime]),[
      ['sailing',0],['sailing',2],['paused',4],['sailing',4],['sailing',6],
    ]);
  });
});

test('重新启航撤掉旧时钟，迷航时发出最后一帧并清理', () => {
  const t = new TestScheduler((a,b)=>assert.deepEqual(a,b));
  t.run(({hot,cold,expectSubscriptions,flush})=>{
    const frames = cold('--x-----x');
    const states: State[] = [];
    voyageStates(hot('s---s', {s:'calm' as const}), NEVER, NEVER, NEVER, frames,
      ()=>t.now()*2000*scale).subscribe(s=>states.push(s));
    expectSubscriptions(frames.subscriptions).toBe(['^---!', '----^-------!']);
    flush();
    assert.equal(states.filter(s=>s.elapsed===0).length,2);
    assert.equal(states.at(-1)?.phase,'lost');
  });
});

test('救生圈按过线时的航道结算，船员在中线点灯后交接', () => {
  let s = advance(initial('rescue'), { type: 'resume', now: 0 });
  const pickup=encounterLanes(s,stages[0].route[0]).reduce((a,b)=>Math.abs(a)<Math.abs(b)?a:b);
  s = sailTo(s,3500*scale,pickup,true);
  assert.deepEqual([s.aboard,s.marks,s.score],[1,[],0]);
  s = sailTo(s,6750*scale+100,0,true);
  assert.deepEqual([s.delivered,s.aboard,s.score],[1,0,350]);
  s = sailTo(s,10000*scale,0);
  assert.equal(s.groundings,1); // 换道前已在中线经过暗礁。
  s = sailTo(s,12000*scale,.5);
  assert.deepEqual([s.aboard,s.nextEncounter],[1,3]);
});

test('静止不操舵，跨多个事件的长帧与逐帧结算相同的船损', () => {
  const base = advance(initial('rescue'), { type: 'resume', now: 0 });
  let smooth = base;
  for (let now=0; now<=45000*scale; now+=100) smooth = advance(smooth,{type:'frame',now});
  const jump = advance(base,{type:'frame',now:45000*scale});
  assert.equal(jump.phase,'lost');
  const outcome=(s:State)=>[s.phase,s.groundings,s.marks,s.nextEncounter,s.offCourseDamage];
  assert.deepEqual(outcome(smooth),outcome(jump));
});

test('救援航线可满载交接并完成任务，最后一座航标后仍要避礁', () => {
  let s = advance(initial('rescue'), {type:'resume',now:0});
  const helm = (lane: number, now: number) => { s = advance(s,{type:'helm',lane,now:now*scale}); };
  const signal = (now: number) => { s = advance(s,{type:'flash',now:now*scale}); };
  const events=stages[0].route.map(e=>({at:e.at,lane:e.lane,kind:e.kind as string}));
  events.push(...gates.map((at,i)=>({at,lane:stages[0].lights[i],kind:'light'})));
  events.sort((a,b)=>a.at-b.at);
  for(const event of events) {
    const options=event.kind==='light' ? lightLanes(s,s.marks.length) :
      event.kind==='raft' ? encounterLanes(s,stages[0].route[s.nextEncounter]) : channel(s.level,event.at).lanes;
    const now=event.at*voyages.rescue.duration;
    const choices=options.map(lane=>sailTo(s,now,lane,event.kind==='light')).filter(r=>r.phase==='sailing');
    choices.sort((a,b)=>(b.delivered+b.aboard-a.delivered-a.aboard)*1000+(a.groundings-b.groundings)*500+
      b.score-a.score+(a.offCourseDamage-b.offCourseDamage)*10+Math.abs(a.turn.position)-Math.abs(b.turn.position));
    s=choices[0];
    assert.ok(s);
  }
  s=sailTo(s,voyages.rescue.duration,0);
  assert.deepEqual([s.phase,s.delivered,s.score,s.groundings],['arrived',6,1950,0]);
});

test('反打舵保留船位和转向速度，暂停期间舵效冻结', () => {
  let s = advance({...initial('rescue'),elapsed:40000}, {type:'resume',now:0});
  s = advance(s,{type:'helm',lane:-1,now:1000});
  const turning=advance(s,{type:'frame',now:1250}),moving=steering(turning);
  assert.ok(turning.courseDirection[1]<0 && turning.yawRate<0);
  s = advance(s,{type:'helm',lane:1,now:1250});
  assert.deepEqual(s.courseDirection,turning.courseDirection);
  assert.equal(s.yawRate,turning.yawRate);
  assert.ok(Math.abs(steering(s).position - moving.position) < 1e-12);
  assert.equal(steering(s).velocity,moving.velocity);
  s = advance(s,{type:'pause',now:1300});
  const frozen = steering(s);
  s = advance(s,{type:'resume',now:9000});
  assert.deepEqual(steering(s),frozen);
  s = advance(s,{type:'frame',now:19000});
  assert.ok(steering(s).position > frozen.position);
});

test('临过线才打舵，大步跳帧也按经过救生圈那一刻的船位判定', () => {
  let s = advance(initial('rescue'), {type:'resume',now:0});
  const time=stages[0].route[0].at*voyages.rescue.duration;
  s={...s,last:time-50,motionTime:time-50,elapsed:time-50,lane:.68,turn:{at:time-50,position:.68,velocity:0}};
  s=advance(s,{type:'helm',lane:-.9,now:time-50});
  s=advance(s,{type:'frame',now:time+1500});
  assert.ok(steering(s).position<.68);
  assert.equal(s.aboard,0);
});

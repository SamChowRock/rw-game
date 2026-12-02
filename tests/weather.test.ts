import assert from 'node:assert/strict';
import test from 'node:test';
import { conditions, rollWeather, weatherAt } from '../src/game/weather.ts';
import { retreatFraction,cameraTime,shipTime,bow,advance,advanceVoyage,initial,voyageRules,wind,weather,type State } from '../src/game/game.ts';
import { windHeading } from '../src/game/wind.ts';
import { tracks } from '../src/game/exploration.ts';
import { courseCamera } from '../src/render/camera.ts';
import { newLogbook,readLogbook,recordVoyage } from '../src/game/save.ts';

test('八种随机风向与天气独立，各难度保留全部天气且大风概率递增',()=>{
  assert.equal(new Set(Array.from({length:200},(_,i)=>windHeading(i,1,0,.1))).size,8);
  const totals=[];
  for(const d of ['easy','normal','hard'] as const) {
    const rolls=Array.from({length:1000},(_,i)=>rollWeather(d,(i+.5)/1000));
    assert.equal(new Set(rolls).size,3);
    totals.push(rolls.filter(w=>w!=='clear').length);
  }
  assert.deepEqual(totals,[270,500,750]);
  const s={...initial('rescue'),windSeed:42};
  const climates=new Set();
  for (let i=1;i<=100;i++) {
    const sample={...s,weatherSeed:i};
    climates.add(weather(sample).type);
    assert.equal(wind(sample).heading,wind(s).heading);
  }
  assert.equal(climates.size,3);
  assert.ok(conditions.clear.force<conditions.overcast.force && conditions.overcast.force<conditions.storm.force);
});

test('向西掉头后船与镜头可持续往西，刷新保留船位、风和天气',()=>{
  const s=advance({...initial('rescue'),elapsed:22000,windSeed:91,weatherSeed:177},{type:'resume',now:0});
  const turn=advance(s,{type:'trim',direction:-1,now:0});
  const back=advance(turn,{type:'frame',now:3500});
  const further=advance(back,{type:'frame',now:6750});
  assert.ok(shipTime(further)<shipTime(back)-3500 && cameraTime(further)<cameraTime(back));
  assert.ok(further.courseDirection[0]<-.99999);
  const restored=readLogbook(JSON.stringify(recordVoyage(newLogbook(),further))).voyage;
  assert.equal(restored.phase,'paused');
  assert.equal(restored.trim,0);
  assert.equal(shipTime(restored),shipTime(further));
  assert.deepEqual(weather(restored),weather(further));
  assert.equal(wind(restored).heading,wind(further).heading);
  assert.deepEqual(weatherAt(s.weatherSeed,1,0,'normal',.1),weatherAt(s.weatherSeed,1,0,'normal',.1));
});

test('抢前从按下的第一帧就向画面右侧移动，松手停止抢位',()=>{
  const camera=courseCamera(tracks[0]);
  function screenX(s:State) {
    const ship=bow(s).point;
    return ship[0]-camera(cameraTime(s)/voyageRules(s).duration,1.7,ship).x;
  }
  for (const mode of ['rescue','calm','swift'] as const) {
    const sailing=advance(initial(mode),{type:'resume',now:0});
    const start=advance(sailing,{type:'frame',now:4000});
    const held=advance(start,{type:'trim',direction:1,now:4000});
    const first=advance(held,{type:'frame',now:4016});
    assert.ok(screenX(first)>screenX(start)+.5,mode+' 首帧');
    const forward=advance(first,{type:'frame',now:4250});
    const coasting=advance(start,{type:'frame',now:4250});
    assert.ok(Math.abs(cameraTime(forward)-cameraTime(coasting))<1e-6);
    assert.ok(screenX(forward)>screenX(coasting)+10,mode+' 抢前');
    const released=advance(forward,{type:'trim',direction:0,now:4250});
    const later=advance(released,{type:'frame',now:4500});
    assert.ok(Math.abs(later.trimOffset-forward.trimOffset)<1e-6);
  }
  const sailing=advance(initial('rescue'),{type:'resume',now:0});
  const anchored={...advance(sailing,{type:'frame',now:4000}),anchorLeft:1500};
  const held=advance(anchored,{type:'trim',direction:1,now:4000});
  const first=advance(held,{type:'frame',now:4016});
  assert.equal(first.elapsed,anchored.elapsed);
  assert.ok(screenX(first)>screenX(anchored)+.5,'逆风锚生效期间仍可手动抢位');
});

test('可以斜向抢前，镜头跟进后可转向西边驶回',()=>{
  const sailing=advance(initial('rescue'),{type:'resume',now:0});
  const start=advance(sailing,{type:'frame',now:4000});
  const held=advance(start,{type:'trim',direction:1,now:4000});
  for (const lane of [-1,1]) {
    const turned=advance(held,{type:'helm',lane,held:true,now:4000});
    const diagonal=advance(turned,{type:'frame',now:4200});
    assert.ok(diagonal.trimOffset>0);
    assert.ok((bow(diagonal).point[1]-bow(start).point[1])*lane>0);
  }
  const following=advance(held,{type:'frame',now:7000});
  const stillHeld=advance(following,{type:'frame',now:7200});
  assert.ok(shipTime(stillHeld)-shipTime(following)>400);
  const reverse=advance(stillHeld,{type:'trim',direction:-1,now:7200});
  const west=advance(reverse,{type:'frame',now:10500});
  assert.ok(shipTime(advance(west,{type:'frame',now:10750}))<shipTime(west));
});

test('在旧前界读档后可以直接向右越过原位置，长按穿过镜头跟进点仍保持船速',()=>{
  const sailing=advance(initial('rescue'),{type:'resume',now:0});
  const start=advance(sailing,{type:'frame',now:4000});
  const oldLimit=retreatFraction(start)*voyageRules(start).duration;
  const saved=recordVoyage(newLogbook(),{...start,trimOffset:oldLimit,lane:-1});
  const {yawRate,targetBearing,...oldVoyage}=saved.voyage;
  const restored=advance(readLogbook(JSON.stringify({...saved,version:6,voyage:oldVoyage})).voyage,{type:'resume',now:0});
  assert.ok(Math.abs(restored.trimOffset-oldLimit)<1e-6);
  const held=advance(restored,{type:'trim',direction:1,now:0});
  const first=advance(held,{type:'frame',now:200});
  assert.ok(first.trimOffset>oldLimit+100);
  const end=advance(first,{type:'frame',now:4200});
  const sailed=shipTime(end)-shipTime(first);
  assert.ok(sailed>8000 && cameraTime(end)-cameraTime(first)>6000);
  assert.ok(Math.abs(bow(end).point[1]-bow(held).point[1])<1e-6);
  let split=held;
  for (let now=16;now<4200;now+=16) split=advance(split,{type:'frame',now});
  split=advance(split,{type:'frame',now:4200});
  assert.ok(Math.abs(shipTime(end)-shipTime(split))<1e-5);
  assert.ok(Math.abs(cameraTime(end)-cameraTime(split))<1e-5);
  const reloaded=readLogbook(JSON.stringify(recordVoyage(newLogbook(),end))).voyage;
  assert.equal(shipTime(reloaded),shipTime(end));
});

test('航道中心转弯时，正东直航的船在画面里也沿水平线前进',()=>{
  const track=tracks[0],camera=courseCamera(track);
  const start=track.position(.18), next=track.position(.184);
  assert.ok(Math.abs(next[1]-start[1])>10);
  const first=camera(.18,1.7,start);
  const after=camera(.184,1.7,[next[0],start[1]],first);
  assert.ok(after.x>first.x);
  assert.equal(after.y,first.y);
  const up=camera(.184,1.7,[next[0],start[1]-20],after);
  assert.equal(up.y,after.y);
  const farther=camera(.184,1.7,[next[0],start[1]-up.height],up);
  assert.ok(farther.y<up.y && farther.y<start[1]-up.height);
});

test('跨区长帧继续计时，跨区存档保留两片水域并仅在末区抵港',()=>{
  const state={...initial('rescue'),phase:'sailing' as const,elapsed:voyageRules(initial('rescue')).duration-100,marks:Array(5).fill('perfect'),nextFog:5,nextEncounter:11,delivered:6};
  const next=advanceVoyage(state,{type:'frame',now:300});
  assert.deepEqual([next.phase,next.reach,next.elapsed,next.priorDelivered,next.completedLights],['sailing',1,200,6,5]);
  const book=readLogbook(JSON.stringify(recordVoyage(newLogbook(),next)));
  assert.deepEqual(book.voyage.chart,next.chart);
  assert.deepEqual(book.sectors[1][0],next.sectorCharts[0]);
  assert.equal(book.best[0],null);
});

import { channel } from '../src/game/channels.ts';
import { sailTo } from './pilot.ts';
import {segmentCount} from '../src/game/exploration.ts';
import {voyageTimeScale} from '../src/game/atlas.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyInventory, skillIds, stages } from '../src/game/campaign.ts';
import { castOff,encounterLanes,lightLanes, health, advance, difficulties, gates, voyageGates, initial, type State } from '../src/game/game.ts';
import { packedInventory, newLogbook, readLogbook, recordVoyage } from '../src/game/save.ts';

// Keep a few distinct approaches to each event. A locally successful rescue
// can leave the ship on the wrong side of the next island.
function playStage(departure:State, routes:number) {
  const stage=stages[departure.level-1],duration=difficulties[departure.difficulty].duration;
  const events=stage.route.map(e=>({at:e.at,kind:String(e.kind),lane:e.lane}));
  events.push(...voyageGates(departure).map((at,i)=>({at,kind:'light',lane:stage.lights[i]})));
  let options=[departure];
  const value=(s:State)=>Math.min(s.delivered+s.aboard,stage.goal)*7+health(s)*3+s.marks.filter(m=>m!=='miss').length*3-s.offCourseMs/12000;
  for (const event of events.sort((a,b)=>a.at-b.at)) {
    const distinct=new Map<number,State>();
    for (const s of options) {
      const lanes=event.kind==='light' ? lightLanes(s,s.marks.length) :
        event.kind==='raft' ? encounterLanes(s,stage.route[s.nextEncounter]) :
        [event.lane-.18,event.lane+.18,...channel(s.level,event.at).lanes];
      for (const lane of new Set([...lanes,0,s.turn.position])) {
        let next=sailTo(s,event.at*duration,lane,event.kind==='light');
        if (next.phase==='moored') next=sailTo(advance(castOff(next),{type:'resume',now:next.last}),event.at*duration,lane,event.kind==='light');
        const remaining=stage.route.slice(next.nextEncounter).filter(e=>e.kind==='raft').length;
        if(next.phase!=='sailing' || next.delivered+next.aboard+remaining<stage.goal) continue;
        const key=Math.round(next.turn.position*12),other=distinct.get(key);
        if(!other || value(next)>value(other)) distinct.set(key,next);
      }
    }
    options=[...distinct.values()].sort((a,b)=>value(b)-value(a)).slice(0,routes);
  }
  const ends=options.flatMap(s=>[s.turn.position,0].map(lane=>sailTo(s,duration,lane)));
  const arrived=ends.find(s=>s.phase==='arrived' && s.delivered>=stage.goal);
  return arrived;
}

for (const difficulty of ['easy','normal','hard'] as const) {
  test(difficulties[difficulty].name+'难度的十条航线都可通关并保存成绩',()=>{
    let book=newLogbook();
    for (const [index,stage] of stages.entries()) {
      const start=advance(initial('rescue',index+1,undefined,difficulty),{type:'resume',now:0});
      const s=playStage(start,1) ?? playStage(start,3) ?? playStage(start,10);
      assert.ok(s,stage.name+' '+difficulty);
      assert.equal(s.phase,'arrived',stage.name);
      assert.ok(s.delivered>=stage.goal,stage.name);
      book=readLogbook(JSON.stringify(recordVoyage(book,s)));
      assert.equal(book.best[index],s.score);
      assert.equal(book.voyage.difficulty,difficulty);
    }
    assert.equal(book.best.filter(n=>n!==null).length,10);
  });
}

test('清礁受冷却限制，加速跨过结束点按两段计时',()=>{
  const base=initial('rescue');
  let s=advance(initial('rescue',2,{...emptyInventory(),breaker:1,sailfish:1},'normal',Array(segmentCount).fill(1023),['breaker','sailfish']),{type:'resume',now:0});
  s=advance(s,{type:'cast',slot:0,now:100});
  s=advance(s,{type:'cast',slot:0,now:200});
  assert.deepEqual(s.cleared,[1]);
  s=advance(s,{type:'cast',slot:1,now:300});
  const saved=readLogbook(JSON.stringify(recordVoyage(newLogbook(),s))).voyage;
  assert.deepEqual([saved.phase,saved.inventory,saved.cleared,saved.boostUntil,saved.readyAt],
    ['paused',s.inventory,[1],3900,s.readyAt]);
  let restored=advance(saved,{type:'resume',now:90000});
  restored=advance(restored,{type:'frame',now:92500});
  assert.equal(restored.elapsed,4600); // 1800×2 + 700，再加存档前的 300。
  restored=advance(restored,{type:'frame',now:98000});
  assert.equal(restored.groundings,0);
  assert.deepEqual(readLogbook('{').voyage,base);
});

test('普通交接和普通通关不授予技能，旧进度不推断隐藏成就', () => {
  const book = newLogbook();
  const run = initial('rescue');
  const ordinary: State = {...run, phase:'arrived', delivered:3, marks:Array(5).fill('lit')};
  assert.deepEqual(packedInventory(recordVoyage(book,ordinary)),emptyInventory());
  const old = {...book, version:1, voyage:{...ordinary,learned:['breaker','sailfish']}, best:[750,...book.best.slice(1)]};
  const restored = readLogbook(JSON.stringify(old));
  assert.equal(restored.best[0],750);
  assert.deepEqual(packedInventory(restored),emptyInventory());
  assert.deepEqual(restored.voyage.inventory,emptyInventory());
});

test('十港分别结算六项航行成就，重复结算及读档保留成果', () => {
  let book=newLogbook();
  for (const [index,stage] of stages.entries()) {
    const perfect=Array(5).fill('perfect');
    const outcomes=[
      {marks:perfect,doubleDelivery:true},
      {marks:perfect,groundings:1},
      {marks:[...perfect.slice(1),'lit']},
      {marks:['miss',...perfect.slice(1)]},
    ];
    for (const result of outcomes) {
      const departure=initial('rescue',index+1,packedInventory(book));
      book=recordVoyage(book,departure);
      const end:State={...departure,...result,phase:'arrived',delivered:stage.route.filter(e=>e.kind==='raft').length,score:1000};
      book=recordVoyage(book,end);
      assert.deepEqual(recordVoyage(book,end),book);
      book=readLogbook(JSON.stringify(book));
      assert.equal(book.best[index],1000);
    }
    for (const id of skillIds.filter(id=>id!=='flyingfish' && id!=='net')) assert.ok(book.seals[index].includes(id),stage.name+' '+id);
  }
  for (const id of skillIds.filter(id=>id!=='flyingfish' && id!=='net')) assert.equal(packedInventory(book)[id],10);
});

test('护板和接应各占一槽，使用后空槽，读档后效果只触发一次', () => {
  let s=advance(initial('rescue',1,{...emptyInventory(),turtle:2,dolphin:1,ray:1},'normal',undefined,['turtle','dolphin']),{type:'resume',now:0});
  for (const slot of [0,1] as const) s=advance(s,{type:'cast',slot,now:0});
  assert.deepEqual(s.inventory,{breaker:0,sailfish:0,turtle:1,dolphin:0,ray:1,windlass:0,flyingfish:0,net:0});
  assert.deepEqual(s.loadout,[null,null]);
  s=readLogbook(JSON.stringify(recordVoyage(newLogbook(),s))).voyage;
  s=advance(s,{type:'resume',now:0});
  s=sailTo(s,.15*difficulties.normal.duration,0,true);
  assert.deepEqual([s.delivered,s.score,s.escort,s.charge],[1,350,false,false]);
  s=sailTo(s,10000*voyageTimeScale,0);
  assert.deepEqual([s.groundings,s.shield],[0,false]);
  s=advance(s,{type:'cast',slot:0,now:13000*voyageTimeScale});
  assert.equal(s.shield,false);
  assert.equal(s.inventory.turtle,1);
});

test('难度控制点灯窗口与船损上限，旧航海日志按普通难度续玩',()=>{
  for (const difficulty of ['easy','normal','hard'] as const) {
    const {duration}=difficulties[difficulty];
    const start=advance(initial('rescue',1,undefined,difficulty),{type:'resume',now:0});
    const now=duration*gates[0]-1150;
    const early=advance({...start,elapsed:now,last:now,motionTime:now},{type:'flash',now});
    assert.equal(early.marks[0],difficulty==='easy'?'lit':'miss');
    const ended=advance(start,{type:'frame',now:duration});
    assert.equal(ended.phase,'lost');
    assert.equal(health(ended),0);
  }
  const raw=newLogbook();
  const legacy=JSON.stringify(raw,(key,value)=>key==='difficulty'?undefined:value);
  assert.equal(readLogbook(legacy).voyage.difficulty,'normal');
});

test('连续舵位支持小数，刷新后保留，并限制在水域边界内', () => {
  let state = advance(initial('rescue'), { type: 'resume', now: 0 });
  state = advance(state, { type: 'helm', lane: -.57, now: 10 });
  const restored = readLogbook(JSON.stringify(recordVoyage(newLogbook(), state))).voyage;
  assert.equal(restored.phase, 'paused');
  assert.equal(restored.lane, -.57);
  assert.equal(advance(state, { type: 'helm', lane: Infinity, now: 11 }).lane, -.57);
  assert.equal(advance(state, { type: 'helm', lane: 1.5, now: 12 }).lane, 1);
});

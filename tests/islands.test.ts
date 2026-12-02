import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, advanceVoyage, bow, castOff, health, initial, lightLane, voyageGates, voyageRules, wind, type State } from '../src/game/game.ts';
import { friendlyIsland, outposts, type Outpost } from '../src/game/factions.ts';
import { islandAction } from '../src/game/islands.ts';
import { charted } from '../src/game/exploration.ts';
import { reaches } from '../src/game/campaign.ts';
import { canEquip, equip, islandCheckpoint, newLogbook, packedInventory, readIslandCheckpoint, readLogbook, recordVoyage } from '../src/game/save.ts';

const flags = outposts(1);
const allies = flags.filter(post => post.side === 'ally');

function moorAt(post: Outpost, seed: State = initial('rescue')) {
  const now = post.at * voyageRules(seed).duration;
  const positioned = {...seed, elapsed:now, motionTime:now, last:now, lane:post.lane,
    shoreLatch:false, turn:{at:now, position:post.lane, velocity:0}};
  return advance(advance(positioned, {type:'resume', now}), {type:'moor', now});
}
function visit(post:Outpost) {
  const rest = moorAt(post);
  return advance(rest,{type:'land',now:rest.last});
}

test('停泊、上岛和回船期间风向与天气继续变化，船与任务时钟留在靠岸处', () => {
  const dock = moorAt(allies[0],{...initial('rescue'),weatherSeed:17,windSeed:42});
  let s=dock;
  const headings=new Set([wind(s).heading]), skies=new Set([wind(s).type]);
  for (let seconds=1; seconds<=180; seconds++) {
    const now=dock.last+seconds*1000;
    if(seconds===60)s=advance(s,{type:'land',now});
    if(seconds===140)s=advance(s,{type:'board',now});
    s=advance(s,{type:'frame',now});
    headings.add(wind(s).heading);
    skies.add(wind(s).type);
  }
  assert.ok(headings.size>1 && skies.size>1);
  assert.deepEqual([bow(s),s.motionTime,s.elapsed,s.offCourseMs,s.readyAt,s.contact,health(s)],
    [bow(dock),dock.motionTime,dock.elapsed,dock.offCourseMs,dock.readyAt,dock.contact,health(dock)]);
  const restored=readLogbook(JSON.stringify(recordVoyage(newLogbook(),s))).voyage;
  assert.equal(restored.berthTime,180000);
  assert.deepEqual(wind(restored),wind(s));
  assert.deepEqual(wind(advance(castOff(restored),{type:'resume',now:0})),wind(s));
});

test('手动暂停停泊中的风浪，继续后仍在原泊位', () => {
  const dock=moorAt(allies[0]);
  const paused=advance(dock,{type:'pause',now:dock.last+2300});
  assert.equal(paused.phase,'paused');
  assert.equal(paused.berthTime,2300);
  assert.equal(advance(paused,{type:'frame',now:900000}),paused);
  const restored=readLogbook(JSON.stringify(recordVoyage(newLogbook(),paused))).voyage;
  const back=advance(restored,{type:'resume',now:80});
  assert.deepEqual([back.phase,back.berth,back.berthTime],['moored',dock.berth,2300]);
  assert.equal(advance(back,{type:'frame',now:580}).berthTime,2800);
});

test('友岛靠岸先休息，主动上岛和回船都不会推进航程或开航', () => {
  const resting = moorAt(allies[0]);
  assert.equal(resting.phase, 'moored');
  assert.equal(advance(resting, {type:'frame', now:900000}).motionTime, resting.motionTime);
  const island = advance(resting, {type:'land', now:900000});
  assert.equal(island.phase, 'ashore');
  assert.equal(island.motionTime, resting.motionTime);
  assert.equal(advance(island, {type:'resume', now:990000}), island);
  assert.equal(advance(island, {type:'flash', now:990000}), island);
  assert.equal(castOff(island), island);
  const saved = readLogbook(JSON.stringify(recordVoyage(newLogbook(), island))).voyage;
  const aboard = advance(saved, {type:'board', now:1000000});
  assert.deepEqual([saved.phase, aboard.phase, aboard.berth, health(aboard)], ['ashore','moored',resting.berth,12]);
  const sailing = advance(castOff(aboard), {type:'resume', now:1100000});
  assert.equal(sailing.phase, 'sailing');
  assert.equal(sailing.elapsed, resting.elapsed);
  assert.equal(advance(sailing, {type:'land', now:sailing.last}), sailing);
});

test('中立岸、敌岛及练习不开放上岛菜单', () => {
  const neutral: State = {...initial('rescue'), phase:'moored', berth:'bank', shoreLatch:true};
  for (const state of [neutral, moorAt(flags.find(post => post.side==='enemy')!),
    {...neutral, mode:'calm' as const, berth:allies[0].shore}]) {
    assert.equal(advance(state, {type:'land', now:100000}), state);
  }
});

test('向友岛压舵自动靠岸后，留在船上也可以直接离岸', () => {
  const base = initial('rescue'), post = allies[0], now = post.at*voyageRules(base).duration;
  const s = advance({...base,elapsed:now,motionTime:now,lane:-1,helmHeld:true,targetBearing:-Math.PI/2,courseDirection:[0,-1],branchSide:1,
    turn:{at:now,position:post.lane,velocity:0}},{type:'resume',now});
  const rest = advance(s,{type:'frame',now:now+15});
  assert.deepEqual([rest.phase,rest.berth,health(rest)],['moored',post.shore,12]);
  const later=advance(rest,{type:'frame',now:now+90000});
  assert.deepEqual(bow(later),bow(rest));
  assert.ok(later.berthTime>rest.berthTime);
  assert.equal(advance(castOff(rest),{type:'resume',now:now+90000}).phase,'sailing');
});

test('委托只支付一次，买卖核对港券和可售库存，读档保留超过十件的货物', () => {
  let s = visit(allies[0]);
  assert.equal(islandAction(s,{type:'buy',item:'turtle'}),s);
  assert.equal(islandAction(s,{type:'mail',to:'yard'}).vouchers,0);
  s = islandAction(s,{type:'mail',to:'market'});
  assert.equal(s.vouchers,3);
  s = islandAction(s,{type:'buy',item:'turtle'});
  assert.deepEqual([s.vouchers,s.inventory.turtle,s.score],[0,1,0]);
  const reserved = {...s,loadout:['turtle',null] as State['loadout']};
  assert.equal(islandAction(reserved,{type:'sell',item:'turtle'}),reserved);
  s = islandAction(s,{type:'sell',item:'turtle'});
  assert.deepEqual([s.vouchers,s.inventory.turtle],[1,0]);
  s = islandAction({...s,vouchers:2,inventory:{...s.inventory,sailfish:10}},{type:'buy',item:'sailfish'});
  const saved = readLogbook(JSON.stringify(recordVoyage(newLogbook(),s))).voyage;
  const back = advance(advance(saved,{type:'board',now:0}),{type:'land',now:1});
  assert.deepEqual([back.phase,back.vouchers,back.inventory.sailfish],['ashore',0,11]);
  assert.equal(islandAction(back,{type:'mail',to:'market'}),back);
  const atSea = advance(castOff(advance(back,{type:'board',now:0})),{type:'resume',now:1});
  assert.equal(islandAction(atSea,{type:'sell',item:'sailfish'}),atSea);
});

test('各友岛上岸即可装配，换装保留冷却和开舱弹药，回船可用新装备', () => {
  const [market,workshop,tower,exchange] = allies.map(visit);
  assert.deepEqual(allies.map(post=>friendlyIsland(1,post.shore)?.services),[
    ['trade','outfit'],['outfit'],['signal','outfit'],['trade','outfit'],
  ]);
  const marketBook = recordVoyage(newLogbook(),market);
  assert.equal(equip(marketBook,0,'cruise').voyage.loadout[0],'cruise');
  assert.equal(islandAction(workshop,{type:'buy',item:'sailfish'}),workshop);
  assert.equal(islandAction(tower,{type:'buy',item:'sailfish'}),tower);
  const seeded:State = {...workshop,loadout:['flyingfish',null],rounds:[2,0],inventory:{...workshop.inventory,turtle:1}};
  let book = recordVoyage(newLogbook(),seeded);
  assert.equal(equip(book,0,null),book);
  assert.equal(equip(book,1,'survey'),book);
  book = equip(book,1,'cruise');
  assert.deepEqual(book.voyage.loadout,['flyingfish','cruise']);
  book = equip(book,1,'turtle');
  const sailed = advance(castOff(advance(book.voyage,{type:'board',now:0})),{type:'resume',now:42});
  const used = advance(sailed,{type:'cast',slot:1,now:42});
  assert.deepEqual([used.shield,used.inventory.turtle,used.rounds],[true,0,[2,0]]);
  const waiting = {...exchange,readyAt:{...exchange.readyAt,cruise:exchange.motionTime+8000}};
  book = equip(recordVoyage(book,waiting),0,'cruise');
  assert.equal(book.voyage.readyAt.cruise,waiting.motionTime+8000);
  assert.equal(equip(book,1,'cruise'),book);
});

test('守灯岛按谱回灯，错拍可重试，中途读档可接着发出剩余节拍', () => {
  const market = visit(allies[0]);
  assert.equal(islandAction(market,{type:'signal',pulse:'短'}),market);
  const tower:State = {...visit(allies[2]),marks:['lit','lit','lit'],nextFog:3};
  const island = friendlyIsland(1,tower.berth)!;
  const gate = voyageGates(tower)[3], lane = lightLane(tower,3);
  assert.equal(charted(tower.chart,gate,lane),false);
  let s = islandAction(tower,{type:'signal',pulse:'长'});
  s = islandAction(s,{type:'signal',pulse:'长'});
  assert.equal(s.islandWork[island.shore].signals,0);
  s = islandAction(s,{type:'signal',pulse:'长'});
  s = readLogbook(JSON.stringify(recordVoyage(newLogbook(),s))).voyage;
  assert.equal(s.islandWork[island.shore].signals,1);
  s = islandAction(islandAction(s,{type:'signal',pulse:'短'}),{type:'signal',pulse:'长'});
  assert.equal(charted(s.chart,gate,lane),true);
  assert.equal(islandAction(s,{type:'signal',pulse:'长'}),s);
  assert.deepEqual([s.marks,s.delivered,s.elapsed],[tower.marks,tower.delivered,tower.elapsed]);
  const late:State = {...tower,marks:['lit','lit','lit','lit','lit'],phase:'ashore'};
  const atExit = ['长','短','长'].reduce((state,pulse)=>islandAction(state,{type:'signal',pulse:pulse as '长'|'短'}),late);
  assert.ok(charted(atExit.chart,1,0));
});

test('抵港新领的快帆和测距技能可当场装配，上岛仍可选用', () => {
  const awarded = recordVoyage(newLogbook(),{...initial('rescue'),phase:'arrived',delivered:6,marks:Array(5).fill('perfect')});
  assert.ok(canEquip(awarded,0,'sailfish'));
  assert.ok(canEquip(awarded,1,'bearing'));
  const workshop = {...visit(allies[1]),inventory:packedInventory(awarded)};
  const book = recordVoyage(awarded,workshop);
  const fitted = equip(equip(book,0,'sailfish'),1,'bearing');
  assert.deepEqual(fitted.voyage.loadout,['sailfish','bearing']);
});

test('手动存档独立于随后的交易与自动续航，旧版停泊记录仍在船上', () => {
  const anchored = moorAt(allies[0]);
  const dockLog = recordVoyage(newLogbook(),anchored);
  assert.equal(islandCheckpoint(dockLog,1000),null);
  const old = JSON.stringify({...dockLog,version:5},(key,value)=>['vouchers','islandWork','berthTime','pausedAtBerth'].includes(key) ? undefined : value);
  const migrated = readLogbook(old).voyage;
  assert.deepEqual([migrated.phase,migrated.elapsed,migrated.vouchers,migrated.islandWork],['moored',anchored.elapsed,0,{}]);
  assert.deepEqual([migrated.berthTime,migrated.pausedAtBerth],[0,false]);
  const paid = islandAction(advance(migrated,{type:'land',now:0}),{type:'mail',to:'market'});
  const book = recordVoyage(dockLog,paid);
  const slot = JSON.stringify(islandCheckpoint(book,1000));
  const spent = islandAction(paid,{type:'buy',item:'turtle'});
  const auto = recordVoyage(book,advance(spent,{type:'board',now:5}));
  assert.equal(auto.voyage.vouchers,0);
  const restored = readIslandCheckpoint(slot)!;
  assert.deepEqual([restored.savedAt,restored.book.voyage.phase,restored.book.voyage.vouchers,restored.book.voyage.inventory.turtle],[1000,'ashore',3,0]);
  assert.equal(readIslandCheckpoint(JSON.stringify({book:auto,savedAt:1000})),null);
  assert.equal(readIslandCheckpoint('broken'),null);
});

test('进入下个海区保留港券，新友岛有独立的委托进度', () => {
  const dock = islandAction(visit(allies[0]),{type:'mail',to:'market'});
  const end:State = {...dock,phase:'sailing',marks:Array(5).fill('perfect'),nextFog:5,
    nextEncounter:reaches[0].route.length,elapsed:voyageRules(dock).duration-1,motionTime:100,last:100,shoreLatch:false,berth:null};
  const next = advanceVoyage(end,{type:'frame',now:102});
  assert.deepEqual([next.reach,next.vouchers,next.islandWork],[1,3,{}]);
});

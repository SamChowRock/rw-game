import test from 'node:test';
import assert from 'node:assert/strict';
import { newWorld, startGame, arrive, depart, lose, recover, canFit, upgrade, buySupplies, mail, trade, repair, fit, discardItem, spareItemCount, goAshore, board } from '../src/world/harbor.ts';
import { loadWorld, saveWorld, saveCheckpoint, loadCheckpoint, resetWorld, hasCheckpoint } from '../src/world/storage.ts';
import { regions, portLocation, startPort } from '../src/world/atlas.ts';
import { rescue, step } from '../src/world/sailing.ts';
import { createAchievementFeed } from '../src/world/achievement-feed.ts';
import { newLogbook } from '../src/game/save.ts';
import type { World } from '../src/world/types.ts';

function storage():Storage {
  const data = new Map<string,string>();
  return {get length(){return data.size}, key:i=>Array.from(data.keys())[i]??null, clear:()=>data.clear(),
    getItem:k=>data.get(k)??null, setItem:(k,v)=>{data.set(k,v)}, removeItem:k=>{data.delete(k)}};
}
function ashore(w:World,id:string) {
  const region=Object.values(regions).find(r=>r.places.some(p=>p.id===id))!;
  Object.assign(w.ship,{region:region.id, point:[...region.places.find(p=>p.id===id)!.point],phase:'ashore',berth:id});
}
function dock(w:World,id:string) {
  const port=portLocation(id);
  Object.assign(w.ship,{region:port.region,point:[...port.place.point],phase:'sailing',latch:null});arrive(w,id);
}

test('discard removes only the requested spare copies across all three slots',()=>{
  const w=newWorld('normal'),s=w.ship;
  s.loadout=['turtle',null,'turtle'];s.rounds=[0,0,0];s.inventory.turtle=5;s.coins=7;
  assert.equal(spareItemCount(w,'turtle'),3);
  for(const amount of [0,-1,1.5,NaN,Infinity,4,Number.MAX_SAFE_INTEGER+1]){
    assert.equal(discardItem(w,'turtle',amount),false);
    assert.equal(s.inventory.turtle,5);
  }
  assert.ok(discardItem(w,'turtle',1));assert.ok(discardItem(w,'turtle',2));
  assert.equal(discardItem(w,'turtle',1),false);
  assert.deepEqual([s.inventory.turtle,s.loadout,s.coins],[2,['turtle',null,'turtle'],7]);
});

test('discard at sea preserves open magazines, permanent skills and blueprint pages',()=>{
  const w=newWorld('normal');depart(w);
  const s=w.ship;s.inventory.flyingfish=3;s.loadout=['flyingfish','flyingfish'];s.rounds=[2,0];
  s.fragments.bracing=[s.region];
  assert.equal(spareItemCount(w,'flyingfish'),2);
  assert.ok(discardItem(w,'flyingfish',2));assert.equal(discardItem(w,'flyingfish',1),false);
  s.inventory.net=1;assert.ok(discardItem(w,'net',1));assert.equal(s.inventory.net,0);
  for(const id of ['cruise','bracing','unknown','__proto__'])assert.equal(discardItem(w,id,1),false);
  assert.deepEqual([s.inventory.flyingfish,s.rounds,s.loadout,w.progress.aids,s.fragments.bracing],
    [1,[2,0],['flyingfish','flyingfish'],['cruise'],[s.region]]);
});

test('discarding a port prize preserves its seal and leaves older copies usable after reload',()=>{
  const st=storage(),w=newWorld('normal');
  w.ship.inventory.breaker=1;assert.ok(fit(w,0,'breaker'));depart(w);
  w.ship.voyage.doubleDelivery=true;dock(w,'引航港');
  assert.ok(canFit(w,1,'breaker'));
  assert.ok(discardItem(w,'breaker',1));assert.ok(fit(w,0,null));
  assert.ok(canFit(w,1,'breaker'));assert.ok(saveWorld(st,w));
  const saved=loadWorld(st);
  assert.ok(canFit(saved,1,'breaker'));assert.equal(saved.ship.inventory.breaker,1);
  assert.deepEqual(saved.ship.settlement?.fresh,['breaker']);
  assert.deepEqual(saved.progress.seals['引航港'],['breaker']);
});

test('world port settlement restores provisions, distinguishes starvation and starts a fresh voyage',()=>{
  const w=newWorld('normal'),s=w.ship;
  assert.equal(s.phase,'port');depart(w); assert.equal(s.phase,'sailing');
  Object.assign(s,{hp:3,supplies:1,used:.9});dock(w,'引航港');
  assert.equal(w.progress.tutorial,true);assert.equal(s.settlement?.health,3);
  assert.deepEqual([s.supplies,s.used,s.hp],[36,0,12]);
  function callAt(id:string){
    assert.ok(depart(w));dock(w,id);assert.ok(w.progress.ports.includes(id));
  }
  s.coins=15;assert.equal(upgrade(w),false);
  for(const id of ['潮门港','风口渡','北汊口']){
    callAt(id);assert.equal(upgrade(w),false);
  }
  assert.deepEqual([s.coins,s.tier,s.supplies],[15,0,36]);
  callAt('群岛渡');s.coins=5;assert.equal(upgrade(w),false);
  s.coins=15;assert.ok(upgrade(w));assert.deepEqual([s.coins,s.tier,s.supplies],[9,1,60]);
  for(const id of ['白石埠','礁南站']){
    callAt(id);assert.equal(upgrade(w),false);
  }
  callAt('红树渡');s.coins=8;assert.equal(upgrade(w),false);
  s.coins=9;assert.ok(upgrade(w));assert.deepEqual([s.coins,s.tier,s.supplies],[0,2,90]);
  callAt('引航港');
  depart(w);s.supplies=0;dock(w,startPort);assert.equal(s.phase,'lost');assert.equal(s.hp,0);
  recover(w);assert.deepEqual([s.phase,s.berth,s.tier,s.supplies,s.hp],['port','引航港',2,90,12]);
});

test('island mail, supplies, repairs and market charge exactly once per valid transaction',()=>{
  const w=newWorld('normal'),s=w.ship;depart(w);ashore(w,'青帆集');
  mail(w,'yard');assert.equal(s.coins,0);mail(w,'market');mail(w,'market');assert.equal(s.coins,3);
  s.supplies=34;s.used=.8;buySupplies(w);buySupplies(w);assert.deepEqual([s.supplies,s.coins,s.used],[36,2,.8]);
  s.inventory.sailfish=0;trade(w,'sailfish','buy');s.loadout[0]='sailfish';trade(w,'sailfish','sell');assert.equal(s.inventory.sailfish,1);
  ashore(w,'杉木坞');s.coins=3;s.hp=8;s.voyage.groundings=1;repair(w);
  assert.deepEqual([s.coins,s.hp,s.voyage.paidRepair],[2,10,true]);
});

test('earlier checkpoint restores exact ship and credits missing reward once per port while retaining chart edits',()=>{
  const st=storage(),w=newWorld('normal');depart(w);ashore(w,'青帆集');
  w.ship.used=.37;w.ship.coins=2;saveCheckpoint(st,w);
  for(const port of [startPort,'引航港']) {
    w.ship.voyage.approached=['1','2','3','4','5'];dock(w,port);
    assert.ok(canFit(w,0,'bearing'));assert.ok(canFit(w,0,'sailfish'));
  }
  w.progress.markers=[{id:'m',region:w.ship.region,point:[...w.ship.point],label:'入口'}];w.progress.destination='m';
  w.ship.coins=20;w.ship.used=.99;w.ship.inventory.sailfish=0;
  const back=loadCheckpoint(st,w)!;
  assert.deepEqual([back.ship.phase,back.ship.coins,back.ship.used,back.ship.inventory.sailfish],['ashore',2,.37,4]);
  assert.equal(back.progress.destination,'m');assert.equal(back.progress.tutorial,true);
  assert.equal(loadCheckpoint(st,back)!.ship.inventory.sailfish,4);
  saveCheckpoint(st,back);back.ship.inventory.sailfish=0;
  assert.equal(loadCheckpoint(st,back)!.ship.inventory.sailfish,4);
  assert.equal(hasCheckpoint(st,newWorld('normal')),false);
});

test('new seal skills and items can fill free slots on the awarding port visit, including after a reload',()=>{
  const st=storage(),w=newWorld('normal');depart(w);
  w.ship.voyage.delivered=2;dock(w,'引航港');
  assert.ok(saveWorld(st,w));
  const saved=loadWorld(st);
  assert.ok(fit(saved,0,'survey'));assert.equal(canFit(saved,1,'survey'),false);
  assert.ok(fit(saved,1,'dolphin'));assert.equal(canFit(saved,0,'dolphin'),false);
  assert.ok(depart(saved));
  assert.deepEqual(saved.ship.loadout,['survey','dolphin']);
});

test('every friendly island allows refitting as soon as the player lands',()=>{
  const w=newWorld('normal');depart(w);
  for(const region of Object.values(regions))for(const island of region.places.filter(p=>p.kind==='island')){
    Object.assign(w.ship,{region:region.id,phase:'moored',berth:island.id,point:island.point});
    assert.equal(canFit(w,0,'cruise'),false);
    assert.ok(goAshore(w));
    assert.ok(fit(w,0,'cruise'),island.id);
    assert.ok(fit(w,1,'sailfish'),island.id);
    assert.ok(board(w));assert.equal(fit(w,0,null),false);
  }
});

test('refresh, migration and reset keep old keys intact while importing available assets once',()=>{
  const st=storage(),book=newLogbook();book.voyage.vouchers=8;book.voyage.inventory.turtle=2;
  book.seals[0]=['sailfish'];st.setItem('fog-harbor-logbook-v1',JSON.stringify(book));
  st.setItem('fog-harbor-calm','125');st.setItem('fog-harbor-island-save','backup');
  const w=loadWorld(st);assert.equal(w.ship.coins,8);assert.equal(w.ship.inventory.turtle,2);
  assert.ok(w.progress.aids.includes('bearing'));assert.equal(w.progress.practice.calm,125);
  assert.ok(startGame(w,'normal'));assert.ok(saveWorld(st,w));
  depart(w);w.ship.coins=1;assert.equal(saveWorld(st,w),false);
  const resumed=loadWorld(st);
  assert.equal(resumed.ship.phase,'port');assert.equal(resumed.ship.coins,8);
  ashore(resumed,'青帆集');saveWorld(st,resumed);assert.equal(loadWorld(st).ship.phase,'ashore');
  saveCheckpoint(st,resumed);const fresh=resetWorld(st);
  assert.equal(hasCheckpoint(st,fresh),false);assert.equal(loadWorld(st).ship.coins,0);assert.equal(fresh.progress.practice.calm,0);
  assert.equal(st.getItem('fog-harbor-island-save'),'backup');assert.ok(st.getItem('fog-harbor-logbook-v1'));
});

test('opened ammunition prevents refitting a slot and expires when its voyage ends',()=>{
  const w=newWorld('normal');depart(w);ashore(w,'杉木坞');w.ship.loadout=['flyingfish',null];w.ship.rounds=[2,0];
  fit(w,0,null);assert.equal(w.ship.loadout[0],'flyingfish');
  lose(w,'断粮');recover(w);assert.deepEqual(w.ship.rounds,[0,0]);assert.equal(w.ship.loadout[0],null);
});

test('island handovers pay each new passenger and count toward double and safe return seals',async()=>{
  const {handoverAtIsland}=await import('../src/world/harbor.ts');
  const w=newWorld('normal'),s=w.ship;depart(w);s.aboard=2;
  assert.equal(handoverAtIsland(w),false);ashore(w,'青帆集');
  assert.ok(board(w));assert.equal(handoverAtIsland(w),false);assert.ok(goAshore(w));s.charge=true;
  assert.equal(handoverAtIsland(w),true);assert.equal(handoverAtIsland(w),false);
  s.aboard=1;assert.equal(handoverAtIsland(w),true);
  assert.deepEqual([s.charge,s.voyage.score,s.coins,s.voyage.delivered,s.voyage.deliveredAt],[true,900,3,3,[]]);
  dock(w,startPort);assert.deepEqual(w.progress.seals[startPort],['breaker','dolphin']);
});

test('every ocean port can award its own eight non-repeatable seals over multiple voyages',()=>{
  const w=newWorld('normal');
  const oceanPorts=Object.values(regions).filter(r=>r.id!=='西湾新手村').flatMap(r=>r.places.filter(p=>p.kind==='port'));
  assert.equal(oceanPorts.length,36);
  for(const port of oceanPorts){
    depart(w);Object.assign(w.ship.voyage,{delivered:2,doubleDelivery:true,approached:['1','2','3','4','5'],
      crossedLit:['1','2'],deliveredAt:['3','4'],escaped:true,evadedShell:true});dock(w,port.id);
    depart(w);Object.assign(w.ship.voyage,{groundings:1,paidRepair:true});dock(w,port.id);
    depart(w);Object.assign(w.ship.voyage,{groundings:1,paidRepair:true});dock(w,port.id);
    assert.equal(w.progress.seals[port.id].length,8);
  }
  assert.ok(Object.entries(w.ship.inventory).every(([id,n])=>n===36+(id==='sailfish'?2:0)));assert.equal(w.ship.credited.filter(id=>!id.startsWith('outfit/')).length,36*8);
});

test('fresh achievements stay queued across departure and old settlements do not replay on load',()=>{
  const w=newWorld('normal'),shown:string[]=[];
  const feed=createAchievementFeed(w,notice=>{if(notice)shown.push(notice.title);});
  depart(w);
  Object.assign(w.ship.voyage,{doubleDelivery:true,delivered:2});
  dock(w,'引航港');feed.sync(w);
  const saved=structuredClone(w);
  feed.sync(w);depart(w);feed.sync(w);
  assert.deepEqual(shown,['同舟共济']);
  feed.tick(5000);assert.deepEqual(shown,['同舟共济','空海归航']);
  feed.sync(saved);feed.tick(10000);
  assert.deepEqual(shown,['同舟共济','空海归航']);
  saved.progress.won=true;feed.sync(saved);feed.sync(saved);feed.tick(5000);
  assert.deepEqual(shown,['同舟共济','空海归航','点亮全世界']);
});

test('checkpoint ledger preserves consumed awards, latest marker removal and exact passenger count',()=>{
  const st=storage(),w=newWorld('normal');
  depart(w);w.ship.voyage.doubleDelivery=true;dock(w,'引航港');
  depart(w);w.ship.inventory.breaker--;ashore(w,'青帆集');w.ship.aboard=2;
  w.progress.markers=[{id:'old',point:portLocation(startPort).place.point,region:portLocation(startPort).region,label:'旧标记'}];w.progress.destination='old';
  saveCheckpoint(st,w);w.ship.aboard=0;w.progress.markers=[];w.progress.destination=null;
  w.progress.lights['北风灯']='lit';w.progress.crossings.push('北风灯');
  const back=loadCheckpoint(st,w)!;
  assert.deepEqual([back.ship.inventory.breaker,back.ship.aboard,back.progress.destination,back.progress.markers],[0,2,null,[]]);
  assert.deepEqual([back.progress.crossings,back.progress.lights],[['北风灯'],{'北风灯':'lit'}]);
  const key=st.key(0)!;st.setItem(key,'{}');assert.equal(hasCheckpoint(st,w),false);
});

test('signal completes once for an already discovered local exit and charts its approach',async()=>{
  const {signal}=await import('../src/world/harbor.ts');const w=newWorld('normal');
  depart(w);ashore(w,'白鹭灯屿');
  const r=regions[w.ship.region],exit=r.exits[0];w.progress.visited.push(r.id);
  assert.equal(signal(w,'短',exit.id),false);
  w.progress.charts[r.id]={cells:{},places:['航口/'+exit.id]};
  signal(w,'长',exit.id);assert.equal(w.ship.voyage.islandWork['白鹭灯屿'].signals,0);
  for(const pulse of ['短','长','短'] as const)assert.equal(signal(w,pulse,exit.id),true);
  assert.ok(Object.keys(w.progress.charts[r.id].cells).length);assert.equal(signal(w,'短',exit.id),false);
});

test('entering a port hands over the passengers before scoring the voyage and awarding its seals',()=>{
  const w=newWorld('normal'),s=w.ship;
  assert.ok(depart(w));
  s.point=[290,500];assert.ok(rescue(w));
  s.point=[640,500];assert.ok(rescue(w));
  s.point=[...portLocation('引航港').place.point];
  step(w,10);
  assert.equal(s.phase,'port');
  assert.deepEqual([s.aboard,s.coins,s.settlement?.delivered,s.settlement?.score,w.progress.best['引航港']],[0,2,2,600,600]);
  assert.deepEqual(s.settlement?.fresh,['breaker','dolphin']);
  assert.deepEqual(s.voyage.deliveredAt,[]);
  assert.equal(arrive(w,'引航港'),false);
  assert.ok(depart(w));dock(w,startPort);
  assert.deepEqual([s.aboard,s.coins,s.settlement?.delivered,s.settlement?.score],[0,2,0,0]);
});

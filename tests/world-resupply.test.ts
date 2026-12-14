import test from 'node:test';
import assert from 'node:assert/strict';
import type { Skill } from '../src/game/campaign.ts';
import { harborReef, regions } from '../src/world/atlas.ts';
import { arrive, board, castOff, depart, discardItem, fit, goAshore, lose, newWorld, recover, slotQuantity, spareItemCount, trade } from '../src/world/harbor.ts';
import { usePassageFind } from '../src/world/passage-events.ts';
import { resupplySlot } from '../src/world/resupply.ts';
import { cast, gearCooldownSeconds, moor, step } from '../src/world/sailing.ts';
import { blueprints, collectFragment } from '../src/world/ship-upgrades.ts';
import { loadCheckpoint, loadWorld, saveCheckpoint, saveWorld } from '../src/world/storage.ts';
import type { World } from '../src/world/types.ts';

function sail(w:World) {
  assert.ok(depart(w));
  Object.assign(w.ship,{point:[820,500],latch:null,seed:1});
  w.ship.voyage.passage={random:17,remaining:400,bag:[],recent:[],active:[]};
}
function receive(w:World,item?:Skill) {
  const s=w.ship;
  s.voyage.passage!.active.push({kind:item?'cargo':'fisher',cargoItem:item,point:[...s.point],expiresAt:s.voyage.ms+45000});
  assert.ok(usePassageFind(w));
  assert.equal(usePassageFind(w),false);
}
function ashore() {
  const w=newWorld('normal'),s=w.ship;
  w.progress.quests['main-first']='claimed';
  assert.ok(fit(w,0,'sailfish',2));sail(w);assert.ok(cast(w,0));
  s.voyage.ms+=8000;assert.ok(cast(w,0));
  Object.assign(s,{point:[2999,500],helm:0,heading:0,speed:30,anchorUntil:20000});
  step(w,150);assert.equal(s.region,'潮门湾');
  s.point=[...regions[s.region].places.find(p=>p.id==='青帆集')!.point];
  assert.ok(moor(w));assert.ok(goAshore(w));
  return w;
}
function memory():Storage{
  const entries=new Map<string,string>();
  return {get length(){return entries.size;},key:i=>[...entries.keys()][i]??null,clear:()=>entries.clear(),
    removeItem:k=>{entries.delete(k);},getItem:k=>entries.get(k)??null,setItem:(k,v)=>{entries.set(k,v);}};
}

test('a fisher replaces the spent sail only from the newly received copy and keeps its cooldown',()=>{
  const w=newWorld('normal'),s=w.ship;
  assert.ok(fit(w,0,'sailfish'));sail(w);
  receive(w);assert.equal(slotQuantity(s,0),1);
  assert.ok(cast(w,0));assert.equal(s.loadout[0],null);assert.equal(spareItemCount(w,'sailfish'),2);
  assert.equal(fit(w,0,'cruise'),false);
  receive(w,'turtle');assert.deepEqual(s.loadout,[null,null]);
  receive(w);assert.deepEqual(s.loadout,['sailfish',null]);assert.match(s.message,/补回槽一/);
  assert.equal(gearCooldownSeconds(s,'sailfish'),8);assert.equal(cast(w,0),false);
  assert.equal(discardItem(w,'sailfish',3),false);
  assert.ok(discardItem(w,'sailfish',2));assert.equal(s.inventory.sailfish,1);
  s.voyage.ms+=8000;assert.ok(cast(w,0));assert.equal(s.inventory.sailfish,0);
});

test('each find fills one empty matching slot before partial stacks, up to the original quantities',()=>{
  const w=newWorld('normal'),s=w.ship;
  for(const page of blueprints.instrumentRack.pages)collectFragment(w,'instrumentRack',page.sea);
  s.inventory.sailfish=5;
  assert.ok(fit(w,0,'sailfish',3));assert.ok(fit(w,1,'sailfish'));assert.ok(fit(w,2,'sailfish'));
  sail(w);
  for(const slot of [0,0,2,1] as const){assert.ok(cast(w,slot));s.voyage.ms+=8000;}
  const counts=()=>[slotQuantity(s,0),slotQuantity(s,1),slotQuantity(s,2),spareItemCount(w,'sailfish'),s.inventory.sailfish];
  assert.deepEqual(resupplySlot(s,0),{id:'sailfish',quantity:3});
  assert.deepEqual(resupplySlot(s,1),{id:'sailfish',quantity:1});
  assert.deepEqual(counts(),[1,0,0,0,1]);
  receive(w);assert.deepEqual(counts(),[1,1,0,0,2]);assert.match(s.message,/补回槽二/);
  assert.equal(resupplySlot(s,1),undefined);
  receive(w,'sailfish');assert.deepEqual(counts(),[1,1,1,0,3]);assert.match(s.message,/补回槽三/);
  receive(w);assert.deepEqual(counts(),[2,1,1,0,4]);
  receive(w);assert.deepEqual(counts(),[3,1,1,0,5]);
  receive(w);assert.deepEqual(counts(),[3,1,1,1,6]);assert.doesNotMatch(s.message,/补回/);
  assert.equal(s.voyage.resupplySlots,undefined);
  assert.ok(cast(w,1));receive(w);
  assert.equal(cast(w,0),false);assert.equal(cast(w,1),false);assert.equal(cast(w,2),false);
  assert.deepEqual(counts(),[3,1,1,1,6]);
});

test('the grapple restores a spent plate without reactivating it or changing its cooldown',()=>{
  const w=newWorld('normal'),s=w.ship;
  w.progress.aids.push('grapple');assert.ok(fit(w,0,'turtle'));assert.ok(fit(w,1,'grapple'));
  sail(w);assert.ok(cast(w,0));s.shield=false;
  const ready=s.readyAt.turtle;
  s.voyage.passage!.active.push({kind:'cargo',cargoItem:'turtle',point:[950,500],expiresAt:45000});
  assert.ok(cast(w,1));assert.equal(s.loadout[0],'turtle');assert.match(s.message,/补回槽一/);
  assert.deepEqual([s.shield,s.readyAt.turtle,s.inventory.turtle,spareItemCount(w,'turtle'),s.coins],[false,ready,1,0,1]);
});

test('other navigation items refill only after a successful use',()=>{
  for(const id of ['ray','windlass','breaker','dolphin'] as const){
    const w=newWorld('normal'),s=w.ship;
    s.inventory[id]=1;assert.ok(fit(w,1,id));sail(w);
    if(id==='breaker')Object.assign(s,{region:harborReef.region,point:[1400,1390],heading:0});
    if(id==='dolphin'){
      assert.equal(cast(w,1),false);assert.equal(s.voyage.resupplySlots,undefined);
      s.point=[290,590];
    }
    assert.ok(cast(w,1),id);receive(w,id);
    assert.deepEqual([s.loadout[1],s.inventory[id],spareItemCount(w,id)],[id,1,0]);
  }
});

test('crossings, island saves and checkpoints keep the original stack size and remaining cooldown',()=>{
  const w=ashore(),store=memory();
  assert.ok(saveWorld(store,w));assert.ok(saveCheckpoint(store,w));
  const back=loadWorld(store);
  for(const restored of [back,loadCheckpoint(store,back)!]){
    const s=restored.ship;
    assert.ok(board(restored));assert.ok(castOff(restored));
    assert.equal(s.inventory.sailfish,0);
    receive(restored);assert.equal(slotQuantity(s,0),1);assert.equal(cast(restored,0),false);
    receive(restored);receive(restored);assert.equal(slotQuantity(s,0),2);assert.equal(spareItemCount(restored,'sailfish'),1);
  }
});

test('refitting on an island, docking at a formal port or losing the ship retires spent slots',()=>{
  const w=ashore(),s=w.ship;
  assert.ok(fit(w,0,'cruise'));assert.equal(s.voyage.resupplySlots,undefined);
  assert.ok(board(w));assert.ok(castOff(w));receive(w);assert.equal(s.loadout[0],'cruise');
  for(const lost of [false,true]){
    const w=newWorld('normal'),s=w.ship;
    assert.ok(fit(w,0,'sailfish'));sail(w);assert.ok(cast(w,0));assert.ok(s.voyage.resupplySlots);
    if(lost){lose(w,'迷航');assert.equal(s.voyage.resupplySlots,undefined);assert.ok(recover(w));}
    else {s.point=[2850,500];assert.ok(arrive(w,'引航港'));}
    assert.equal(s.voyage.resupplySlots,undefined);
    sail(w);receive(w);assert.equal(s.loadout[0],null);
  }
});

test('an island purchase stays spare and refitting the same item sets a fresh target',()=>{
  const w=ashore(),s=w.ship;
  s.coins=10;assert.ok(trade(w,'sailfish','buy'));
  assert.equal(s.loadout[0],null);assert.equal(spareItemCount(w,'sailfish'),1);
  assert.deepEqual(resupplySlot(s,0),{id:'sailfish',quantity:2});
  assert.equal(fit(w,0,'sailfish',2),false);assert.ok(resupplySlot(s,0));
  assert.ok(fit(w,0,'sailfish'));assert.equal(resupplySlot(s,0),undefined);
  assert.ok(board(w));assert.ok(castOff(w));s.voyage.ms+=8000;
  assert.ok(cast(w,0));assert.deepEqual(resupplySlot(s,0),{id:'sailfish',quantity:1});
  receive(w);receive(w);
  assert.equal(slotQuantity(s,0),1);assert.equal(spareItemCount(w,'sailfish'),1);
});

test('a malformed or legacy island save never equips an unknown, ineligible or over-capacity item',()=>{
  const w=ashore(),store=memory(),key='fog-harbor-world-v1';
  assert.ok(fit(w,1,'cruise'));
  for(const bad of [undefined,null,[],{id:'windlass',quantity:0},{id:'sailfish',quantity:4},{id:'fake',quantity:1},
    {id:'sailfish',quantity:1.5},{id:'cruise',quantity:1},{id:'net',quantity:1},{id:'flyingfish',quantity:1}]){
    const raw=JSON.parse(JSON.stringify(w));
    raw.ship.voyage.resupplySlots=bad===undefined?undefined:{0:bad,1:{id:'sailfish',quantity:2},2:{id:'turtle',quantity:1}};
    store.setItem(key,JSON.stringify(raw));
    const back=loadWorld(store);
    assert.equal(back.id,w.id);assert.equal(back.ship.voyage.resupplySlots,undefined);
    assert.ok(board(back));assert.ok(castOff(back));receive(back);
    assert.deepEqual(back.ship.loadout,[null,'cruise']);
  }
});

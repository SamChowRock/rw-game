import test from 'node:test';
import assert from 'node:assert/strict';
import { depart, fit, fitEmptySlot, newWorld, slotQuantity } from '../src/world/harbor.ts';
import { firstOutfitDue, takePassageSpare } from '../src/world/passage-gear.ts';
import { acceptQuest, questJournal } from '../src/world/quests.ts';
import { saveWorld, loadWorld } from '../src/world/storage.ts';

test('实操分别记录港务所、海图、背包，装配只发生在背包这一步，不改主线',()=>{
  const w=newWorld('normal'),s=w.ship;
  const rows=new Map<string,string>();
  const store:Storage={get length(){return rows.size;},key:i=>Array.from(rows.keys())[i]??null,
    getItem:key=>rows.get(key)??null,setItem:(key,value)=>{rows.set(key,value);},
    removeItem:key=>{rows.delete(key);},clear:()=>rows.clear()};
  for(const stage of ['station','atlas','outfit'] as const){
    w.progress.pilotIntroPending=stage;
    assert.ok(saveWorld(store,w));
    const saved=loadWorld(store);
    assert.equal(saved.progress.pilotIntroPending,stage);
    assert.equal(firstOutfitDue(saved),stage==='outfit');
    assert.equal(questJournal(saved)[0].title,'湾口试航');
    assert.equal(saved.progress.quests['main-first'],undefined);
  }
  assert.ok(fitEmptySlot(w,'turtle'));
  assert.equal(slotQuantity(s,0),1);
  assert.equal(s.inventory.turtle,1);
  assert.equal(s.shield,false);
});

test('只在实操时强制装配一次，完成后可以卸下护板、接单、解缆',()=>{
  const w=newWorld('normal');
  assert.ok(fit(w,1,'turtle'));
  w.progress.pilotLessons!.outfit=true;
  delete w.progress.pilotIntroPending;
  assert.ok(fit(w,1,'cruise'));
  assert.ok(acceptQuest(w,'main-first'));
  assert.equal(firstOutfitDue(w),false);
  assert.ok(depart(w));
});

test('装配实操中缺护板可补领一次，满槽仍可换装。既有存档沿用原有补课',()=>{
  const w=newWorld('normal'),s=w.ship;
  w.progress.pilotIntroPending='outfit';
  s.inventory.turtle=0;s.loadout=['sailfish','cruise'];
  assert.ok(takePassageSpare(w));
  assert.equal(takePassageSpare(w),false);
  assert.ok(fit(w,1,'turtle'));
  assert.deepEqual(s.loadout,['sailfish','turtle']);
  assert.equal(w.progress.aids.includes('cruise'),true);
  const old=newWorld('normal');
  delete old.progress.pilotIntroPending;
  assert.equal(firstOutfitDue(old),false);
  old.progress.quests['main-first']='active';
  assert.ok(firstOutfitDue(old));
  delete old.progress.pilotLessons;
  assert.equal(firstOutfitDue(old),false);
});

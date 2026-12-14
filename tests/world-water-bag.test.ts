import test from 'node:test';
import assert from 'node:assert/strict';
import * as campaign from '../src/game/campaign.ts';
import { regions } from '../src/world/atlas.ts';
import { board, castOff, depart, discardItem, fit, goAshore, newWorld, slotQuantity, spareItemCount } from '../src/world/harbor.ts';
import { gearEffects } from '../src/world/labels.ts';
import { usePassageFind } from '../src/world/passage-events.ts';
import { resupplySlot } from '../src/world/resupply.ts';
import * as sailing from '../src/world/sailing.ts';
import { buyAtShop, localShop } from '../src/world/shop.ts';
import { loadCheckpoint, loadWorld, saveCheckpoint, saveWorld } from '../src/world/storage.ts';

function atSea(quantity=1){
  const w=newWorld('normal'),s=w.ship;
  s.inventory.waterBag=quantity;
  assert.ok(fit(w,0,'waterBag',quantity));assert.ok(depart(w));
  Object.assign(s,{point:[820,500],latch:null,seed:2});
  return w;
}
function memory():Storage{
  const entries=new Map<string,string>();
  return {get length(){return entries.size;},key:i=>[...entries.keys()][i]??null,clear:()=>entries.clear(),
    removeItem:k=>{entries.delete(k);},getItem:k=>entries.get(k)??null,setItem:(k,v)=>{entries.set(k,v);}};
}

test('the water bag is advanced world gear, sold at rigging shops for four coins without changing legacy seals',()=>{
  const w=newWorld('normal'),s=w.ship;
  assert.equal(s.inventory.waterBag,0);
  assert.equal(campaign.skillIds.length,8);
  assert.equal(Object.hasOwn(campaign.legacyGear,'waterBag'),false);
  assert.equal(Object.hasOwn(campaign.emptyInventory(),'waterBag'),false);
  assert.equal(campaign.itemGrade('waterBag'),'进阶');
  assert.equal(campaign.gear.waterBag.cooldown,20000);
  assert.match(gearEffects.waterBag,/晴.*3.*阴.*5.*暴雨.*8/);
  s.coins=4;
  assert.equal(buyAtShop(w,'gear:waterBag'),false);
  Object.assign(s,{region:'潮门湾',berth:'风口渡',lastPort:'风口渡'});
  const shop=localShop(w)!;
  assert.match(shop.name,/帆索行/);
  const offer=shop.offers.find(o=>o.id==='gear:waterBag');
  assert.deepEqual([offer?.title,offer?.price],['集雨水囊',4]);
  assert.ok(buyAtShop(w,'gear:waterBag'));assert.equal(buyAtShop(w,'gear:waterBag'),false);
  assert.deepEqual([s.coins,s.inventory.waterBag,spareItemCount(w,'waterBag')],[0,1,1]);
  assert.ok(discardItem(w,'waterBag',1));assert.equal(s.inventory.waterBag,0);
});

test('weather at activation determines both the water-bag forecast and actual supplies, even under calm seas',()=>{
  const w=atSea(3),s=w.ship;
  s.supplies=10;s.used=.75;
  for(const [seed,weather,gain] of [[2,'clear',3],[1,'overcast',5],[0,'storm',8]] as const){
    s.seed=seed;
    if(weather==='storm')s.voyage.calmUntil=s.voyage.ms+10000;
    assert.equal(sailing.windFor(w).type,weather);
    const old=s.supplies;
    assert.equal(sailing.waterBagGain(w),gain);assert.ok(sailing.cast(w,0));
    assert.equal(s.supplies,old+gain);assert.equal(s.used,.75);
    assert.ok(s.message.includes('+'+gain));assert.equal(sailing.gearCooldownSeconds(s,'waterBag'),20);
    s.voyage.ms+=20000;
  }
  assert.equal(s.inventory.waterBag,0);assert.equal(s.loadout[0],null);
  assert.deepEqual(resupplySlot(s,0),{id:'waterBag',quantity:3});
});

test('a full hold leaves the bag untouched, a near-full upgraded hold admits only what fits',()=>{
  const w=atSea(2),s=w.ship;
  assert.equal(sailing.waterBagGain(w),0);assert.equal(sailing.cast(w,0),false);
  assert.match(s.message,/满/);
  assert.deepEqual([s.readyAt.waterBag,s.inventory.waterBag,slotQuantity(s,0),resupplySlot(s,0)],[undefined,2,2,undefined]);
  s.tier=1;s.supplies=58;
  assert.equal(sailing.waterBagGain(w),2);assert.ok(sailing.cast(w,0));
  assert.equal(s.supplies,60);assert.equal(s.inventory.waterBag,1);
  s.supplies=20;s.voyage.ms+=19999;
  assert.equal(sailing.cast(w,0),false);assert.equal(s.inventory.waterBag,1);
  s.voyage.ms++;assert.ok(sailing.cast(w,0));assert.equal(s.supplies,23);
});

test('an island save preserves pending water bags, the rolled crate and the shared cooldown',()=>{
  const w=atSea(),s=w.ship,store=memory();
  s.supplies=10;assert.ok(sailing.cast(w,0));
  s.region='潮门湾';w.progress.visited.push(s.region);
  s.point=[...regions[s.region].places.find(p=>p.id==='青帆集')!.point];
  assert.ok(sailing.moor(w));assert.ok(goAshore(w));
  s.voyage.passage={random:17,remaining:400,bag:[],recent:[],active:[
    {kind:'cargo',point:[...s.point],cargoItem:'waterBag',expiresAt:45000},
  ]};
  assert.ok(saveWorld(store,w));assert.ok(saveCheckpoint(store,w));
  const back=loadWorld(store);
  for(const resumed of [back,loadCheckpoint(store,back)!]){
    const ship=resumed.ship;
    assert.equal(resupplySlot(ship,0)?.id,'waterBag');
    assert.ok(board(resumed));assert.ok(castOff(resumed));
    assert.ok(usePassageFind(resumed));assert.equal(usePassageFind(resumed),false);
    assert.match(ship.message,/进阶.*集雨水囊.*补回槽一/);
    assert.deepEqual([ship.inventory.waterBag,ship.loadout[0],ship.coins],[1,'waterBag',1]);
    assert.equal(sailing.cast(resumed,0),false);assert.equal(sailing.gearCooldownSeconds(ship,'waterBag'),20);
  }
});

test('old worlds gain an empty water-bag stock while saved equipped stacks remain reserved',()=>{
  const w=newWorld('normal'),store=memory();
  const old=JSON.stringify(w,(key,value)=>key==='waterBag'?undefined:value);
  store.setItem('fog-harbor-world-v1',old);
  const back=loadWorld(store);
  assert.equal(back.id,w.id);assert.equal(back.ship.inventory.waterBag,0);
  back.ship.inventory.waterBag=3;assert.ok(fit(back,1,'waterBag',2));assert.ok(saveWorld(store,back));
  const loaded=loadWorld(store);
  assert.deepEqual([loaded.ship.inventory.waterBag,slotQuantity(loaded.ship,1),spareItemCount(loaded,'waterBag')],[3,2,1]);
});

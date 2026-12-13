import assert from 'node:assert/strict';
import test from 'node:test';
import { regions, village } from '../src/world/atlas.ts';
import { useChartFragment } from '../src/world/chart-fragments.ts';
import { mail, newWorld, returnToLastPort, startGame } from '../src/world/harbor.ts';
import { creditQuestRewards } from '../src/world/quests.ts';
import { collectFragment } from '../src/world/ship-upgrades.ts';
import { buyAtShop } from '../src/world/shop.ts';
import { loadCheckpoint, loadWorld, resetWorld, saveCheckpoint, saveWorld } from '../src/world/storage.ts';
import type { World } from '../src/world/types.ts';

const autoKey='fog-harbor-world-v1',islandKey='fog-harbor-world-island-v1';

function memory():Storage {
  const data=new Map<string,string>();
  return {get length(){return data.size;},key:i=>[...data.keys()][i]??null,
    getItem:k=>data.get(k)??null,setItem:(k,v)=>{data.set(k,v);},
    removeItem:k=>{data.delete(k);},clear:()=>data.clear()};
}

function landAtQingfan(w:World) {
  const sea=regions['潮门湾'],island=sea.places.find(p=>p.id==='青帆集')!;
  if(!w.progress.visited.includes(sea.id))w.progress.visited.push(sea.id);
  Object.assign(w.ship,{region:sea.id,berth:island.id,point:[...island.point],phase:'ashore'});
}

test('pre-shop port saves and island checkpoints keep their original coins and start with no purchases',()=>{
  const store=memory(),w=newWorld('normal'),oldSave=()=>JSON.stringify(w,(key,value)=>key==='shop'?undefined:value);
  w.ship.coins=11;
  store.setItem(autoKey,oldSave());
  landAtQingfan(w);
  w.ship.coins=7;
  collectFragment(w,'frames','松门峡');
  store.setItem(islandKey,oldSave());

  const port=loadWorld(store);
  assert.equal(port.id,w.id);
  assert.equal(port.ship.coins,11);
  assert.deepEqual(port.progress.shop,{chartBought:0,chartSpent:0,pages:[]});
  const island=loadCheckpoint(store,port);
  assert.ok(island);
  assert.equal(island.ship.coins,7);
  assert.deepEqual(island.ship.fragments,{frames:['松门峡']});
  assert.deepEqual(island.progress.shop,{chartBought:0,chartSpent:0,pages:[]});
  assert.ok(saveWorld(store,island));
  assert.equal(loadWorld(store).ship.berth,'青帆集');
});

test('damaged shop receipts keep unique pages from their real source seas and bounded chart counts',()=>{
  const store=memory(),w=newWorld('normal'),raw=JSON.parse(JSON.stringify(w));
  raw.ship.coins=13;
  raw.progress.shop={chartBought:3,chartSpent:7,pages:[
    null,{id:'frames',sea:'松门峡'},{id:'frames',sea:'松门峡'},{id:'frames',sea:village},
    {id:'missing',sea:'鸣钟群岛'},{id:'__proto__',sea:village},{id:'bracing',sea:village},
  ]};
  store.setItem(autoKey,JSON.stringify(raw));
  const loaded=loadWorld(store);
  assert.equal(loaded.id,w.id);
  assert.equal(loaded.ship.coins,13);
  assert.deepEqual(loaded.progress.shop,{chartBought:3,chartSpent:3,pages:[
    {id:'frames',sea:'松门峡'},{id:'bracing',sea:village},
  ]});
  assert.deepEqual(loaded.ship.fragments,{frames:['松门峡'],bracing:[village]});

  for(const corrupt of [null,{chartBought:Number.MAX_SAFE_INTEGER+1,chartSpent:1,pages:'bad'},
    {chartBought:0.5,chartSpent:-1,pages:[]},{chartSpent:1}]){
    raw.progress.shop=corrupt;
    store.setItem(autoKey,JSON.stringify(raw));
    const back=loadWorld(store);
    assert.equal(back.id,w.id);
    assert.equal(back.ship.coins,13);
    assert.deepEqual(back.progress.shop,{chartBought:0,chartSpent:0,pages:[]});
  }
});

test('a grapple receipt restores the learned skill and charges a pre-purchase checkpoint just once',()=>{
  const store=memory(),w=loadWorld(store);
  assert.ok(startGame(w,'normal'));
  landAtQingfan(w);
  w.ship.coins=25;
  assert.ok(saveCheckpoint(store,w));
  assert.ok(buyAtShop(w,'aid:grapple'));
  assert.ok(saveWorld(store,w));
  const raw=JSON.parse(store.getItem(autoKey)!);
  raw.progress.aids=['cruise'];
  store.setItem(autoKey,JSON.stringify(raw));
  let current=loadWorld(store);
  for(let i=0;i<2;i++){
    assert.equal(current.ship.coins,13);
    assert.deepEqual(current.progress.aids,['cruise','grapple']);
    const back=loadCheckpoint(store,current);
    assert.ok(back);
    assert.equal(back.ship.coins,13);
    assert.deepEqual(back.progress.aids,['cruise','grapple']);
    assert.equal(buyAtShop(back,'aid:grapple'),false);
    assert.ok(saveWorld(store,back));
    current=loadWorld(store);
  }
  const fresh=resetWorld(store,current,'normal');
  assert.ok(fresh);
  assert.deepEqual(fresh.progress.aids,['cruise']);
  landAtQingfan(fresh);
  fresh.ship.coins=12;
  assert.ok(buyAtShop(fresh,'aid:grapple'));
});

test('an invalid or missing purchase receipt cannot unlock a saved grappling slot',()=>{
  const store=memory(),w=newWorld('normal');
  w.ship.coins=12;
  landAtQingfan(w);
  const raw=JSON.parse(JSON.stringify(w));
  raw.progress.aids.push('grapple');
  raw.ship.loadout[0]='grapple';
  for(const invalid of [undefined,'true',false]){
    raw.progress.shop.grappleBought=invalid;
    store.setItem(autoKey,JSON.stringify(raw));
    const loaded=loadWorld(store);
    assert.equal(loaded.id,w.id);
    assert.deepEqual(loaded.progress.aids,['cruise']);
    assert.equal(loaded.ship.loadout[0],null);
    assert.ok(buyAtShop(loaded,'aid:grapple'));
  }
});

test('an island rewind preserves chart knowledge and paid pages, charging only purchases made after the checkpoint',()=>{
  const store=memory(),w=loadWorld(store);
  assert.ok(startGame(w,'normal'));
  w.ship.coins=30;
  assert.ok(buyAtShop(w,'chart-fragment'));
  assert.ok(buyAtShop(w,'page:bracing'));
  landAtQingfan(w);
  collectFragment(w,'oceanSails','冰镜湾');
  assert.equal(w.ship.coins,24);
  assert.ok(saveCheckpoint(store,w));

  w.progress.quests['main-first']='claimed';
  creditQuestRewards(w);
  assert.ok(mail(w,'market'));
  assert.ok(buyAtShop(w,'chart-fragment'));
  assert.ok(buyAtShop(w,'chart-fragment'));
  assert.ok(buyAtShop(w,'page:bracing'));
  assert.ok(useChartFragment(w,()=>0));
  assert.ok(useChartFragment(w,()=>0));
  const revealed=structuredClone(w.progress.charts['潮门湾']);
  assert.equal(revealed.cells['0,0'],1);
  collectFragment(w,'oceanSails','珍珠浅湾');
  returnToLastPort(w);
  assert.ok(saveWorld(store,w));
  let current=loadWorld(store);
  assert.equal(current.ship.coins,13);
  for(let i=0;i<2;i++){
    const restored=loadCheckpoint(store,current);
    assert.ok(restored);
    assert.equal(restored.ship.berth,'青帆集');
    assert.equal(restored.ship.coins,10);
    assert.deepEqual(restored.progress.shop,{chartBought:3,chartSpent:2,pages:[
      {id:'bracing',sea:village},{id:'bracing',sea:'潮门湾'},
    ]});
    assert.deepEqual(restored.progress.charts['潮门湾'],revealed);
    assert.deepEqual(restored.ship.fragments.bracing,[village,'潮门湾']);
    assert.deepEqual(restored.ship.fragments.oceanSails,['冰镜湾']);
    assert.ok(saveWorld(store,restored));
    current=loadWorld(store);
    assert.equal(current.ship.coins,10);
    assert.deepEqual(current.ship.fragments.bracing,[village,'潮门湾']);
  }

  const fresh=resetWorld(store,current,'normal');
  assert.ok(fresh);
  assert.notEqual(fresh.id,w.id);
  assert.deepEqual(fresh.progress.shop,{chartBought:0,chartSpent:0,pages:[]});
  assert.deepEqual(loadWorld(store).ship.fragments,{});
  assert.equal(loadCheckpoint(store,fresh),null);
});

test('when a pre-shop island has fewer coins than later purchases, restoring settles quest payouts before shop costs',()=>{
  const store=memory(),w=newWorld('normal');
  const starterPlates=w.ship.inventory.turtle;
  landAtQingfan(w);
  w.ship.coins=1;
  store.setItem(islandKey,JSON.stringify(w,(key,value)=>key==='shop'?undefined:value));
  returnToLastPort(w);
  w.progress.quests['main-first']='claimed';
  creditQuestRewards(w);
  w.progress.shop={chartBought:1,chartSpent:1,pages:[{id:'frames',sea:'鸣钟群岛'}]};
  w.ship.coins=0;
  store.setItem(autoKey,JSON.stringify(w));
  let current=loadWorld(store);
  for(let i=0;i<2;i++){
    const back=loadCheckpoint(store,current);
    assert.ok(back);
    assert.equal(back.ship.coins,0);
    assert.equal(back.ship.inventory.turtle,starterPlates+1);
    assert.deepEqual(back.ship.fragments.frames,['鸣钟群岛']);
    assert.deepEqual(back.progress.shop,w.progress.shop);
    assert.ok(saveWorld(store,back));
    current=loadWorld(store);
  }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { harborReef, portLocation, regions, startPort, village } from '../src/world/atlas.ts';
import { arrive, board, castOff, depart, goAshore, newWorld, recover } from '../src/world/harbor.ts';
import * as passage from '../src/world/passage-events.ts';
import { creditQuestRewards } from '../src/world/quests.ts';
import { cast, moor, step } from '../src/world/sailing.ts';
import { loadCheckpoint, loadWorld, saveCheckpoint, saveWorld } from '../src/world/storage.ts';
import type { Point, World } from '../src/world/types.ts';

function sailing(region=village,point:Point=[820,500]){
  const w=newWorld('normal');assert.ok(depart(w));
  if(region!==village)w.progress.visited.push(region);
  Object.assign(w.ship,{region,point,latch:null,seed:1});
  w.ship.voyage.passage={random:17,remaining:400,bag:[],recent:[],active:[]};
  return w;
}
function drift(w:World,point:Point=[...w.ship.point]){
  const event:passage.PassageEvent={kind:'mailbag',point,expiresAt:45000};
  w.ship.voyage.passage!.active.push(event);
  return event;
}
function dock(w:World,id:string){
  const {region,place}=portLocation(id);
  Object.assign(w.ship,{region,point:[...place.point],latch:null});
  assert.ok(arrive(w,id));
}
function memory():Storage{
  const entries=new Map<string,string>();
  return {get length(){return entries.size;},key:i=>[...entries.keys()][i]??null,clear:()=>entries.clear(),
    removeItem:k=>{entries.delete(k);},getItem:k=>entries.get(k)??null,setItem:(k,v)=>{entries.set(k,v);}};
}

test('the seal forecasts the closest port to the floating bag without advancing the encounter draw',()=>{
  const w=sailing('潮门湾',[695,740]),s=w.ship,v=s.voyage;
  const bag=drift(w,[695,710]);
  assert.match(passage.passageDetail(w,bag),/风口渡.*1 金币.*120 分/);
  assert.equal(passage.mailbagPort(w,bag),'风口渡');
  assert.equal(v.mailPort,undefined);
  assert.ok(passage.usePassageFind(w));assert.equal(passage.usePassageFind(w),false);
  assert.deepEqual([v.mailPort,s.coins,v.score],['风口渡',0,40]);
  assert.match(s.message,/风口渡/);
  s.point=[440,1040];
  const second=drift(w);
  assert.equal(passage.mailbagPort(w,second),undefined);
  assert.doesNotMatch(passage.passageDetail(w,second),/120 分/);
  assert.ok(passage.usePassageFind(w));
  assert.deepEqual([v.mailPort,s.coins,v.score,v.passage!.random],['风口渡',0,80,17]);
  s.aboard=1;dock(w,'风口渡');
  assert.deepEqual([s.settlement?.score,s.settlement?.delivered,s.coins],[500,1,2]);
});

test('the grapple takes a bag and the addressed port adds the bonus to this voyage once',()=>{
  const w=sailing(),s=w.ship;
  w.progress.aids.push('grapple');s.loadout[0]='grapple';
  drift(w,[950,500]);assert.ok(cast(w,0));
  assert.equal(s.voyage.mailPort,'引航港');
  assert.equal(s.voyage.score,40);assert.equal(arrive(w,'引航港'),false);
  dock(w,'引航港');
  assert.deepEqual([s.coins,s.voyage.score,s.settlement?.score,w.progress.best['引航港']],[1,160,160,160]);
  assert.equal(s.voyage.mailPort,undefined);
  assert.equal(s.settlement?.mailPort,'引航港');
  assert.match(s.message,/邮袋.*1 金币.*120 分/);
  const store=memory();assert.ok(saveWorld(store,w));
  const back=loadWorld(store);
  assert.equal(back.ship.coins,1);assert.equal(back.ship.settlement?.mailPort,'引航港');
  assert.ok(depart(back));dock(back,startPort);
  assert.equal(back.ship.coins,1);assert.equal(back.ship.voyage.score,0);
});

test('crossing straits and saving on a friendly island preserve the address, the first different port forwards it for free',()=>{
  const w=sailing(),s=w.ship;w.progress.quests['main-first']='claimed';creditQuestRewards(w);
  const wallet=s.coins;
  drift(w);assert.ok(passage.usePassageFind(w));
  Object.assign(s,{point:[2999,500],helm:0,heading:0,speed:30,anchorUntil:10000});
  step(w,150);assert.equal(s.region,'潮门湾');assert.equal(s.voyage.mailPort,'引航港');
  s.point=[...regions[s.region].places.find(p=>p.id==='青帆集')!.point];
  assert.ok(moor(w));assert.ok(goAshore(w));
  const store=memory();assert.ok(saveWorld(store,w));assert.ok(saveCheckpoint(store,w));
  const back=loadWorld(store);
  for(const resumed of [back,loadCheckpoint(store,back)!]){
    const ship=resumed.ship;
    assert.equal(ship.voyage.mailPort,'引航港');assert.equal(ship.coins,wallet);
    assert.ok(board(resumed));assert.ok(castOff(resumed));dock(resumed,'潮门港');
    assert.deepEqual([ship.coins,ship.settlement?.score,ship.voyage.mailPort],[wallet,40,undefined]);
    assert.match(ship.message,/转送.*引航港/);
    assert.ok(depart(resumed));dock(resumed,'引航港');assert.equal(ship.coins,wallet);
  }
});

test('bags without an open recipient still score, and a ship lost at the correct harbor gets no bonus',()=>{
  for(const region of ['雪松海湾',harborReef.region]){
    const w=sailing(region),s=w.ship;
    if(region==='雪松海湾')s.lastPort='雪松埠';
    const bag=drift(w);
    assert.doesNotMatch(passage.passageDetail(w,bag),/120 分/);
    assert.ok(passage.usePassageFind(w));
    assert.deepEqual([s.voyage.score,s.voyage.mailPort],[40,undefined]);
    if(region===harborReef.region){
      w.progress.harborReefCleared=true;drift(w);assert.ok(passage.usePassageFind(w));
      assert.equal(s.voyage.mailPort,harborReef.port);
    }
  }
  const w=sailing(),s=w.ship;
  drift(w);assert.ok(passage.usePassageFind(w));
  s.supplies=0;s.point=[...portLocation('引航港').place.point];
  assert.equal(arrive(w,'引航港'),false);assert.equal(s.phase,'lost');
  assert.equal(s.voyage.mailPort,undefined);
  assert.ok(recover(w));assert.equal(s.coins,0);
  assert.ok(depart(w));dock(w,'引航港');assert.equal(s.coins,0);
});

test('unknown, unavailable or stale addresses are dropped without invalidating the save',()=>{
  const store=memory(),w=sailing('潮门湾',[440,2600]);
  assert.ok(moor(w));assert.ok(goAshore(w));
  w.progress.visited.push(harborReef.region);
  const key='fog-harbor-world-v1';
  for(const mailPort of [undefined,null,1,{},'青帆集','失落港','长帆渡',startPort,harborReef.port]){
    const data=structuredClone(w);Object.assign(data.ship.voyage,{mailPort,score:40});
    store.setItem(key,JSON.stringify(data));
    const back=loadWorld(store);
    assert.equal(back.id,w.id);assert.equal(back.ship.voyage.mailPort,undefined);
    assert.equal(back.ship.voyage.score,40);
  }
  const inPort=newWorld('normal');inPort.ship.voyage.mailPort='引航港';
  store.setItem(key,JSON.stringify(inPort));assert.equal(loadWorld(store).ship.voyage.mailPort,undefined);
});

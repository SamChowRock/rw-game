import assert from 'node:assert/strict';
import test from 'node:test';
import { portLocation, regions, village } from '../src/world/atlas.ts';
import { arrive, board, buySupplies, castOff, depart, discardItem, fit, goAshore, handoverAtIsland, lose, mail, newWorld, recover, repair, upgrade } from '../src/world/harbor.ts';
import { advancePassage, usePassageFind } from '../src/world/passage-events.ts';
import { acceptQuest, claimQuest, questJournal } from '../src/world/quests.ts';
import { cast, moor, rescue, supplyRate } from '../src/world/sailing.ts';
import { shipLimit, type Blueprint } from '../src/world/ship-upgrades.ts';
import type { Point, World } from '../src/world/types.ts';

function position(w:World,region:string,point:Point) {
  Object.assign(w.ship,{region,point:[...point],latch:null});
  if(!w.progress.visited.includes(region))w.progress.visited.push(region);
}

function findFragment(w:World,sea:string,fragment:Blueprint,kind:'cargo'|'fisher'='cargo') {
  const s=w.ship;
  position(w,sea,[820,500]);
  advancePassage(w,regions[sea],s.point);
  s.voyage.passage!.active=[{kind,fragment,point:[...s.point],expiresAt:s.voyage.ms+45000,
    ...(kind==='cargo'?{cargoItem:'sailfish' as const}:{})}];
  assert.ok(usePassageFind(w));
  assert.equal(usePassageFind(w),false);
}

function dock(w:World,id='引航港') {
  if(w.ship.phase==='port')assert.ok(depart(w));
  const {region,place}=portLocation(id);
  position(w,region,place.point);
  assert.ok(arrive(w,id),id);
}

function land(w:World,sea:string,id:string) {
  const island=regions[sea].places.find(p=>p.kind==='island'&&p.id===id)!;
  position(w,sea,island.point);
  assert.ok(moor(w));assert.ok(goAshore(w));
}

function leaveIsland(w:World) {
  assert.ok(board(w));assert.ok(castOff(w));
}

test('speed rigging installs only once per complete regional design, up to level four',()=>{
  const w=newWorld('normal');
  assert.equal(shipLimit(w,'speed'),30);
  assert.ok(depart(w));
  for(const sea of ['冰镜湾','鲸脊海沟','珍珠浅湾','冰镜湾'])findFragment(w,sea,'oceanSails');
  assert.equal(shipLimit(w,'speed'),30);
  assert.deepEqual(w.ship.fragments.oceanSails,['冰镜湾','鲸脊海沟','珍珠浅湾']);
  findFragment(w,'远星洋','oceanSails');
  assert.equal(shipLimit(w,'speed'),36);
  for(const sea of ['潮门湾','浮标群岛','暮色浅滩'])findFragment(w,sea,'lightRigging','fisher');
  findFragment(w,'远星洋','oceanSails');
  assert.equal(shipLimit(w,'speed'),42);
  assert.deepEqual(w.ship.fragments,{});
  for(const sea of ['白夜海','断桅群礁','风剪海峡','风剪海峡'])findFragment(w,sea,'stormRig');
  assert.deepEqual(w.ship.fragments.stormRig,['白夜海','断桅群礁','风剪海峡']);
  assert.equal(shipLimit(w,'speed'),42);
  findFragment(w,'远星洋','stormRig');
  findFragment(w,'远星洋','stormRig');
  assert.equal(shipLimit(w,'speed'),45);
  assert.deepEqual(w.ship.fragments,{});
  assert.deepEqual(w.progress.blueprints,['oceanSails','lightRigging','stormRig']);
});

test('fast sails must be fitted, come from fishing boats and refill to two in port',()=>{
  const w=newWorld('normal'),s=w.ship;
  assert.equal(s.inventory.sailfish,2);assert.deepEqual(s.loadout,[null,null]);
  assert.ok(fit(w,1,'sailfish'));assert.ok(depart(w));
  assert.equal(cast(w,0),false);assert.equal(s.inventory.sailfish,2);
  assert.ok(cast(w,1));assert.equal(s.inventory.sailfish,1);assert.equal(s.loadout[1],null);
  findFragment(w,village,'bracing','fisher');assert.equal(s.inventory.sailfish,2);
  assert.equal(s.loadout[1],'sailfish');
  findFragment(w,village,'bracing');assert.equal(s.inventory.sailfish,3);
  assert.equal(s.coins,1);
  dock(w);assert.equal(s.inventory.sailfish,3);
  assert.ok(fit(w,0,'sailfish'));assert.equal(discardItem(w,'sailfish',2),false);
  assert.ok(fit(w,1,null));assert.ok(discardItem(w,'sailfish',2));
  assert.equal(s.inventory.sailfish,1);assert.equal(discardItem(w,'sailfish',1),false);
  dock(w,'西湾邮埠');assert.equal(s.inventory.sailfish,2);assert.equal(s.loadout[0],'sailfish');
});

test('farming the starter sea and claiming the tutorial yields just one hull page',()=>{
  const w=newWorld('normal'),s=w.ship;
  const initialStock=Object.values(s.inventory).reduce((sum,count)=>sum+count,0);
  assert.match(questJournal(w)[0].reward,/船腹斜撑.*西湾新手村/);
  assert.ok(acceptQuest(w,'main-first'));assert.ok(depart(w));
  s.seed=181;s.point=[820,500];
  advancePassage(w,regions[village],s.point);
  const state=s.voyage.passage!,offers:Blueprint[]=[];
  let crates=0,boats=0;
  for(let i=0;i<600;i++){
    s.point=[820,500];state.active=[];state.remaining=0;
    advancePassage(w,regions[village],[819,500]);
    const event=state.active[0];
    if(event?.kind!=='cargo'&&event?.kind!=='fisher')continue;
    if(event.kind==='cargo')crates++;else boats++;
    if(event.fragment)offers.push(event.fragment);
    s.point=[...event.point];
    assert.ok(usePassageFind(w));
  }
  assert.ok(crates>40&&boats>40);
  assert.deepEqual(offers,['bracing']);
  assert.equal(s.coins,crates);
  assert.equal(Object.values(s.inventory).reduce((sum,count)=>sum+count,0),initialStock+crates+boats);
  assert.deepEqual(s.fragments,{bracing:[village]});
  const turtles=s.inventory.turtle;
  dock(w);assert.ok(claimQuest(w,'main-first'));
  assert.deepEqual(s.fragments,{bracing:[village]});assert.deepEqual(w.progress.blueprints,[]);
  assert.equal(s.hp,12);assert.equal(s.coins,crates+2);assert.equal(s.inventory.turtle,turtles+1);
});

test('each quest page needs a local port call in either order, and a different reward source cannot duplicate it',()=>{
  const w=newWorld('normal'),s=w.ship;
  dock(w);assert.ok(acceptQuest(w,'main-first'));assert.ok(claimQuest(w,'main-first'));
  assert.ok(depart(w));land(w,'潮门湾','青帆集');
  assert.ok(acceptQuest(w,'side-qingfan'));assert.ok(mail(w,'market'));
  assert.ok(claimQuest(w,'side-qingfan'));
  assert.deepEqual(s.fragments,{bracing:[village]});
  leaveIsland(w);dock(w,'南帆港');
  assert.deepEqual(s.fragments,{bracing:[village,'潮门湾'],dryLocker:['潮门湾'],lightRigging:['潮门湾']});
  assert.ok(depart(w));findFragment(w,'潮门湾','bracing','fisher');
  assert.deepEqual(s.fragments.bracing,[village,'潮门湾']);

  dock(w,'回湾渡');
  assert.deepEqual(s.fragments.bracing,[village,'潮门湾']);
  assert.ok(depart(w));s.hp=7;s.aboard=1;land(w,'北汊水道','杉木坞');
  assert.ok(acceptQuest(w,'side-shanmu'));assert.ok(handoverAtIsland(w));
  assert.deepEqual(s.fragments.bracing,[village,'潮门湾']);
  assert.ok(claimQuest(w,'side-shanmu'));
  assert.deepEqual(w.progress.blueprints,['bracing']);
  assert.deepEqual(s.fragments,{dryLocker:['潮门湾'],foldingBunk:['北汊水道'],lightRigging:['潮门湾']});
  assert.match(s.message,/12\s*→\s*16/);assert.equal(s.hp,7);

  leaveIsland(w);
  for(const sea of ['松门峡','鸣钟群岛','断桅群礁'])findFragment(w,sea,'frames');
  assert.equal(s.hp,7);assert.equal(shipLimit(w,'hull'),20);
  dock(w);assert.equal(s.hp,20);
  assert.ok(depart(w));land(w,'北汊水道','杉木坞');
  s.hp=19;s.coins=2;assert.ok(repair(w));assert.equal(s.hp,20);
  assert.equal(repair(w),false);assert.equal(s.coins,1);
  lose(w,'迷航');assert.ok(recover(w));assert.equal(s.hp,20);
});

test('every quest awards exactly its listed regional pages after calling at the formal ports',()=>{
  const rewards:Record<string,World['ship']['fragments']>={
    'main-first':{bracing:[village],lightRigging:['潮门湾']},
    'side-qingfan':{bracing:['潮门湾'],dryLocker:['潮门湾']},
    'side-shanmu':{bracing:['北汊水道'],foldingBunk:['北汊水道']},
    'route-north':{frames:['松门峡'],waterRack:['冰镜湾'],instrumentRack:['冰镜湾'],oceanSails:['冰镜湾'],stormRig:['白夜海']},
    'side-tongding':{frames:['鸣钟群岛'],deckSeat:['鸣钟群岛']},
    'side-lansheng':{frames:['断桅群礁'],instrumentRack:['断桅群礁'],stormRig:['断桅群礁']},
    'main-inner':{dryLocker:['北汊水道'],lightRigging:['浮标群岛']},
    'side-bailu':{dryLocker:['浮标群岛'],instrumentRack:['浮标群岛']},
    'route-east':{waterRack:['长礁海'],deepHold:['鲸脊海沟'],oceanSails:['鲸脊海沟']},
    'route-south':{waterRack:['红树水巷'],foldingBunk:['珍珠浅湾'],oceanSails:['珍珠浅湾']},
    'main-four':{deepHold:['白夜海'],instrumentRack:['风剪海峡'],stormRig:['风剪海峡']},
    'side-xiansha':{deepHold:['月牙环礁'],deckSeat:['风剪海峡']},
    'main-far':{deepHold:['远星洋'],oceanSails:['远星洋']},
    'side-shuangwei':{foldingBunk:['暮色浅滩'],lightRigging:['暮色浅滩']},
    'main-world':{deckSeat:['远星洋'],stormRig:['远星洋']},
  };
  for(const [quest,pages] of Object.entries(rewards)){
    const w=newWorld('normal');
    w.progress.quests[quest]='claimed';
    w.progress.harborReefCleared=true;
    for(const sea of Object.values(regions))dock(w,sea.places.find(p=>p.kind==='port')!.id);
    assert.deepEqual(w.ship.fragments,pages,quest);assert.deepEqual(w.progress.blueprints,[],quest);
  }
});

test('paid and free supply fittings share three increases and preserve rations when completed at sea',()=>{
  const w=newWorld('normal'),s=w.ship;
  assert.ok(depart(w));s.supplies=21;s.used=.75;
  for(const sea of ['潮门湾','北汊水道','浮标群岛'])findFragment(w,sea,'dryLocker');
  assert.deepEqual([s.supplies,s.used,shipLimit(w,'supplies')],[21,.75,60]);
  dock(w);assert.equal(s.supplies,60);s.coins=15;
  assert.equal(upgrade(w),false);
  assert.ok(depart(w));findFragment(w,'长礁海','waterRack','fisher');
  for(const id of ['白石埠','北灯埠','鹭汀港'])dock(w,id);
  assert.deepEqual(s.fragments,{waterRack:['长礁海']});
  assert.ok(upgrade(w));assert.deepEqual([s.coins,s.supplies],[6,90]);assert.deepEqual(s.fragments,{});
  assert.equal(upgrade(w),false);

  assert.ok(depart(w));s.used=.75;
  for(const sea of ['冰镜湾','长礁海','红树水巷'])findFragment(w,sea,'waterRack');
  for(const sea of ['白夜海','鲸脊海沟','月牙环礁','远星洋'])findFragment(w,sea,'deepHold','fisher');
  assert.deepEqual([s.supplies,s.used,shipLimit(w,'supplies')],[90,.75,120]);
  assert.deepEqual(w.progress.blueprints,['dryLocker','deepHold']);assert.deepEqual(s.fragments,{});
  land(w,'北汊水道','杉木坞');s.supplies=119;
  assert.ok(buySupplies(w));assert.equal(s.supplies,120);assert.equal(s.used,.75);
  assert.equal(buySupplies(w),false);
  leaveIsland(w);dock(w);assert.equal(s.supplies,120);assert.equal(upgrade(w),false);
});

test('four rescue berths admit four people, charge their rations, and award a group handover',()=>{
  const w=newWorld('normal'),s=w.ship;
  assert.ok(depart(w));
  for(const sea of ['北汊水道','暮色浅滩','珍珠浅湾'])findFragment(w,sea,'foldingBunk');
  assert.equal(shipLimit(w,'berths'),3);
  for(const sea of ['鸣钟群岛','风剪海峡','远星洋'])findFragment(w,sea,'deckSeat');
  s.aboard=2;
  const rafts=Object.values(regions).flatMap(r=>r.places.filter(p=>p.kind==='raft').map(p=>({r,p}))).slice(0,3);
  for(const [index,{r,p}] of rafts.entries()){
    position(w,r.id,p.point);assert.equal(rescue(w),index<2);
  }
  assert.equal(s.aboard,4);assert.equal(supplyRate(s.aboard,false),3);
  const coins=s.coins;
  land(w,'暮色浅滩','双桅埠');
  assert.ok(handoverAtIsland(w));assert.equal(s.aboard,0);
  assert.equal(s.coins,coins+4);assert.equal(s.voyage.score,1200);assert.equal(s.voyage.doubleDelivery,true);
});

test('the fourth regional instrument page opens a working third slot with the same stock and ammunition rules',()=>{
  const w=newWorld('normal'),s=w.ship;
  s.inventory.turtle=2;s.inventory.flyingfish=1;
  assert.equal(fit(w,2,'cruise'),false);assert.ok(depart(w));
  for(const sea of ['断桅群礁','浮标群岛','冰镜湾'])findFragment(w,sea,'instrumentRack');
  assert.equal(s.loadout.length,2);assert.deepEqual(s.fragments,{instrumentRack:['断桅群礁','浮标群岛','冰镜湾']});
  findFragment(w,'冰镜湾','instrumentRack','fisher');assert.equal(s.loadout.length,2);
  findFragment(w,'风剪海峡','instrumentRack');
  assert.equal(s.loadout.length,3);assert.deepEqual(s.fragments,{});
  dock(w);assert.ok(fit(w,0,'turtle'));assert.ok(fit(w,1,'turtle'));
  assert.equal(fit(w,2,'turtle'),false);
  assert.ok(fit(w,2,'cruise'));assert.equal(fit(w,0,'cruise'),false);
  assert.ok(fit(w,2,'flyingfish'));assert.ok(depart(w));assert.ok(cast(w,2));assert.equal(s.rounds[2],2);
  dock(w);assert.deepEqual(s.loadout,['turtle','turtle',null]);assert.deepEqual(s.rounds,[0,0,0]);
});

test('real cargo and fishing boats offer only local pages at their separate odds before interaction',()=>{
  const w=newWorld('normal'),s=w.ship,sea=regions['远星洋'];
  assert.ok(depart(w));s.seed=181;position(w,sea.id,[1500,1400]);
  advancePassage(w,sea,s.point);
  const state=s.voyage.passage!;
  const samples={cargo:{total:0,withPart:0,parts:new Set<Blueprint>()},fisher:{total:0,withPart:0,parts:new Set<Blueprint>()}};
  for(let i=0;i<12000;i++){
    state.active=[];state.remaining=0;advancePassage(w,sea,[1499,1400]);
    const event=state.active[0];
    if(event?.kind!=='cargo'&&event?.kind!=='fisher')continue;
    const sample=samples[event.kind];sample.total++;
    if(event.fragment){sample.withPart++;sample.parts.add(event.fragment);}
  }
  for(const kind of ['cargo','fisher'] as const){
    const sample=samples[kind];assert.ok(sample.total>1000);
    assert.deepEqual(sample.parts,new Set(['deepHold','deckSeat','oceanSails','stormRig']));
    const observed=sample.withPart/sample.total,expected=kind==='cargo'?.15:.25;
    assert.ok(Math.abs(observed-expected)<.035,kind+' dropped a page '+observed+' of the time');
  }
  assert.deepEqual(s.fragments,{});assert.deepEqual(w.progress.blueprints,[]);
});

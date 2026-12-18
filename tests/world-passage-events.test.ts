import test from 'node:test';
import assert from 'node:assert/strict';
import { baseSpeed, distance, landAt, portLocation, regions, startPort, village } from '../src/world/atlas.ts';
import { arrive, depart, fit, newWorld } from '../src/world/harbor.ts';
import { basicItems, worldItemIds } from '../src/game/campaign.ts';
import { lookoutShot } from '../src/world/encounters.ts';
import { acceptQuest, claimQuest, questJournal } from '../src/world/quests.ts';
import { cast, step } from '../src/world/sailing.ts';
import { advancePassage, passageCatalog, passageCue, usePassageFind, wildlifeBySea, type PassageEvent, type PassageKind } from '../src/world/passage-events.ts';
import { steerAlong } from './world-pilot.ts';
import { pilotAnswer } from '../src/world/pilot-advice.ts';
import { blueprints } from '../src/world/ship-upgrades.ts';
import type { Point } from '../src/world/types.ts';

function sailVillage(seed:number) {
  const w=newWorld('normal'), s=w.ship;
  assert.ok(fit(w,0,'turtle'));assert.ok(fit(w,1,'sailfish'));
  depart(w);
  s.seed=seed;
  const origin:Point=[...s.point], destination:Point=[2850,500];
  const seen=new Map<PassageEvent,{kind:PassageKind;point:Point;seconds:number}>();
  let throughLookout=false;
  while(s.phase==='sailing' && s.voyage.ms<230000) {
    if(!throughLookout&&lookoutShot(w)?.phase==='covering'){
      assert.ok(cast(w,0));assert.ok(cast(w,1));throughLookout=true;
    }
    steerAlong(w,origin,destination);
    step(w,250);
    for(const event of s.voyage.passage?.active??[]) {
      if(seen.has(event))continue;
      assert.equal(landAt(regions[village],event.point),null);
      assert.ok(distance(event.point,s.point)>75,'leave time to see and steer');
      assert.ok(distance(event.point,s.point)<=155,'the new encounter is in sight');
      seen.set(event,{kind:event.kind,point:event.point,seconds:s.voyage.ms/1000});
    }
  }
  assert.notEqual(s.lastPort,startPort);
  return [...seen.values()];
}

test('the real first voyage regularly encounters all three families, with fresh positions on another departure',()=>{
  const first=sailVillage(1),second=sailVillage(2);
  for(const trip of [first,second]) {
    assert.ok(trip.length>=6,'at least six optional encounters or sightings on the first crossing');
    assert.ok(trip.some(e=>passageCatalog[e.kind].family==='find'));
    const animals=trip.filter(e=>passageCatalog[e.kind].family==='wildlife');
    assert.ok(animals.length>0);
    assert.ok(animals.every(e=>wildlifeBySea.西湾.some(kind=>kind===e.kind)));
    assert.ok(trip.some(e=>e.kind==='net'));
    assert.ok(trip[0].seconds<=30);
  }
  assert.notDeepEqual(first.map(e=>e.point),second.map(e=>e.point));
  assert.deepEqual(first,sailVillage(1));
});

test('a first crossing offers different finds and wildlife between hazards',()=>{
  const trip=sailVillage(1);
  for(const family of ['find','wildlife']){
    const encounters=trip.filter(event=>passageCatalog[event.kind].family===family);
    assert.ok(encounters.length>=2);
    for(let i=1;i<encounters.length;i++)assert.notEqual(encounters[i].kind,encounters[i-1].kind);
  }
  for(let i=1;i<trip.length;i++)assert.notEqual(passageCatalog[trip[i].kind].family,passageCatalog[trip[i-1].kind].family);
});

test('a captain in uncharted open water encounters things ahead of their actual course',()=>{
  function firstOnCourse(origin:Point,angle:number) {
    const w=newWorld('normal'),s=w.ship;
    depart(w);
    Object.assign(s,{region:'远星洋',point:[...origin],seed:18,heading:angle,helm:angle,
      latch:null,anchorUntil:60000});
    w.progress.visited.push(s.region);
    while(s.phase==='sailing' && !s.voyage.passage?.active.length && s.voyage.ms<30000)step(w,250);
    const event=s.voyage.passage?.active[0];assert.ok(event);
    return event.point;
  }
  const east=firstOnCourse([1300,1400],0),parallel=firstOnCourse([1300,1850],0);
  const west=firstOnCourse([1800,1400],Math.PI);
  assert.ok(east[0]>1480 && west[0]<1620);
  assert.ok(Math.abs(parallel[0]-east[0])<.01);
  assert.ok(Math.abs(parallel[1]-east[1]-450)<.01);
});

test('a six-minute offshore leg keeps producing encounters in its last minute and uses local wildlife',()=>{
  const w=newWorld('normal'),s=w.ship,port=portLocation('深水渡');
  Object.assign(s,{region:port.region,point:[...port.place.point],lastPort:port.place.id,berth:port.place.id,tier:2,supplies:90});
  w.progress.lights['望星灯']='lit';
  w.progress.visited.push(s.region);depart(w);s.seed=58; // A sustained headwind keeps this leg offshore for six minutes.
  const seen=new Set<PassageEvent>(),sightings=new Set<PassageKind>();let last=0;
  while(s.phase==='sailing' && s.voyage.ms<360000){
    steerAlong(w,port.place.point,[9240,1100]);step(w,250);
    for(const event of s.voyage.passage?.active??[]){
      if(seen.has(event))continue;
      seen.add(event);last=s.voyage.ms;
      if(passageCatalog[event.kind].family==='wildlife')sightings.add(event.kind);
    }
  }
  assert.ok(seen.size>=15);
  assert.ok(last>300000);
  assert.ok(sightings.size>2);
  for(const id of sightings){
    assert.ok(wildlifeBySea.东部外海.some(kind=>kind===id),id);
    const animal=passageCatalog[id];
    assert.ok(animal.family==='wildlife'&&!animal.offRouteOnly,id);
  }
});

function openWater(kind:PassageKind) {
  const w=newWorld('normal'),s=w.ship;
  depart(w);
  s.point=[820,500];s.anchorUntil=100000;
  step(w,50);
  const state=s.voyage.passage!;
  state.active=[{kind,point:[865,500],expiresAt:20000}];
  return w;
}

test('finds can be passed, claimed in reach by an explicit action, and collected only once',()=>{
  for(const kind of ['cargo','mailbag','fisher','supplyBarrel'] as const){
    const w=openWater(kind),s=w.ship;
    s.supplies=12;
    s.point=[819,500];
    assert.equal(passageCue(w)?.ready,false);assert.equal(usePassageFind(w),false);
    s.point=[820,500];step(w,1000);
    assert.equal(passageCue(w)?.ready,true);
    assert.deepEqual([s.coins,s.voyage.score,s.aboard,s.supplies],[0,0,0,12]);
    s.phase='paused';assert.equal(usePassageFind(w),false);
    s.phase='sailing';
    const mapped=Object.keys(w.progress.charts[village].cells).length;
    assert.ok(usePassageFind(w));assert.equal(usePassageFind(w),false);
    assert.equal(s.coins,kind==='cargo'?1:0);
    assert.equal(s.voyage.score,kind==='mailbag'?40:0);
    assert.equal(s.supplies,kind==='supplyBarrel'?16:12);
    if(kind==='fisher')assert.ok(Object.keys(w.progress.charts[village].cells).length>mapped);
    assert.equal(s.aboard,0);
  }
});

test('replying at the end of an offer leaves the fisher rowing away, with the reward already settled',()=>{
  const w=openWater('fisher'),s=w.ship,state=s.voyage.passage!;
  const offer=state.active[0],start:Point=[...offer.point],sails=s.inventory.sailfish;
  offer.expiresAt=s.voyage.ms+1;
  offer.fragment='bracing';
  assert.ok(usePassageFind(w));
  assert.deepEqual(state.departingFishers?.map(boat=>boat.point),[start]);
  assert.equal(passageCue(w),undefined);
  assert.equal(usePassageFind(w),false);
  assert.equal(s.inventory.sailfish,sails+1);
  assert.deepEqual(s.fragments.bracing,[village]);

  step(w,1000);
  const boat=state.departingFishers![0];
  assert.ok(distance(s.point,boat.point)>distance(s.point,start));
  assert.ok(distance(start,boat.point)<baseSpeed,'a rowing boat leaves slowly enough to watch');
  const beforePause=[...boat.point];
  s.phase='paused';step(w,60000);
  assert.deepEqual(boat.point,beforePause);
  s.phase='sailing';

  state.active.push({kind:'mailbag',point:[...s.point],expiresAt:30000});
  assert.equal(passageCue(w)?.event.kind,'mailbag');
  assert.ok(usePassageFind(w));
  assert.equal(usePassageFind(w),false);
  step(w,20000);
  assert.equal(state.departingFishers?.length??0,0,'the fisher has rowed beyond sight');
  assert.equal(s.inventory.sailfish,sails+1);
});

test('a fisher reaching the coast stays on the water while the captain watches',()=>{
  const w=openWater('fisher'),s=w.ship,state=s.voyage.passage!;
  s.point=[75,700];
  state.active[0].point=[55,700];
  assert.ok(usePassageFind(w));
  step(w,50000);
  const boat=state.departingFishers?.[0];
  assert.ok(boat,'passing the old offer timeout cannot remove a boat still in sight');
  assert.ok(boat.point[0]>0&&boat.point[0]<55);
  const resting=[...boat.point];
  step(w,2000);
  assert.deepEqual(boat.point,resting);
  assert.equal(usePassageFind(w),false);
});

test('supply barrels appear in both the starter and offshore encounter pools',()=>{
  for(const [sea,point] of [[village,[820,500]],['远星洋',[1500,1400]]] as const){
    const w=openWater('mailbag'),s=w.ship,state=s.voyage.passage!;
    s.region=sea;s.point=[...point];state.random=181;
    let found=false;
    for(let i=0;i<80&&!found;i++){
      state.remaining=0;state.active=[];
      advancePassage(w,regions[sea],[point[0]-1,point[1]]);
      found=state.active.some(event=>event.kind==='supplyBarrel');
    }
    assert.ok(found,sea);
  }
});

test('low rations turn the mailbag or barrel draw into supplies without moving other encounters',()=>{
  function drawWith(stock:number){
    const w=openWater('mailbag'),s=w.ship,state=s.voyage.passage!;
    s.supplies=stock;state.random=181;
    const sightings:PassageKind[]=[];
    for(let i=0;i<120;i++){
      state.active=[];state.remaining=0;
      advancePassage(w,regions[village],[819,500]);
      if(state.active[0])sightings.push(state.active[0].kind);
    }
    return sightings;
  }
  const normal=drawWith(7);
  assert.ok(normal.includes('mailbag')&&normal.includes('supplyBarrel'));
  assert.ok(normal.includes('cargo')&&normal.includes('fisher'));
  assert.deepEqual(drawWith(6),normal.map(kind=>kind==='mailbag'?'supplyBarrel':kind));
});

test('a barrel tops up current supplies to the fitted hold limit and preserves ration use',()=>{
  for(const [tier,fullUpgrade,start,after] of [[0,false,2,6],[0,false,34,36],[1,false,56,60],[2,false,89,90],[2,true,118,120]] as const){
    const w=openWater('supplyBarrel'),s=w.ship;
    s.tier=tier;if(fullUpgrade)w.progress.blueprints.push('deepHold');
    s.supplies=start;s.used=.75;
    const inventory={...s.inventory};
    assert.equal(passageCue(w)?.refill,after-start);
    assert.ok(usePassageFind(w));assert.equal(usePassageFind(w),false);
    assert.equal(s.supplies,after);assert.equal(s.used,.75);
    assert.match(s.message,new RegExp('补给 \\+'+(after-start)));
    assert.equal(s.coins,0);assert.deepEqual(s.inventory,inventory);
  }
});

test('a full hold can leave a barrel afloat and collect it after spending rations',()=>{
  const w=openWater('supplyBarrel'),s=w.ship;
  assert.equal(passageCue(w)?.ready,false);assert.equal(usePassageFind(w),false);
  assert.equal(s.voyage.passage!.active.length,1);
  s.used=.99;step(w,200);
  assert.equal(s.supplies,35);assert.equal(passageCue(w)?.ready,true);
  assert.equal(passageCue(w)?.refill,1);assert.ok(usePassageFind(w));assert.equal(s.supplies,36);
  assert.deepEqual(s.voyage.passage!.active,[]);
});

test('salvaged cargo immediately stacks one item in the bag and can only be fitted after docking',()=>{
  const w=openWater('cargo'),s=w.ship;
  s.loadout=['cruise',null];
  for(const id of worldItemIds)s.inventory[id]=2;
  assert.ok(usePassageFind(w));assert.equal(usePassageFind(w),false);
  const awards=worldItemIds.filter(id=>s.inventory[id]===3);
  assert.equal(awards.length,1);
  assert.equal(s.coins,1);
  assert.deepEqual(s.loadout,['cruise',null]);
  assert.equal(fit(w,1,awards[0]),false);
  s.point=[...portLocation('引航港').place.point];
  assert.ok(arrive(w,'引航港'));assert.ok(fit(w,1,awards[0]));
});

test('cargo overwhelmingly drops basic market items, with occasional specialist consumables',()=>{
  const w=openWater('cargo'),s=w.ship,state=s.voyage.passage!;
  state.random=68214;const initial={...s.inventory};
  for(let i=0;i<10000;i++){
    state.active=[{kind:'cargo',point:[...s.point],expiresAt:45000+i}];
    assert.ok(usePassageFind(w));
  }
  assert.equal(worldItemIds.reduce((sum,id)=>sum+s.inventory[id]-initial[id],0),10000);
  const basic=basicItems.reduce((sum,id)=>sum+s.inventory[id]-initial[id],0);
  assert.ok(basic>9400&&basic<9600);
  assert.ok(worldItemIds.every(id=>s.inventory[id]>initial[id]));
});

test('offshore finds include reachable detours and a real preview of missing plan pages',()=>{
  const w=openWater('cargo'),s=w.ship,state=s.voyage.passage!;
  s.region='远星洋';s.point=[1500,1400];state.random=181;
  const wide=new Set<string>(),near=new Set<string>(),pages=new Set<string>();
  let box:PassageEvent|undefined;
  for(let i=0;i<160;i++){
    state.active=[];state.remaining=0;state.bag=['find'];
    advancePassage(w,regions[s.region],[1499,1400]);
    const event=state.active[0];
    assert.ok(event&&distance(event.point,s.point)<=155);
    const lateral=Math.abs(event.point[1]-1400);
    if(lateral<=45)near.add(event.kind);
    else{
      assert.ok(lateral>=65&&lateral<=85);
      wide.add(event.kind);
      if(event.kind==='cargo')box=event;
    }
    if(event.fragment){
      pages.add(event.kind);
      assert.match(pilotAnswer(w,3),new RegExp(blueprints[event.fragment].name));
    }
  }
  assert.deepEqual(wide,new Set(['cargo','fisher']));
  assert.deepEqual(pages,wide);
  assert.deepEqual(near,new Set(['supplyBarrel','mailbag','cargo','fisher']));
  assert.ok(box);
  state.active=[box];s.point=[box.point[0],1400];
  assert.equal(usePassageFind(w),false);
  w.progress.aids.push('grapple');s.loadout[0]='grapple';
  assert.ok(cast(w,0));assert.equal(s.coins,1);
});

test('sightings fill a persistent field guide and count toward an optional port commission even before acceptance',()=>{
  const w=openWater('terns'),s=w.ship,id='side-wildlife';
  const sight=(kind:PassageKind,region:string)=>{
    s.region=region;s.point=[820,500];
    step(w,1);
    s.voyage.passage!.active=[{kind,point:[900,500],expiresAt:s.voyage.ms+45000}];
    step(w,50);
  };
  sight('terns',village);sight('terns',village);sight('shoal',village);
  assert.deepEqual(w.progress.sightings,[{kind:'terns',region:village},{kind:'shoal',region:village}]);
  assert.equal(acceptQuest(w,id),false);
  s.point=[...portLocation('引航港').place.point];assert.ok(arrive(w,'引航港'));
  assert.ok(acceptQuest(w,id));assert.match(questJournal(w).find(q=>q.id===id)!.progress,/2\/8/);
  assert.equal(claimQuest(w,id),false);
  assert.ok(depart(w));
  for(const [kind,region] of [['seals','冰镜湾'],['puffins','松门峡'],['whale','鲸脊海沟'],['flyingFish','远星洋'],['turtles','珍珠浅湾'],['egrets','红树水巷']] as const)sight(kind,region);
  assert.equal(questJournal(w).find(q=>q.id===id)?.state,'ready');
  assert.equal(claimQuest(w,id),false);
  s.point=[...portLocation('红树渡').place.point];assert.ok(arrive(w,'红树渡'));
  assert.ok(claimQuest(w,id));assert.equal(claimQuest(w,id),false);
  assert.equal(s.coins,5);assert.equal(s.inventory.dolphin,1);
});

test('first sightings of passing boats, flotsam and hazards make notes without unlocking or inflating the wildlife commission',()=>{
  const w=openWater('fisher'),s=w.ship,state=s.voyage.passage!,id='side-wildlife';
  const show=(kind:PassageKind,range:number)=>{
    state.active=[{kind,point:[s.point[0]+range,s.point[1]],expiresAt:s.voyage.ms+45000}];
    step(w,5);
  };
  show('fisher',170);assert.equal(w.progress.sightings.length,0);
  for(const kind of ['fisher','mailbag','cargo','supplyBarrel','net','logs'] as const)show(kind,100);
  assert.deepEqual(w.progress.sightings.map(n=>n.kind),['fisher','mailbag','cargo','supplyBarrel','net','logs']);
  assert.equal(questJournal(w).some(q=>q.id===id),false);
  show('terns',90);
  s.region='潮门湾';show('fisher',110);show('terns',90);
  assert.equal(w.progress.sightings.length,7);
  assert.ok(w.progress.sightings.every(n=>n.region===village));
  assert.match(questJournal(w).find(q=>q.id===id)!.progress,/1\/8/);
  assert.equal(s.coins,0);assert.equal(s.hp,12);
});

test('watching wildlife is passive, and a marked hazard only takes effect on contact',()=>{
  const w=openWater('whale'),s=w.ship;
  assert.equal(usePassageFind(w),false);
  s.point=[865,500];step(w,100);
  assert.equal(passageCue(w)?.ready,false);
  assert.deepEqual(w.progress.sightings,[{kind:'whale',region:village}]);
  s.point=[960,500];step(w,100);
  assert.deepEqual(w.progress.sightings,[{kind:'whale',region:village}]);
  assert.deepEqual([s.hp,s.coins,s.voyage.score],[12,0,0]);
  for(const kind of ['net','logs'] as const){
    const w=openWater(kind),s=w.ship;
    s.point=[845,500];s.speed=baseSpeed;s.helm=0;
    step(w,1);assert.equal(s.hp,12);assert.equal(s.speed,baseSpeed);
    assert.equal(s.voyage.passage!.active.length,1);
    s.point=[847,500];step(w,1);
    assert.equal(s.voyage.passage!.active.length,0);
    assert.equal(s.hp,kind==='logs'?11:12);
    assert.equal(s.speed,kind==='net'?0:baseSpeed);
    step(w,500);assert.equal(s.hp,kind==='logs'?11:12);
    assert.ok(s.speed>0);
  }
});

test('rest, pause, and holding position cannot generate encounters; sailing time expires missed offers',()=>{
  const w=openWater('cargo'),s=w.ship,state=s.voyage.passage!;
  const waiting=structuredClone(state);
  for(const phase of ['paused','moored','ashore'] as const){
    s.phase=phase;step(w,60000);
    assert.deepEqual(state,waiting);
  }
  s.phase='sailing';step(w,25000);
  assert.equal(state.remaining,waiting.remaining);
  assert.equal(state.active.length,0);
  assert.equal(usePassageFind(w),false);
});

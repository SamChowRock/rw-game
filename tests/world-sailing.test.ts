import test from 'node:test';
import assert from 'node:assert/strict';
import { newWorld, depart, arrive, castOff, fit, lose, recover } from '../src/world/harbor.ts';
import { baseSpeed, distance, lampBranch, portLocation, regions, routeDistance, village, westBayLamp } from '../src/world/atlas.ts';
import { activeBearing, bearingReadout, bearingTarget, cast, flash, nearbyBeacon, nearbyRaft, rescue, step, steer } from '../src/world/sailing.ts';
import { lampWaterCue } from '../src/world/lighthouse.ts';
import type {PassageEvent} from '../src/world/passage-events.ts';
import { lookoutShot } from '../src/world/encounters.ts';
import { isMapped, observe, oceanLights } from '../src/world/survey.ts';
import { slotForKey } from '../src/world/ship-upgrades.ts';
import type {Point} from '../src/world/types.ts';
import {windFor} from '../src/world/wind.ts';
import {fairPassageWinds,steerAlong} from './world-pilot.ts';

function atSea() {
  const w=newWorld('normal');
  depart(w);
  return w;
}
test('the first living arrival repairs and registers the pilot port',()=>{
  const w=atSea();
  w.ship.hp=4;
  w.ship.point=[...portLocation('引航港').place.point];
  step(w,10);
  assert.equal(w.progress.tutorial,true);
  assert.equal(w.ship.lastPort,'引航港');
  assert.equal(w.ship.hp,12);
});
test('starvation on the arrival tick resolves before the harbor',()=>{
  const w=atSea();
  w.ship.aboard=1;
  w.ship.point=[...portLocation('引航港').place.point];
  w.ship.supplies=1;
  w.ship.used=.999;
  step(w,10);
  assert.equal(w.ship.phase,'lost');
  assert.equal(w.progress.tutorial,false);
  assert.equal(w.ship.coins,0);
});
test('one cruise activation takes a new ship through the West Bay junctions to the pilot port',()=>{
  const w=atSea(),s=w.ship;
  s.seed=30;s.loadout[0]='cruise';
  assert.equal(w.progress.destination,null);
  assert.ok(cast(w,0),s.message);
  step(w,140000);
  assert.equal(s.phase,'port',s.message);
  assert.equal(s.lastPort,'引航港');
});

test('equipment shortcuts require Shift on both the number row and the keypad',()=>{
  const slots=[['Digit1','Numpad1','1','!'],['Digit2','Numpad2','2','@'],['Digit3','Numpad3','3','#']];
  for(const [slot,keys] of slots.entries()){
    for(const key of keys){
      assert.equal(slotForKey(key,false),undefined,key);
      assert.equal(slotForKey(key,true),slot,'Shift+'+key);
    }
  }
  for(const key of ['ArrowDown','ArrowRight','KeyE','KeyR','Digit4']){
    assert.equal(slotForKey(key,true),undefined,key);
  }
});

test('using an empty slot tells the player which slot to equip and where',()=>{
  const w=atSea();
  for(const [slot,name] of [[0,'槽一'],[1,'槽二']] as const){
    assert.equal(cast(w,slot),false);
    assert.ok(w.ship.message.includes(name),w.ship.message);
    assert.match(w.ship.message,/空/);
    assert.match(w.ship.message,/港.*B/);
  }
  assert.equal(w.ship.inventory.sailfish,2);
});

test('a second fitted sail reports the remaining shared cooldown and stays equipped',()=>{
  const w=newWorld('normal');
  assert.ok(fit(w,0,'sailfish'));assert.ok(fit(w,1,'sailfish'));assert.ok(depart(w));
  assert.ok(cast(w,0));
  w.ship.voyage.ms=2500;
  assert.equal(cast(w,1),false);
  assert.match(w.ship.message,/旗鱼快帆.*6 秒/);
  assert.equal(w.ship.loadout[1],'sailfish');
  assert.equal(w.ship.inventory.sailfish,1);
});

test('a rescue attempt explains when the ship is out of reach or the cabin is full',()=>{
  const w=atSea();
  assert.equal(rescue(w),false);
  assert.match(w.ship.message,/救生圈/);
  w.ship.point=[290,500];w.ship.aboard=2;
  assert.equal(rescue(w),false);
  assert.match(w.ship.message,/满/);
  assert.deepEqual(w.progress.rescued,[]);
});

test('the first person actually rescued in West Bay guides the ship to the lamp and answers its signal',()=>{
  const w=atSea(),s=w.ship;
  s.point=[640,500]; // Sail past the first ring and pick up the second.
  assert.ok(rescue(w));
  assert.match(s.message,/守灯人/);
  assert.match(lampWaterCue(w),/湾口灯.*齐射/);
  assert.equal(w.progress.destination,null);

  s.point=[1375,500];
  assert.match(lampWaterCue(w),/浮标/);
  s.point=[1475,482];s.anchorUntil=60000;
  assert.match(lampWaterCue(w),/绿区.*空格/);
  assert.equal(flash(w),false);
  assert.equal(s.aboard,1);
  step(w,2000);
  assert.equal(lookoutShot(w)?.targets.length,3);
  assert.ok(flash(w));
  assert.equal(lookoutShot(w)?.targets.length,1);
  assert.match(lampWaterCue(w),/守灯人.*两闪/);
  assert.deepEqual([s.aboard,s.coins,s.voyage.score,s.voyage.delivered],[0,1,450,1]);
  assert.equal(flash(w),false);
  step(w,7000);
  assert.equal(lampWaterCue(w),'');
});

test('the keeper asks for a ride home when the captain already lit the Bay Lamp',()=>{
  const w=atSea(),s=w.ship;
  s.point=[1503,482];s.voyage.ms=2000;assert.ok(flash(w));
  s.point=[1170,500];assert.ok(rescue(w));
  assert.match(lampWaterCue(w),/湾口灯.*亮.*接班/);
  s.point=[1503,482];s.voyage.ms=4000;
  assert.match(lampWaterCue(w),/空格.*交接/);
  assert.ok(flash(w));
  assert.match(lampWaterCue(w),/两闪/);
  assert.deepEqual([s.voyage.lights,s.coins,s.voyage.score],[1,1,450]);
});

test('landing the keeper at a port ends his directions without lighting the lamp or recasting another passenger',()=>{
  const w=atSea(),s=w.ship;
  s.point=[290,500];assert.ok(rescue(w));assert.match(s.message,/守灯人/);
  s.point=[...portLocation('引航港').place.point];assert.ok(arrive(w,'引航港'));
  assert.match(s.message,/守灯人.*码头/);
  assert.equal(w.progress.tutorial,true);
  assert.equal(w.progress.lights['湾口灯'],undefined);
  assert.deepEqual([s.aboard,s.coins,s.voyage.delivered],[0,1,1]);
  assert.ok(depart(w));
  s.point=[640,500];assert.ok(rescue(w));
  assert.doesNotMatch(s.message,/守灯人/);
  s.point=[1503,482];assert.equal(lampWaterCue(w),'');
});

test('masthead lookout charts distant water and discovers a beacon at 620 units after its 15-second cooldown',()=>{
  const w=newWorld('normal'),s=w.ship;
  w.progress.aids.push('survey');assert.ok(fit(w,1,'survey'));assert.ok(depart(w));
  const chart=w.progress.charts[village],water:Point=[1464,504];
  s.point=[882,482]; // 湾口灯 at [1503,482] is 621 units away.
  observe(w.progress,village,s.point);
  assert.equal(isMapped(w.progress,village,water),false);
  assert.ok(cast(w,1));
  assert.ok(isMapped(w.progress,village,water));
  assert.equal(isMapped(w.progress,village,[1560,504]),false);
  assert.ok(!chart.places.includes('湾口灯'));

  s.point=[883,482];s.voyage.ms=14999;
  assert.equal(cast(w,1),false);
  assert.ok(!chart.places.includes('湾口灯'));
  s.voyage.ms=15000;assert.ok(cast(w,1));
  assert.ok(chart.places.includes('湾口灯'));
});

test('cruise joins at 180 units in the bow direction even with an unreachable marker',()=>{
  const w=atSea(),s=w.ship;
  s.seed=39;s.loadout[0]='cruise';s.heading=Math.PI;
  const port=portLocation('引航港').place;
  observe(w.progress,village,port.point);
  w.progress.markers.push({id:'port',region:village,point:port.point,label:port.name});
  w.progress.destination='port';
  s.point=[650,319];
  assert.equal(cast(w,0),false);
  assert.equal(s.readyAt.cruise,undefined);
  s.point=[650,320];
  assert.ok(cast(w,0),s.message);
  // The westbound course is directly into a 28-unit gale.
  for(let elapsed=0;elapsed<75000&&s.point[0]>=550;elapsed+=250)step(w,250);
  assert.ok(s.point[0]<550 && Math.abs(s.point[1]-500)<10,JSON.stringify(s.point));
  assert.equal(w.progress.destination,'port');
  assert.ok(s.cruise);
  steer(w,-Math.PI/2);
  assert.equal(s.cruise,null);
});

test('unmarked cruise continues through an unfamiliar strait in the direction of the far channel',()=>{
  const w=atSea(),s=w.ship,r=regions['潮门湾'],e=r.exits.find(e=>e.id==='北风灯')!;
  s.seed=28;s.loadout[0]='cruise';s.region=r.id;s.heading=-Math.PI/2;
  s.point=[e.point[0],100];w.progress.visited.push(r.id);
  assert.ok(cast(w,0),s.message);
  for(let elapsed=0;elapsed<90000&&
    (s.region===r.id||s.point[1]>=regions[e.to].height-100);elapsed+=250)step(w,250);
  assert.equal(s.region,e.to);
  assert.ok(w.progress.crossings.includes(e.id));
  assert.ok(s.point[1]<regions[e.to].height-100);
  assert.ok(s.cruise);
});

test('manual helm takes over a plotted route, then release leaves the ship drifting',()=>{
  const w=atSea();
  w.ship.seed=39;w.ship.point=[800,480];
  w.ship.cruise=[{region:village,point:[0,0]}];
  steer(w,0.35);
  assert.equal(w.ship.cruise,null);
  step(w,1000);
  assert.ok(w.ship.speed>0);
  steer(w,null);
  step(w,2000);
  const drifting=[...w.ship.point];
  step(w,2000);
  assert.equal(w.ship.speed,0);
  assert.ok(Math.abs(w.ship.point[0]-drifting[0]-14)<.01);
  assert.ok(Math.abs(w.ship.point[1]-drifting[1])<.01);
});
test('lit beacons hand over subsequent passengers without duplicating rewards',()=>{
  const w=atSea(), s=w.ship;
  s.point=[...regions[village].places.find(p=>p.kind==='beacon')!.point];
  s.voyage.ms=2000;
  s.aboard=2;
  assert.ok(flash(w));
  assert.deepEqual([s.voyage.score,s.coins],[750,2]);
  s.aboard=2;
  s.charge=true;
  assert.ok(flash(w));
  assert.deepEqual([s.voyage.score,s.coins],[1350,4]);
  assert.equal(flash(w),false);
  assert.deepEqual([s.voyage.score,s.coins],[1350,4]);
  assert.equal(s.charge,true);
  assert.equal(s.voyage.doubleDelivery,true);
});
test('passing a raft leaves it for a return trip; each rescue command boards at most one passenger',()=>{
  const w=atSea(),s=w.ship;
  s.seed=30;s.point=[260,500];s.heading=0;steer(w,0);
  step(w,6000);
  assert.ok(s.point[0]>335);
  assert.deepEqual([s.aboard,w.progress.rescued,s.coins,s.voyage.score],[0,[],0,0]);
  assert.equal(rescue(w),false);
  s.point=[290,500];s.phase='paused';assert.equal(rescue(w),false);
  s.phase='sailing';assert.ok(rescue(w));assert.equal(rescue(w),false);
  s.point=[640,545];assert.ok(rescue(w));
  s.point=[1170,500];assert.equal(rescue(w),false);
  assert.deepEqual([s.aboard,w.progress.rescued,s.coins,s.voyage.score],[2,['西湾救生圈0','西湾救生圈1'],0,0]);
});
test('the dolphin whistle extends manual rescue range until the player accepts a raft',()=>{
  const w=atSea(),s=w.ship;
  s.point=[290,656];s.anchorUntil=10000;s.loadout[0]='dolphin';s.inventory.dolphin=1;
  assert.equal(cast(w,0),false);
  assert.equal(s.inventory.dolphin,1);
  s.point=[290,590];
  assert.ok(cast(w,0));step(w,1000);
  assert.deepEqual([s.escort,s.aboard],[true,0]);
  s.point=[290,660];assert.equal(rescue(w),false);assert.ok(s.escort);
  s.point=[290,590];assert.ok(rescue(w));
  assert.deepEqual([s.escort,s.aboard,w.progress.rescued],[false,1,['西湾救生圈0']]);
});

test('an electric ray charge turns a near miss into an ordinary lighting without widening perfection',()=>{
  const w=atSea(),s=w.ship;
  s.point=[1475,482];s.voyage.ms=499;
  s.loadout[0]='ray';s.inventory.ray=1;
  assert.equal(flash(w),false);
  assert.ok(cast(w,0));
  assert.equal(flash(w),false);assert.ok(s.charge);
  s.voyage.ms=500;
  assert.ok(flash(w));
  assert.equal(w.progress.lights[westBayLamp.id],'lit');
  assert.equal(s.voyage.score,250);
  assert.equal(s.charge,false);
});
test('rescued people stay off the water on later voyages, including after a lost ship returns',()=>{
  const w=atSea(),s=w.ship;
  s.point=[290,500];assert.ok(rescue(w));
  lose(w,'迷航');assert.ok(recover(w));assert.ok(depart(w));
  assert.equal(s.coins,0);
  s.point=[290,500];assert.equal(nearbyRaft(w),undefined);
  for(const raft of regions[village].places.filter(place=>place.kind==='raft'&&place.id!=='西湾救生圈0')){
    s.point=[...raft.point];assert.ok(rescue(w));
    s.point=[...portLocation('引航港').place.point];s.latch=null;
    assert.ok(arrive(w,'引航港'));assert.ok(depart(w));
    s.point=[...raft.point];assert.equal(rescue(w),false);
  }
  s.loadout[0]='dolphin';s.inventory.dolphin=1;
  assert.equal(cast(w,0),false);assert.equal(s.inventory.dolphin,1);
});
test('rations track passengers, off-route travel and fractional use across handover',()=>{
  const w=atSea(),s=w.ship;
  s.point=[900,500];s.anchorUntil=120000;s.aboard=1;
  step(w,10000);
  assert.equal(s.supplies,35);assert.ok(Math.abs(s.used-.5)<1e-8);
  s.point=[900,150];s.aboard=2;step(w,10000);
  assert.equal(s.supplies,31);assert.ok(Math.abs(s.used-.5)<1e-8);
  const lamp=regions[village].places.find(p=>p.kind==='beacon')!;
  w.progress.lights[lamp.id]='lit';s.point=[...lamp.point];assert.ok(flash(w));
  s.point=[900,500];step(w,5000);
  assert.deepEqual([s.supplies,s.used,s.aboard],[30,0,0]);
});
test('the afterglow seal counts deliveries made to two previously lit beacons',()=>{
  const w=atSea(),s=w.ship,r=regions['潮门湾'];
  s.region=r.id;s.voyage.ms=2000;s.shield=true;
  const lamps=r.places.filter(p=>p.kind==='beacon');
  for(const lamp of lamps){
    s.point=[...lamp.point];s.aboard=1;
    assert.ok(flash(w));
  }
  assert.equal(s.voyage.delivered,2);
  assert.deepEqual(s.voyage.deliveredAt,[]);
  for(const lamp of [lamps[0],lamps[0],lamps[1]]){
    s.point=[...lamp.point];s.aboard=1;
    assert.ok(flash(w));
  }
  assert.deepEqual(s.voyage.deliveredAt,lamps.map(p=>p.id));
});
test('a successful consumable cast spends one copy; a rejected cast spends nothing',()=>{
  const w=atSea(),s=w.ship;
  s.loadout=['turtle','turtle'];s.inventory.turtle=2;
  assert.ok(cast(w,0));
  assert.equal(s.shield,true);
  assert.equal(cast(w,1),false);
  assert.equal(s.inventory.turtle,1);
  assert.equal(s.loadout[1],'turtle');
});
test('one continuous dark fog crossing survives a snapshot and damages on reentry only',()=>{
  const w=atSea(),s=w.ship;
  const r=regions['潮门湾'],e=r.exits.find(e=>e.id==='北风灯')!;
  s.region=r.id;s.point=[e.point[0],12];s.heading=-Math.PI/2;s.speed=baseSpeed;s.seed=1;
  s.helm=s.heading;s.latch=null;
  step(w,50);
  assert.equal(s.hp,8);
  const saved=structuredClone(w);
  for(let i=0;i<50&&saved.ship.region===r.id;i++) step(saved,50);
  assert.equal(saved.ship.region,'北汊水道');
  assert.equal(saved.ship.hp,8);
  assert.equal(saved.ship.fog,e.id);
  for(let i=0;i<140&&saved.ship.fog;i++) step(saved,50);
  assert.equal(saved.ship.fog,null);
  // Turn the moving ship back through the same channel. Its northward
  // momentum takes it farther from the fog before the southbound run.
  const clear=saved.ship.point;
  steer(saved,Math.PI/2);step(saved,1000);
  assert.ok(saved.ship.point[1]<clear[1]);assert.equal(saved.ship.hp,8);
  for(let i=0;i<220&&saved.ship.region!==r.id;i++) step(saved,50);
  assert.equal(saved.ship.region,r.id);
  assert.equal(saved.ship.hp,4);
  assert.deepEqual(saved.progress.crossings,[e.id]);
});
test('ignoring the nets on an unlit first crossing can leave too little hull for the reef',()=>{
  const w=atSea(),s=w.ship;
  s.seed=2;
  steer(w,0);
  let snagged=false;
  for(let i=0;i<180 && s.phase==='sailing';i++){
    const target=portLocation('引航港').place.point;
    steer(w,Math.atan2(target[1]-s.point[1],target[0]-s.point[0]));
    step(w,1000);
    if(s.voyage.passage?.active.some(event=>event.net?.hit))snagged=true;
  }
  assert.ok(snagged);
  assert.equal(s.phase,'lost');
  assert.match(s.message,/未知暗礁/);
  assert.equal(s.voyage.groundings,1);
});

test('both courses reach the pilot port without lighting the lamp, but detouring saves hull, time and food',()=>{
  function cross(avoidNets:boolean){
    const w=atSea(),s=w.ship,start=s.point,goal=portLocation('引航港').place.point;
    s.seed=2;
    const nets=new Set<PassageEvent>();
    while(s.phase==='sailing'&&s.voyage.ms<180000){
      steerAlong(w,start,goal,avoidNets);step(w,250);
      for(const event of s.voyage.passage?.active??[])if(event.net)nets.add(event);
    }
    assert.equal(s.lastPort,'引航港');assert.equal(s.hp,12);
    assert.equal(s.voyage.lights,0);assert.equal(s.voyage.groundings,0);
    assert.equal(nets.size,2);
    assert.equal([...nets].filter(n=>n.net?.hit).length,avoidNets?0:2);
    return {...s.settlement!,ms:s.voyage.ms};
  }
  const straight=cross(false),detour=cross(true);
  assert.equal(straight.health,2);assert.equal(detour.health,6);
  assert.equal(straight.supplies,21);assert.equal(detour.supplies,26);
  assert.ok(detour.ms+8000<straight.ms);
});
test('normal and off-route supply time accumulate across watches and freeze at berth',()=>{
  const w=atSea(),s=w.ship;
  s.seed=30;
  s.point=[900,500];s.helm=null;
  const r=regions[s.region];
  assert.ok(routeDistance(r,s.point)<180);
  step(w,9000);
  assert.equal(s.supplies,36);
  s.point=[900,150];
  assert.ok(routeDistance(r,s.point)>180);
  step(w,500);
  assert.equal(s.supplies,35);
  assert.equal(s.used,0);
  step(w,30000);
  assert.equal(s.supplies,29);
  assert.equal(s.hp,12);
  s.phase='moored';
  step(w,30000);
  assert.equal(s.supplies,29);
  assert.equal(s.berthMs,30000);
  s.phase='paused';step(w,20000);assert.equal(s.berthMs,30000);
});
test('victory triggers both on final discovery and on a final lamp',()=>{
  for(const action of ['discover','light']){
    const w=atSea(),s=w.ship,e=regions['潮门湾'].exits.find(e=>e.id==='北风灯')!;
    s.region='潮门湾';s.latch=null;s.point=[e.point[0],8];
    w.progress.visited=Object.keys(regions).filter(id=>action==='light'||id!==e.to);
    for(const r of Object.values(regions))for(const exit of r.exits)
      if(exit.id!=='引航水道' && (action==='discover'||exit.id!==e.id))w.progress.lights[exit.id]='lit';
    if(action==='discover'){
      s.seed=28;s.heading=-Math.PI/2;steer(w,s.heading); // Strong wind blows back into the bay.
      for(let ms=0;ms<8000&&s.region!==e.to;ms+=50)step(w,50);
    }
    else {s.voyage.ms=2000;assert.equal(flash(w),false);s.point=[...lampBranch(regions[s.region],e.id)!.at(-1)!];assert.ok(flash(w));}
    assert.ok(w.progress.won);
    assert.match(s.message,/点亮全世界/);
  }
});
test('a harbor reached before starvation within the same render frame saves the ship',()=>{
  const w=atSea(),s=w.ship,port=portLocation('引航港').place.point;
  s.point=[port[0]-32-.22,port[1]];s.supplies=1;s.used=1-.003;
  s.speed=baseSpeed;s.heading=0;s.helm=0;s.anchorUntil=1000;
  step(w,50);
  assert.equal(s.phase,'port');
  assert.equal(s.lastPort,'引航港');
});
test('wind pressing against a quay outside the harbor still spends full sailing time',()=>{
  const w=atSea(),s=w.ship;
  s.seed=128;s.point=[2800,480.1];
  step(w,10000);const at=s.point,clock=s.voyage.ms,supplies=s.supplies;
  step(w,10000);
  assert.equal(s.phase,'sailing');assert.deepEqual(s.point,at);
  assert.equal(s.voyage.ms-clock,10000);
  assert.equal(s.supplies,supplies-1);
});
test('starvation exactly at a moving harbor entrance precedes harbor healing',()=>{
  const w=atSea(),s=w.ship,port=portLocation('引航港').place.point;
  s.point=[port[0]-32-baseSpeed*.025,port[1]];s.supplies=1;s.used=1-.0025;
  s.speed=baseSpeed;s.heading=0;s.helm=0;s.anchorUntil=1000;
  step(w,50);
  assert.equal(s.phase,'lost');
});
function nearShore(point:Point,heading:number,region='潮门湾'){
  const w=atSea();
  Object.assign(w.ship,{region,point,heading,helm:heading,seed:3,anchorUntil:60000});
  return w;
}

test('同一处岛岸每次重新冲岸都搁浅，停泊和原地松舵不连扣，最后一次能导致迷航',()=>{
  const w=nearShore([1070,470],0),s=w.ship;
  s.hp=6;
  step(w,2300);
  assert.equal(s.berth,'潮门湾/岸/7');
  assert.equal(s.hp,4);
  step(w,5000);
  assert.equal(s.hp,4);
  assert.ok(castOff(w));
  step(w,2000);
  assert.equal(s.phase,'sailing');assert.equal(s.hp,4);
  steer(w,0);step(w,2000);
  assert.equal(s.phase,'moored');assert.equal(s.hp,2);
  assert.ok(castOff(w));
  steer(w,0);step(w,2000);
  assert.equal(s.phase,'lost');assert.equal(s.hp,0);
});

test('中立外岸离岸时可原地掉头，未离开 45 单位靠岸范围就折返仍会再次搁浅',()=>{
  const w=nearShore([850,8],-Math.PI/2),s=w.ship;
  step(w,2200);
  assert.equal(s.berth,'中立外岸');
  assert.ok(castOff(w));
  steer(w,Math.PI/2);step(w,2600);
  assert.equal(s.phase,'sailing');assert.equal(s.hp,10);
  assert.ok(s.point[1]>0&&s.point[1]<45);
  steer(w,-Math.PI/2);step(w,8000);
  assert.equal(s.phase,'moored');assert.equal(s.hp,8);
});

test('风持续压岸不连扣，驶离几步后被风吹回同一处才会再扣',()=>{
  const w=nearShore([850,8],-Math.PI/2),s=w.ship;
  step(w,2200);
  assert.ok(castOff(w));
  s.seed=5;s.anchorUntil=0;
  assert.equal(windFor(w).heading,0);
  step(w,1000);
  assert.equal(s.phase,'sailing');assert.equal(s.hp,10);
  s.anchorUntil=s.voyage.ms+2550;
  steer(w,Math.PI/2);step(w,2500);
  assert.ok(s.point[1]>0&&s.point[1]<10);
  steer(w,null);step(w,20000);
  assert.equal(s.phase,'moored');assert.equal(s.hp,8);
});

test('石滩泊点离岸后继续顶向同一片滩面会搁浅，原地等待不会被吸回泊点',()=>{
  const w=nearShore([1910,75],0,village),s=w.ship;
  step(w,1600);
  assert.equal(s.berth,'西湾新手村石滩');
  assert.ok(castOff(w));
  step(w,500);
  assert.equal(s.phase,'sailing');assert.equal(s.hp,10);
  steer(w,0);step(w,6000);
  assert.equal(s.phase,'moored');assert.equal(s.hp,8);
});

test('uncleared reefs hurt on reentry, shields absorb once, and a cleared reef stays cleared',()=>{
  const w=atSea(),s=w.ship;
  const r=Object.values(regions).find(r=>r.places.some(p=>p.kind==='reef'))!;
  const reef=r.places.find(p=>p.kind==='reef')!;
  w.progress.lights[reef.reef!.lamp]='lit';
  s.region=r.id;s.latch=null;
  if(!w.progress.visited.includes(r.id))w.progress.visited.push(r.id);
  s.point=[...reef.point];step(w,10);assert.equal(s.hp,8);
  step(w,500);assert.equal(s.hp,8);
  s.point=[reef.point[0]-95,reef.point[1]];step(w,10);
  s.shield=true;s.point=[...reef.point];step(w,10);
  assert.equal(s.hp,8);assert.equal(s.shield,false);
  s.point=[reef.point[0]-95,reef.point[1]];step(w,10);
  s.point=[...reef.point];step(w,10);assert.equal(s.hp,4);
  s.point=[reef.point[0]-95,reef.point[1]];step(w,10);
  s.loadout[0]='breaker';s.inventory.breaker=1;s.heading=0;
  assert.ok(cast(w,0));s.point=[...reef.point];step(w,10);
  assert.equal(s.hp,4);
});
test('fort and pirate results persist for a full voyage',()=>{
  const w=atSea(),s=w.ship;
  const r=regions['松门峡'],fort=r.places.find(p=>p.kind==='fort')!;
  s.region=r.id;s.point=[fort.point[0]-75,fort.point[1]];
  step(w,100);assert.equal(s.contact?.phase,'warning');
  s.point=[fort.point[0]-120,fort.point[1]];
  step(w,1800);assert.equal(s.voyage.evadedShell,true);
  s.point=[fort.point[0]-75,fort.point[1]];step(w,1000);
  assert.equal(s.contact,null);
  const bay=regions['北汊水道'],pirate=bay.places.find(p=>p.kind==='pirate')!;
  s.region=bay.id;s.point=[pirate.point[0]-70,pirate.point[1]];
  s.heading=0;s.loadout[0]='flyingfish';s.inventory.flyingfish=1;
  assert.ok(cast(w,0));
  step(w,900);
  assert.deepEqual(s.voyage.enemies[pirate.id].hits,[2,0]);
  assert.equal(s.pirates.length,1,'the flanking pirate keeps chasing');
  assert.equal(s.rounds[0],2);
  assert.equal(s.inventory.flyingfish,0);
  assert.equal(cast(w,0),false);
  const stillHostile=structuredClone(w);
  stillHostile.ship.point=[...pirate.point];step(stillHostile,10);
  assert.equal(stillHostile.ship.phase,'lost');
  s.anchorUntil=60000;
  step(w,7200);
  assert.equal(s.hp,11,'the other boat fires while the hold reloads');
  s.loadout[1]='net';s.inventory.net=1;
  s.point=[...s.pirates[0].position];
  assert.ok(cast(w,1));
  step(w,100);
  assert.ok(s.pirates[0].snaredUntil>s.voyage.ms);
  assert.equal(s.hp,11,'the net stops boarding on the same tick');
  s.point=[pirate.point[0]-70,pirate.point[1]];
  const target=s.pirates[0]?.position??pirate.point;
  s.heading=Math.atan2(target[1]-s.point[1],target[0]-s.point[0]);
  assert.ok(cast(w,0));
  step(w,1300);
  assert.deepEqual(s.voyage.enemies[pirate.id].hits,[2,2]);
  assert.equal(s.pirates.length,0);
  s.point=[...pirate.point];step(w,10);
  assert.equal(s.phase,'moored');
  assert.equal(s.hp,9);
});
for(const fast of [false,true])test('automatic cruise crosses a surveyed strait and releases the helm '+(fast?'with three rigs and sailfish':'on the starter rig'),()=>{
  const w=atSea(),s=w.ship,r=regions['潮门湾'],e=r.exits.find(x=>x.id==='北风灯')!;
  const other=regions[e.to],back=other.exits.find(x=>x.id===e.id)!;
  s.seed=28;s.region=r.id;s.point=[e.point[0],100];s.heading=-Math.PI/2;
  const goal:Point=[back.point[0]+65,back.point[1]-140];
  w.progress.visited.push(r.id,other.id);w.progress.crossings.push(e.id);
  w.progress.lights[e.id]='lit';
  observe(w.progress,r.id,e.point,250);
  observe(w.progress,other.id,back.point,250);
  w.progress.markers.push({id:'m',region:other.id,point:goal,label:'返航点'});
  w.progress.destination='m';s.loadout[0]='cruise';assert.ok(cast(w,0));
  if(fast){
    w.progress.blueprints.push('lightRigging','oceanSails','stormRig');
    s.loadout[1]='sailfish';s.inventory.sailfish=1;assert.ok(cast(w,1));
  }
  for(let i=0;i<1800&&s.cruise;i++)step(w,50);
  assert.equal(s.region,other.id);
  assert.equal(s.cruise,null);
  assert.ok(Math.hypot(s.point[0]-goal[0],s.point[1]-goal[1])<=8);
  step(w,2000);
  const offHelm=s.point,drift=windFor(w).speed/4;
  step(w,1000);
  assert.ok(Math.abs(distance(s.point,offHelm)-drift)<.01);
});

const speedPlans=['lightRigging','oceanSails','stormRig'] as const;
function sailFarStar(from:string,to:string,tier:0|1|2,seed:number,rigs=0,visitLamp=true,innerWaypoint?:Point){
  const w=atSea(),s=w.ship,a=portLocation(from),b=portLocation(to),r=regions[a.region];
  // Keep one braced hull for every timing run. Reefs and drifting logs still hit it.
  w.progress.blueprints.push('bracing',...speedPlans.slice(0,rigs));
  s.region=r.id;s.point=[...a.place.point];s.tier=tier;w.progress.visited.push(r.id);
  assert.ok(arrive(w,from));assert.ok(depart(w));s.seed=seed;
  const exit=r.exits.find(e=>e.to===b.region)!,branch=lampBranch(r,exit.id)!;
  const approach:Point=[exit.point[0]+exit.normal[0]*30,exit.point[1]+exit.normal[1]*30];
  const waypoints=visitLamp?[...branch,...branch.slice(0,-1).reverse()]:[];
  let crossingSeconds:number|null=null;
  let legStart=s.point,waypoint=0,detourStart=0,detourEnd=0,headwindMs=0,longestHeadwindMs=0,totalHeadwindMs=0;
  for(let ms=0;ms<=900000&&s.phase==='sailing';ms+=250){
    const p=waypoints[waypoint],area=s.region;
    assert.ok(routeDistance(regions[area],s.point)<=180,from+' left the supplied lane');
    const wind=windFor(w);
    headwindMs=Math.cos(wind.bearing-s.heading)<-.5?headwindMs+250:0;
    if(headwindMs)totalHeadwindMs+=250;
    longestHeadwindMs=Math.max(headwindMs,longestHeadwindMs);
    // Start taking in sail before reaching the lamp so the hull can coast
    // through the signal window without overshooting the turn back out.
    if(p&&distance(s.point,p)<(waypoint===branch.length-1?20:11)){
      if(waypoint===0)detourStart=ms;
      if(waypoint===branch.length-1&&!w.progress.lights[exit.id]){
        assert.equal(s.fog,null);
        steer(w,null);flash(w);step(w,250);continue;
      }
      if(waypoint===waypoints.length-1)detourEnd=ms;
      legStart=p;waypoint++;
    }
    if(area!==r.id&&innerWaypoint&&distance(s.point,innerWaypoint)<11){
      legStart=innerWaypoint;innerWaypoint=undefined;
    }
    const goal=waypoints[waypoint]??(area===r.id?approach:innerWaypoint??b.place.point);
    steerAlong(w,legStart,goal);step(w,250);
    if(s.region!==area){legStart=s.point;crossingSeconds=s.voyage.ms/1000;}
  }
  return {s,lit:w.progress.lights[exit.id],detour:(detourEnd-detourStart)/1000,cruiseSpeed:windFor(w).cruiseSpeed,
    seconds:s.voyage.ms/1000,crossingSeconds,longestHeadwind:longestHeadwindMs/1000,headwind:totalHeadwindMs/1000};
}
test('each Far Star crossing fits its fair-weather time budget with a dark-light bay call in both directions',t=>{
  for(const [from,to,budgets] of [
    ['深水渡','观星港',[294,250,215,204]],['观星港','深水渡',[303,256,223,211]],
    ['避礁埠','东望埠',[353,295,254,237]],['东望埠','避礁埠',[352,289,256,234]],
    ['外环埠','长帆渡',[340,291,247,231]],['长帆渡','外环埠',[363,301,260,243]],
  ] as const){
    for(const [rigs,budget] of budgets.entries()){
      const {s,lit,seconds,detour,cruiseSpeed}=sailFarStar(from,to,1,fairPassageWinds[from],rigs);
      assert.ok(lit);assert.equal(s.phase,'port',s.message);assert.equal(s.lastPort,to);
      assert.equal(s.settlement!.supplies,60-Math.floor(seconds/10));assert.ok(s.settlement!.health>0);
      assert.ok(detour>=15&&detour<=32,from+' lamp bay '+detour);
      assert.ok(Math.abs(seconds-budget)<=8,from+' to '+to+' took '+seconds);
      t.diagnostic(from+' → '+to+' ('+cruiseSpeed+') '+seconds.toFixed(2)+' s, '+s.settlement!.supplies+' supplies, '+s.settlement!.health+' hull on arrival');
    }
  }
});

test('three unlit passages remain navigable and the full rig saves rations when the captain skirts the shoals',()=>{
  for(const [outer,inner,initialRemaining,fullRigRemaining] of [
    ['深水渡','观星港',9,18],['避礁埠','东望埠',3,14],['外环埠','长帆渡',5,16],
  ] as const){
    const seed=fairPassageWinds[outer];
    const bypass:Point|undefined=inner==='长帆渡'?[2220,3740]:undefined;
    const basic=sailFarStar(outer,inner,0,seed,0,false,bypass);
    assert.equal(basic.s.phase,'port');assert.equal(basic.s.lastPort,inner);
    assert.equal(basic.s.settlement!.supplies,initialRemaining);assert.ok(basic.s.settlement!.health>0);
    const fitted=sailFarStar(outer,inner,0,seed,3,false,bypass);
    assert.equal(fitted.s.phase,'port');assert.equal(fitted.s.lastPort,inner);
    assert.equal(fitted.s.settlement!.supplies,36-Math.floor(fitted.seconds/10));
    assert.equal(fitted.s.settlement!.supplies,fullRigRemaining);assert.ok(fitted.s.settlement!.health>0);
    assert.ok(fitted.seconds<basic.seconds);
  }
});
test('sailing straight for the last unlit Outer Ring harbor can ground a braced hull before food runs out',()=>{
  const trip=sailFarStar('外环埠','长帆渡',0,fairPassageWinds['外环埠'],0,false);
  assert.equal(trip.s.phase,'lost');
  assert.ok(trip.s.supplies>0);
  assert.match(trip.s.message,/撞到未知暗礁.*邮船迷航/);
});

test('the starter rig reaches the outer ring destination with three rations after calling at its lamp',()=>{
  const trip=sailFarStar('外环埠','长帆渡',0,fairPassageWinds['外环埠']);
  assert.ok(trip.lit);assert.ok(trip.crossingSeconds!==null&&trip.crossingSeconds<360);
  assert.equal(trip.s.phase,'port');assert.equal(trip.s.lastPort,'长帆渡');
  assert.equal(trip.s.settlement!.supplies,3);assert.ok(trip.seconds>335&&trip.seconds<345);
});

test('sustained headwinds still cost time and rations on the surveyed 望星灯 passage',t=>{
  const seed=58,out=sailFarStar('深水渡','观星港',1,seed),back=sailFarStar('观星港','深水渡',1,seed);
  assert.equal(out.s.lastPort,'观星港');assert.equal(back.s.lastPort,'深水渡');
  assert.ok(out.lit&&back.lit);
  // Steering around nets breaks an otherwise continuous headwind.
  assert.ok(out.longestHeadwind>370&&out.headwind>530);
  assert.ok(out.seconds>580&&out.seconds-back.seconds>300);
  assert.equal(out.s.settlement!.supplies,2);assert.equal(back.s.settlement!.supplies,33);
  const basic=sailFarStar('深水渡','观星港',0,seed);
  assert.equal(basic.s.phase,'lost');assert.equal(basic.s.supplies,0);assert.equal(basic.seconds,360);
  const fitted=sailFarStar('深水渡','观星港',0,seed,1);
  assert.ok(fitted.lit);assert.equal(fitted.s.phase,'lost');assert.equal(fitted.s.supplies,0);
  const oceanRig=sailFarStar('深水渡','观星港',0,seed,2);
  assert.ok(oceanRig.lit);assert.equal(oceanRig.s.lastPort,'观星港');assert.equal(oceanRig.s.settlement!.supplies,4);
  t.diagnostic('深水渡 → 观星港 '+out.seconds.toFixed(1)+'s, return '+back.seconds.toFixed(1)+'s');
});

test('rangefinder can measure a discovered lamp in another sea through a previously traveled passage',()=>{
  const w=atSea(),s=w.ship;
  const a=regions['西湾新手村'],b=regions['潮门湾'];
  const lamp=b.places.find(p=>p.id==='北风灯')!;
  w.progress.visited.push(b.id);
  observe(w.progress,b.id,lamp.point);
  s.bearingId=lamp.id;s.loadout[0]='bearing';
  assert.equal(cast(w,0),false);
  w.progress.crossings.push('引航水道');
  assert.equal(cast(w,0),false);
  w.progress.quests['main-first']='claimed';
  assert.ok(cast(w,0));
  assert.match(s.message,/北风灯/);
  assert.equal(s.bearingId,lamp.id);
  const reading=bearingTarget(w)!;
  assert.equal(reading.id,lamp.id);
  assert.deepEqual(reading.point,a.exits[0].point);
  assert.ok(reading.distance>distance(s.point,a.exits[0].point));
  assert.match(bearingReadout(w),/先.*引航水道航口.*距北风灯/);
});

test('rangefinding in a sea without its local chart measures the nearest discovered local beacon',()=>{
  const w=atSea(),s=w.ship,r=regions['潮门湾'];
  s.region=r.id;w.progress.visited.push(r.id);s.loadout[0]='bearing';
  const [north,south]=r.places.filter(p=>p.kind==='beacon');
  for(const p of [north,south])observe(w.progress,r.id,p.point);
  s.point=[...north.point];
  assert.ok(cast(w,0));
  assert.equal(s.bearingId,null);
  assert.equal(activeBearing(w)?.id,north.id);
  s.point=[...south.point];
  assert.equal(activeBearing(w)?.id,north.id);
  s.voyage.ms=10000;
  assert.equal(activeBearing(w),undefined);
  assert.ok(cast(w,0));
  assert.equal(s.bearingId,null);
  assert.equal(activeBearing(w)?.id,south.id);
});

test('lookout identifies a newly surveyed local harbor by direction even without its regional chart',()=>{
  const w=atSea(),s=w.ship;
  Object.assign(s,{region:'红树水巷',point:[1280,220],loadout:['survey',null]});
  w.progress.visited.push(s.region);
  assert.ok(cast(w,0));
  assert.match(s.message,/向南.*红树渡/);
  assert.ok(w.progress.charts[s.region].places.includes('红树渡'));
});

test('测距没有目标时提示如何发现航标，发现后能立即重试',()=>{
  const w=atSea(),s=w.ship;
  s.loadout[1]='bearing';
  assert.equal(cast(w,1),false);
  assert.match(s.message,/驶近.*航标/);
  observe(w.progress,village,westBayLamp.point);
  assert.ok(cast(w,1));
  assert.equal(activeBearing(w)?.id,westBayLamp.id);
});

test('测距在可发信距离内提示点灯或交接，空舱到亮灯时提示继续航行',()=>{
  const w=atSea(),s=w.ship,[x,y]=westBayLamp.point;
  s.loadout[0]='bearing';
  s.point=[x-46,y];s.voyage.ms=2000;
  observe(w.progress,village,s.point);
  assert.ok(cast(w,0));
  assert.match(bearingReadout(w),/向东.*湾口灯.*46 单位.*2 秒/);
  s.point=[x-45,y];
  assert.match(bearingReadout(w),/湾口灯.*绿区.*空格.*点灯/);
  assert.ok(flash(w));
  s.aboard=1;
  assert.match(bearingReadout(w),/空格.*交接/);
  assert.ok(flash(w));
  assert.match(bearingReadout(w),/灯已亮.*继续航行/);
  s.voyage.ms+=5000;
  assert.equal(bearingReadout(w),'');
});

test('测距按拖艇降速估时，空舱抛锚时提示复校已亮航标',()=>{
  const w=atSea(),s=w.ship,[x,y]=westBayLamp.point;
  s.loadout[0]='bearing';
  s.point=[x-58,y];s.voyage.ms=2000;
  observe(w.progress,village,s.point);
  assert.ok(cast(w,0));
  s.voyage.towedSurvivor='raft';
  assert.match(bearingReadout(w),/本船常速约 3 秒/);
  delete s.voyage.towedSurvivor;
  s.point=[x-45,y];s.voyage.seaBrakeUntil=5000;
  w.progress.aids.push('seaBrake');
  for(const id of [...oceanLights,westBayLamp.id])w.progress.lights[id]='lit';
  assert.match(bearingReadout(w),/绿区.*空格.*复校/);
});

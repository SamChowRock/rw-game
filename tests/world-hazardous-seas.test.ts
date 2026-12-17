import assert from 'node:assert/strict';
import test from 'node:test';
import type { Difficulty } from '../src/game/game.ts';
import { weatherAt } from '../src/game/weather.ts';
import { windSpeed } from '../src/game/wind.ts';
import { bearing, dockRadius, harborReef, portLocation, regions } from '../src/world/atlas.ts';
import { entryInset, headSea, headSeaCost, headSeaDepth, headSeaProgress, unitsPerSupply } from '../src/world/head-seas.ts';
import { hazardousPassageWarning } from '../src/world/hazardous-seas.ts';
import { arrive, depart, fit, goAshore, newWorld } from '../src/world/harbor.ts';
import { placeName } from '../src/world/labels.ts';
import { takePassageSpare } from '../src/world/passage-gear.ts';
import { cancelPassage, confirmPassage, pendingPassage, cast, flash, moor, steer, step } from '../src/world/sailing.ts';
import { braceForPassage, nearbyPassage, stormPassageRisk, stormPassageWarning } from '../src/world/storm-passage.ts';
import { oceanLights, oceanRegions, worldCoverage } from '../src/world/survey.ts';
import { shippingReport } from '../src/world/shipping.ts';
import type { Point, World } from '../src/world/types.ts';
import { openWaterMotion, windAt, windFor } from '../src/world/wind.ts';

function sea(id:string) {
  assert.ok(regions[id],id+' must be a playable sea');
  return regions[id];
}

test('长雷洋 keeps storm-force leeway and dangerous mouths through every forecast',()=>{
  const r=sea('长雷洋');
  for(const difficulty of ['easy','normal','hard'] as const){
    const w=newWorld(difficulty),s=w.ship;
    depart(w);
    s.region=r.id;
    for(const seed of [0,1,39,137,0xffffffff]){
      s.seed=seed;
      for(const time of [0,11999,20000,600000]){
        s.berthMs=time;
        for(const point of [[0,0],[r.width*.49,r.height*.66],[r.width,r.height],...r.exits.map(e=>e.point)] as Point[]){
          const wind=windAt(s,point);
          assert.equal(wind.type,'storm');
          assert.equal(wind.speed,28);
        }
        for(const mouth of r.exits){
          assert.ok(stormPassageRisk(w,mouth)>=25);
          w.progress.lights[mouth.id]='lit';
          assert.ok(stormPassageRisk(w,mouth)>=15);
          delete w.progress.lights[mouth.id];
        }
      }
    }
    s.point=r.exits[0].point;
    assert.match(stormPassageWarning(w),/常年暴雨/);
    const wind=windFor(w);
    assert.ok(Math.abs(openWaterMotion(s,wind,0).speed-7)<1e-8);
  }
});

test('回风海 alternates strong east and west winds with a gradual change of bearing at each boundary',()=>{
  const r=sea('回风海'),w=newWorld('easy'),s=w.ship;
  depart(w);s.region=r.id;
  const angles=[270,90,270,90];
  for(const seed of [1,22,100]){
    s.seed=seed;
    for(const [i,heading] of angles.entries()){
      s.point=[r.width*(i+.5)/4,r.height*.5];
      const wind=windFor(w);
      assert.equal(wind.heading,heading);
      assert.ok(wind.speed===20||wind.speed===28);
      s.heading=0;
      const speed=openWaterMotion(s,wind,wind.cruiseSpeed).speed;
      assert.ok(heading===90?speed>wind.cruiseSpeed:speed<wind.cruiseSpeed);
    }
    for(const edge of [.25,.5,.75]){
      const headingAt=(offset:number)=>windAt(s,[r.width*edge+offset,r.height*.5]).heading;
      assert.equal(headingAt(0)%180,0);
      const degrees=Math.acos(Math.cos((headingAt(1)-headingAt(-1))*Math.PI/180))*180/Math.PI;
      assert.ok(degrees>0&&degrees<30);
    }
  }
});

test('the five ordinary outer waters still draw the usual local forecasts and wind speeds',()=>{
  for(const id of ['雪松海湾','霜桥水道','蓝瓷海','海燕水道','珊瑚泻湖']){
    const r=sea(id),index=Object.keys(regions).indexOf(id)+1;
    for(const difficulty of ['easy','normal','hard'] as const){
      const {ship}=newWorld(difficulty);
      Object.assign(ship,{region:id,berthMs:26000,point:[r.width*.25,r.height*.25]});
      for(let seed=1;seed<=20;seed++){
        ship.seed=seed;
        const wind=windAt(ship,ship.point);
        const type=weatherAt(seed,index,1,difficulty,.25).type;
        assert.equal(wind.type,type);
        assert.equal(wind.speed,windSpeed(seed,index,2,.25,type));
      }
    }
  }
});

test('a hazardous mouth warns before discovery and updates its chart label when the chapter opens',()=>{
  const {progress}=newWorld('easy'),coast=sea('霜桥水道');
  const exit=coast.exits.find(e=>e.to==='裂冰峡')!;
  const sign=coast.places.find(p=>p.id==='航口/'+exit.id)!;
  const blind=placeName(sign,coast,progress);
  assert.match(blind,/险海/);
  assert.match(blind,/补给舱.*60/);
  assert.match(blind,/12/);
  assert.doesNotMatch(blind,/裂冰峡/);
  progress.visited.push(exit.to);
  assert.match(placeName(sign,coast,progress),/裂冰峡.*12/);
  progress.quests['main-frost-bridge']='claimed';
  const cleared=placeName(sign,coast,progress);
  assert.match(cleared,/裂冰峡.*通行/);
  assert.match(cleared,/补给舱.*60/);
  assert.doesNotMatch(cleared,/12/);
});

test('the ice battery fires at 180 units and its four hull damage can be dodged or blocked',()=>{
  const w=newWorld('normal'),s=w.ship,r=sea('裂冰峡');
  const fort=r.places.find(p=>p.kind==='fort')!;
  assert.ok(fit(w,0,'turtle'));depart(w);
  Object.assign(s,{region:r.id,point:[fort.point[0]-181,fort.point[1]],anchorUntil:10000});
  step(w,100);assert.equal(s.enemyId,null);
  s.point=[fort.point[0]-180,fort.point[1]];
  step(w,100);assert.equal(s.contact?.phase,'warning');
  const dodge=structuredClone(w);
  dodge.ship.point=[s.point[0],s.point[1]+13];
  const guarded=structuredClone(w);assert.ok(cast(guarded,0));
  step(w,1700);assert.equal(s.hp,12);
  step(w,100);assert.equal(s.hp,8);
  step(dodge,1800);assert.equal(dodge.ship.hp,12);
  assert.ok(dodge.ship.voyage.evadedShell);
  step(guarded,1800);assert.equal(guarded.ship.hp,12);
  assert.equal(guarded.ship.shield,false);
  assert.equal(guarded.ship.voyage.evadedShell,false);
});

test('黑帆海峡 launches a pair of ships and three fish and a collision sink the lead pirate',()=>{
  const w=newWorld('normal'),s=w.ship,r=sea('黑帆海峡');
  const berth=r.places.find(p=>p.kind==='pirate')!;
  depart(w);Object.assign(s,{region:r.id,point:[berth.point[0]+450,berth.point[1]],anchorUntil:60000});
  step(w,100);assert.equal(s.pirates.length,2);
  s.heading=bearing(s.point,s.pirates[0].position);s.loadout[0]='flyingfish';s.inventory.flyingfish=1;
  assert.ok(cast(w,0));
  for(let hits=1;hits<=3;hits++){
    const record=s.voyage.enemies[berth.id];
    for(let time=0;record.hits[0]<hits&&time<1000;time+=100)step(w,100);
    assert.deepEqual(record.hits,[hits,0]);
    assert.equal(s.pirates.length,2);
  }
  s.point=[...s.pirates[0].position];step(w,100);
  assert.deepEqual(s.voyage.enemies[berth.id].hits,[4,0]);
  assert.equal(s.pirates.length,1);
  assert.equal(s.hp,8);
});

test('浪齿埠只能在用锤鲨清开封港礁后靠港，后来返港沿用已开通的水道',()=>{
  const w=newWorld('normal'),s=w.ship,r=sea('碎浪群礁');
  const quay=r.places.find(p=>p.id==='浪齿埠')!;
  s.inventory.breaker=1;assert.ok(fit(w,0,'breaker'));assert.ok(depart(w));
  Object.assign(s,{region:r.id,point:[...quay.point]});
  assert.equal(arrive(w,quay.id),false);
  assert.equal(s.phase,'sailing');
  const reef=r.places.find(p=>p.name==='封港礁')!;
  s.point=[reef.point[0],reef.point[1]-91];s.heading=Math.PI/2;
  assert.equal(cast(w,0),false);assert.equal(s.inventory.breaker,1);
  s.point=[reef.point[0],reef.point[1]-70];s.heading=Math.PI/2;
  assert.ok(cast(w,0));assert.equal(s.inventory.breaker,0);
  s.point=[...quay.point];assert.ok(arrive(w,quay.id));
  assert.ok(depart(w));s.latch=null;s.point=[...quay.point];
  assert.ok(arrive(w,quay.id));
});

test('帆羽灯要在电鳐蓄能后才能首次点亮，单纯装配和完美时机都不代替蓄能',()=>{
  const w=newWorld('normal'),s=w.ship,r=sea('月牙环礁');
  const lamp=r.places.find(p=>p.kind==='beacon'&&p.id==='帆羽灯')!;
  s.inventory.ray=1;assert.ok(fit(w,0,'ray'));assert.ok(depart(w));
  Object.assign(s,{region:r.id,point:[...lamp.point]});s.voyage.ms=2000;
  assert.equal(flash(w),false);
  assert.equal(w.progress.lights[lamp.id],undefined);
  assert.equal(s.inventory.ray,1);
  assert.ok(cast(w,0));assert.ok(flash(w));
  assert.equal(w.progress.lights[lamp.id],'perfect');
  assert.equal(s.inventory.ray,0);
});

test('关键航段用完的道具可分别在正式港和友岛补领，手上有备件或航段完成时不能再领',()=>{
  const w=newWorld('normal'),s=w.ship;
  const coral=portLocation('珊瑚港');
  assert.ok(depart(w));Object.assign(s,{region:coral.region,point:[...coral.place.point]});
  assert.ok(arrive(w,coral.place.id));
  assert.equal(takePassageSpare(w),false);
  w.progress.quests['main-shoal-marks']='claimed';
  assert.ok(takePassageSpare(w));assert.equal(s.inventory.breaker,1);
  assert.equal(takePassageSpare(w),false);
  s.inventory.breaker=0;w.progress.harborReefCleared=true;
  assert.equal(takePassageSpare(w),false);

  const island=sea('月牙环礁').places.find(p=>p.id==='弦沙岛')!;
  assert.ok(depart(w));Object.assign(s,{region:'月牙环礁',point:[...island.point]});
  w.progress.quests['main-thunder']='claimed';
  assert.ok(moor(w));assert.equal(takePassageSpare(w),false);
  assert.ok(goAshore(w));assert.ok(takePassageSpare(w));assert.equal(s.inventory.ray,1);
  assert.equal(takePassageSpare(w),false);
  s.inventory.ray=0;w.progress.lights['帆羽灯']='perfect';
  assert.equal(takePassageSpare(w),false);
});

for(const [difficulty,remaining] of [['easy',6],['normal',4],['hard',2]] as const){
  test(`a quick sail avoids Black Sail boarding damage on ${difficulty}`,()=>{
    const w=newWorld(difficulty),s=w.ship,r=sea('黑帆海峡');
    const berth=r.places.find(p=>p.kind==='pirate')!;
    assert.ok(fit(w,0,'sailfish'));assert.ok(depart(w));
    Object.assign(s,{region:r.id,point:[berth.point[0]+450,berth.point[1]],anchorUntil:60000});
    step(w,100);assert.equal(s.pirates.length,2);
    const escaping=structuredClone(w);
    steer(escaping,-Math.PI/2);assert.ok(cast(escaping,0));
    for(const p of s.pirates){s.point=[...p.position];step(w,100);}
    assert.equal(s.hp,remaining);
    assert.deepEqual(s.voyage.enemies[berth.id].hits,[1,1]);
    assert.deepEqual(s.pirates.map(p=>p.phase),['chase','chase']);
    step(escaping,13100);
    assert.equal(escaping.ship.hp,12);
    assert.ok(escaping.ship.voyage.escaped);
  });
}

test('each marked reef channel in 碎浪群礁 admits a ship between two damaging shelves',()=>{
  const r=sea('碎浪群礁');
  for(const mouth of r.exits){
    const shelves=r.places.filter(p=>p.id.startsWith(mouth.id)&&p.reef);
    assert.equal(shelves.length,2);
    const [left,right]=shelves.map(p=>p.point);
    const mid:Point=[(left[0]+right[0])/2,(left[1]+right[1])/2];
    const heading=bearing(mid,mouth.point),dx=Math.cos(heading),dy=Math.sin(heading);
    const w=newWorld('normal'),s=w.ship;
    depart(w);Object.assign(s,{region:r.id,seed:1,point:[mid[0]-110*dx,mid[1]-110*dy],heading,helm:heading,speed:30,anchorUntil:20000});
    for(const shelf of shelves){
      const grounded=structuredClone(w);
      grounded.ship.point=[...shelf.point];step(grounded,50);
      assert.equal(grounded.ship.voyage.groundings,1);
      assert.equal(grounded.ship.hp,6);
    }
    step(w,7500);
    assert.equal(s.phase,'sailing');assert.equal(s.hp,12);
    assert.equal(s.voyage.groundings,0);
    assert.ok((s.point[0]-mid[0])*dx+(s.point[1]-mid[1])*dy>110);
  }
});

const approaches=[
  ['霜桥水道','裂冰峡','main-frost-bridge',60],
  ['海燕水道','黑帆海峡','main-swallow',60],
  ['珊瑚泻湖','碎浪群礁','main-shoal-marks',60],
  ['海燕水道','长雷洋','main-storm-signals',90],
  ['月牙环礁','回风海','main-return-lamps',120],
] as const;

test('险海每个入口必须穿过逆浪才能抵港或转往别的海峡，顺浪回头不重复收取顶浪消耗',()=>{
  let entrances=0;
  for(const [,to,,capacity] of approaches){
    const r=sea(to),units=unitsPerSupply(to);
    for(const e of r.exits){
      entrances++;
      for(const p of r.places.filter(place=>place.kind==='port'||place.kind==='island')){
        assert.ok(headSeaProgress(e,p.point)-dockRadius>headSeaDepth,e.id+' → '+p.id);
      }
      for(const f of r.exits.filter(other=>other!==e)){
        assert.ok(headSeaProgress(e,f.point)-f.halfWidth>headSeaDepth,e.id+' → '+f.id);
      }
      const [nx,ny]=e.normal;
      const at=(depth:number,side=0):Point=>[e.point[0]-nx*(entryInset+depth)+ny*side,e.point[1]-ny*(entryInset+depth)-nx*side];
      assert.equal(headSeaCost(e,units,at(0),at(900)),capacity===60?36:capacity===90?60:90);
      assert.equal(headSeaCost(e,units,at(300),at(0)),0);
      assert.equal(headSeaCost(e,units,at(300),at(300,100)),1);
    }
  }
  assert.equal(entrances,11);
});

function approach(w:World,from:string,to:string) {
  const r=sea(from),e=r.exits.find(exit=>exit.to===to);
  assert.ok(e,from+' has a mouth to '+to);
  const [nx,ny]=e.normal,heading=Math.atan2(ny,nx);
  const point:Point=[e.point[0]-.5*nx,e.point[1]-.5*ny];
  // A lit mouth isolates entry damage. Seed 20 clears the first three storm-wave rolls.
  delete w.ship.voyage.velocity; // This fixture starts a fresh approach, facing out of the strait.
  Object.assign(w.ship,{region:from,point,heading,helm:heading,speed:30,seed:20,anchorUntil:60000});
  w.progress.lights[e.id]='lit';
  if(!w.progress.visited.includes(from))w.progress.visited.push(from);
  return e;
}

function prepared(difficulty:Difficulty,hp:number,capacity=120) {
  const w=newWorld(difficulty);
  w.ship.tier=capacity>=90?2:capacity>=60?1:0;
  if(capacity===120)w.progress.blueprints.push('deepHold');
  if(hp===16)w.progress.blueprints.push('bracing');
  w.ship.supplies=capacity;
  depart(w);w.ship.hp=hp;w.ship.shield=true;
  return w;
}

for(const [,to,previousChapter,capacity] of approaches){
  test(to+' 各航口都先暂停，确认后小舱也能真正入海，未确认不结算风浪',()=>{
    const lower=capacity===120?90:capacity===90?60:36;
    for(const {id:from} of Object.values(regions).filter(r=>r.exits.some(e=>e.to===to))){
      for(const difficulty of ['easy','normal','hard'] as const){
        const w=prepared(difficulty,16,lower),s=w.ship;
        w.progress.quests[previousChapter]='claimed';
        const e=approach(w,from,to);
        const before=s.voyage.stormPassages;
        s.cruise=[{region:from,point:e.point},{region:to,point:sea(to).exits.find(a=>a.id===e.id)!.point}];
        step(w,500);
        assert.equal(s.region,from);
        assert.equal(s.phase,'paused');
        assert.equal(s.hp,16);
        assert.equal(s.voyage.stormPassages,before);
        assert.ok(!w.progress.crossings.includes(e.id));
        assert.ok(!w.progress.visited.includes(to));
        assert.equal(w.progress.charts[to],undefined);
        const warning=pendingPassage(w)!;
        assert.match(warning.detail,new RegExp('补给舱.*'+capacity+'.*'+lower));
        assert.match(warning.detail,/逆浪/);
        const frozen=structuredClone(w);
        step(w,10000);
        assert.deepEqual(w,frozen);
        assert.ok(confirmPassage(w));
        assert.equal(s.phase,'sailing');assert.equal(s.region,to);
        assert.equal(s.supplies,lower);
        assert.ok(w.progress.visited.includes(to));
        assert.ok(w.progress.crossings.includes(e.id));
        assert.ok(w.progress.charts[to]);
        assert.equal(pendingPassage(w),undefined);
        assert.equal(confirmPassage(w),false);
        assert.equal(cancelPassage(w),false);
      }
    }
  });
}

test('暂不进入会退出巡航，船留在本侧，可以主动重试，确认后只结算一次无证损伤',()=>{
  const w=prepared('normal',16,36),s=w.ship;
  const e=approach(w,'月牙环礁','回风海');
  step(w,50);
  assert.equal(s.hp,16);
  assert.match(pendingPassage(w)!.detail,/12/);
  assert.ok(cancelPassage(w));
  assert.equal(s.region,'月牙环礁');assert.equal(s.hp,16);
  assert.equal(s.cruise,null);
  assert.ok(!w.progress.crossings.includes(e.id));
  step(w,500);
  assert.equal(s.phase,'sailing');
  assert.equal(confirmPassage(w),false);
  approach(w,'月牙环礁','回风海');step(w,50);
  assert.ok(pendingPassage(w));assert.ok(confirmPassage(w));
  assert.equal(s.region,'回风海');assert.equal(s.hp,4);
  assert.equal(confirmPassage(w),false);assert.equal(s.hp,4);
});

test('两片险海之间折返又取消，仍从原逆浪入口起算',()=>{
  const w=prepared('easy',16,36),s=w.ship;
  w.progress.quests['main-return-lamps']='claimed';
  approach(w,'碎浪群礁','回风海');step(w,50);
  assert.ok(confirmPassage(w));
  assert.equal(headSea(s)?.remaining,headSeaDepth);
  approach(w,'回风海','碎浪群礁');step(w,50);
  assert.ok(cancelPassage(w));
  assert.equal(s.region,'回风海');
  assert.equal(headSea(s)?.remaining,headSeaDepth);
});

test('即使只差最后一片险海，在航口掉头也不算通航',()=>{
  const w=prepared('normal',16,90),{ship:s,progress:p}=w;
  p.visited=oceanRegions.filter(r=>r.id!=='回风海').map(r=>r.id);
  p.quests['main-return-lamps']='claimed';
  for(const lamp of oceanLights)p.lights[lamp]='lit';
  approach(w,'月牙环礁','回风海');step(w,50);assert.ok(confirmPassage(w));
  assert.equal(s.region,'回风海');
  assert.equal(worldCoverage(p).seas,25);
  assert.equal(p.won,false);assert.equal(shippingReport(p).restored,false);
  approach(w,'回风海','月牙环礁');step(w,50);
  assert.equal(s.region,'月牙环礁');assert.equal(p.won,false);
  assert.equal(worldCoverage(p).seas,25);
  p.blueprints.push('deepHold');s.supplies=120;
  approach(w,'月牙环礁','回风海');step(w,50);
  assert.equal(s.region,'回风海');assert.equal(p.won,false);
  steer(w,s.heading);step(w,25000);
  assert.equal(s.phase,'sailing');
  assert.equal(worldCoverage(p).seas,26);assert.ok(p.won);
  assert.ok(shippingReport(p).restored);
});

test('blueprint fittings count even after the voyage has consumed most of the supplies',()=>{
  const w=prepared('easy',12,36),s=w.ship;
  w.progress.blueprints.push('waterRack','dryLocker','deepHold');
  w.progress.quests['main-return-lamps']='claimed';
  approach(w,'月牙环礁','回风海');
  s.supplies=4;
  step(w,50);
  assert.equal(s.region,'回风海');
  assert.equal(s.supplies,4);
});

test('the approaching captain sees a lethal entry warning before crossing and a permit after chapter unlock',()=>{
  const w=prepared('easy',12),s=w.ship;
  const e=approach(w,'霜桥水道','裂冰峡'),[nx,ny]=e.normal;
  s.point=[e.point[0]-199*nx,e.point[1]-199*ny];
  const near=nearbyPassage(w);
  assert.equal(near?.mouth,e);
  assert.match(hazardousPassageWarning(w,e.to),/未测险海.*重炮.*12.*沉没.*第 8 章/);
  s.hp=16;
  assert.doesNotMatch(hazardousPassageWarning(w,e.to),/沉没/);
  w.progress.quests['main-frost-bridge']='claimed';
  assert.match(hazardousPassageWarning(w,e.to),/已获通行许可/);
  assert.doesNotMatch(hazardousPassageWarning(w,e.to),/12/);
  s.point=[e.point[0]-201*nx,e.point[1]-201*ny];
  assert.equal(nearbyPassage(w),undefined);
});

test('小舱也能在入境前压舱，警告暂停期间不消耗时长，确认后才结算浪击',()=>{
  const w=prepared('normal',12,36);
  approach(w,'长雷洋','黑帆海峡');
  w.ship.seed=17;
  w.progress.quests['main-swallow']='claimed';
  assert.ok(braceForPassage(w));
  step(w,8000);
  assert.equal(w.ship.phase,'paused');
  assert.match(pendingPassage(w)!.detail,/巨浪|遇浪/);
  assert.ok(confirmPassage(w));
  assert.equal(w.ship.region,'黑帆海峡');
  assert.equal(w.ship.hp,6);
  assert.equal(w.ship.voyage.stormPassages,1);
  assert.equal(w.ship.voyage.ballastGuard,undefined);
});

test('a departure from 长雷洋 still takes storm-wave damage after permission is granted on easy',()=>{
  const w=prepared('easy',12),s=w.ship;
  w.progress.quests['main-storm-signals']='claimed';
  const e=approach(w,'长雷洋','海燕水道');
  s.seed=17;
  step(w,50);
  assert.equal(s.phase,'lost');assert.equal(s.region,'长雷洋');
  assert.equal(s.voyage.stormPassages,1);
  assert.ok(!w.progress.crossings.includes(e.id));
  assert.match(s.message,/巨浪.*12.*沉没/);
});

test('between two hazardous seas only the destination’s permit controls the entry charge',()=>{
  const w=prepared('normal',16),s=w.ship;
  w.progress.quests['main-shoal-marks']='claimed';
  approach(w,'碎浪群礁','回风海');step(w,50);
  assert.equal(s.region,'回风海');assert.equal(s.hp,4);
  approach(w,'回风海','碎浪群礁');step(w,50);
  assert.equal(s.region,'碎浪群礁');assert.equal(s.hp,4);
  approach(w,'碎浪群礁','回风海');step(w,50);
  assert.equal(s.phase,'lost');assert.equal(s.region,'碎浪群礁');
  assert.match(s.message,/入境.*12.*沉没/);
});

for(const [from,to,previousChapter,capacity] of approaches){
  test(to+' charges twelve hull only on crossing, until its own main chapter is available',()=>{
    for(const difficulty of ['easy','normal','hard'] as const){
      const doomed=prepared(difficulty,12);
      const e=approach(doomed,from,to);
      doomed.progress.quests['main-far']='claimed';
      doomed.progress.quests[previousChapter]='ready';
      step(doomed,50);
      assert.equal(doomed.ship.phase,'lost');
      assert.equal(doomed.ship.region,from);
      assert.equal(doomed.ship.hp,0);
      assert.equal(doomed.ship.shield,true);
      assert.ok(!doomed.progress.crossings.includes(e.id));
      assert.ok(!doomed.progress.visited.includes(to));
      assert.equal(doomed.progress.charts[to],undefined);
      assert.match(doomed.ship.message,/入境.*12.*沉没/);

      const runner=prepared(difficulty,16);
      approach(runner,from,to);
      step(runner,50);
      assert.equal(runner.ship.region,to);
      assert.equal(runner.ship.hp,4);
      assert.equal(runner.ship.shield,true);
      assert.ok(runner.progress.crossings.includes(e.id));
      const resumed=structuredClone(runner);
      step(resumed,250);assert.equal(resumed.ship.hp,4);
      const port=sea(to).places.find(place=>place.kind==='port')!;
      // The quay test starts with any local berth obstacle already cleared.
      if(port.id===harborReef.port)resumed.progress.harborReefCleared=true;
      resumed.ship.point=[...port.point];
      assert.ok(arrive(resumed,port.id));
      assert.ok(depart(resumed));
      step(resumed,100);
      assert.equal(resumed.ship.hp,16);
      approach(resumed,to,from);step(resumed,50);
      assert.equal(resumed.ship.region,from);assert.equal(resumed.ship.hp,16);
      approach(resumed,from,to);step(resumed,50);
      assert.equal(resumed.ship.region,to);assert.equal(resumed.ship.hp,4);

      const cleared=prepared(difficulty,12,capacity);
      cleared.progress.quests[previousChapter]='claimed';
      approach(cleared,from,to);step(cleared,50);
      assert.equal(cleared.ship.region,to);assert.equal(cleared.ship.hp,12);
    }
  });
}

for(const port of ['南帆港','浮标站']){
  test(port+' supplies one replacement plate until the twin-sail platform is repaired',()=>{
    const w=newWorld('normal'),s=w.ship,{region,place}=portLocation(port);
    assert.ok(depart(w));Object.assign(s,{region,point:[...place.point]});
    assert.ok(arrive(w,port));s.inventory.turtle=0;
    assert.equal(takePassageSpare(w),false);
    w.progress.quests['main-first']='claimed';
    assert.ok(takePassageSpare(w));assert.equal(s.inventory.turtle,1);
    assert.equal(takePassageSpare(w),false);
    s.inventory.turtle=0;w.progress.lights['双帆灯']='lit';
    assert.equal(takePassageSpare(w),false);
  });
}

test('逆浪按实际航迹耗粮，同样的余粮和航迹，无论舱容都在同一点耗尽',()=>{
  for(const [from,to,previous,capacity] of approaches){
    const supply=capacity===120?90:capacity===90?60:36;
    const attempts=[supply,capacity].map(hold=>{
      const w=prepared('easy',16,hold),{ship:s,progress:p}=w;
      p.quests[previous]='claimed';
      s.supplies=supply;
      s.loadout[0]='waterBag';s.inventory.waterBag=3;
      approach(w,from,to);step(w,50);
      if(hold<capacity)assert.ok(confirmPassage(w));else assert.equal(pendingPassage(w),undefined);
      assert.equal(s.region,to);
      // Follow the channel west of the ice battery and between the shoals.
      const turn=to==='裂冰峡'?-.29:to==='碎浪群礁'?.13:0;
      steer(w,s.heading+turn);step(w,4000);
      assert.ok(s.supplies>0&&s.supplies<supply-3,to);
      assert.equal(cast(w,0),false);
      assert.equal(s.inventory.waterBag,3);assert.match(s.message,/逆浪/);
      step(w,48000);
      assert.equal(s.phase,'lost',to+' '+s.message);
      assert.equal(s.supplies,0);
      assert.match(s.message,/逆浪.*补给耗尽/);
      const costs=s.voyage.log!.costs!;
      assert.ok(costs.waves>0&&costs.time>0);
      assert.ok(Math.abs(costs.waves+costs.time+costs.off-supply-s.used)<1e-7);
      assert.equal(worldCoverage(p).seas,1);
      return {point:s.point,time:s.voyage.ms};
    });
    assert.deepEqual(attempts[0],attempts[1],to);
  }
});

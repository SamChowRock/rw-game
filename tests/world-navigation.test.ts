import assert from 'node:assert/strict';
import test from 'node:test';
import { distance, dockRadius, harborReef, portLocation, regions } from '../src/world/atlas.ts';
import { depart, fit, newWorld } from '../src/world/harbor.ts';
import { destinationBearing, routeProjection } from '../src/world/labels.ts';
import { supplyProjection } from '../src/world/logbook.ts';
import { cast, confirmPassage, pendingPassage, steer, step } from '../src/world/sailing.ts';
import { toggleFerry } from '../src/world/sea-passengers.ts';
import { abandonRequest, advanceRequests, handleRequest, requestCue } from '../src/world/sea-requests.ts';
import { addMarker, destinationRoute, isMapped, knownRoute, knownRoutePlan, knownRouteSeconds, observe, setDestination } from '../src/world/survey.ts';
import type { Progress } from '../src/world/types.ts';
import { windFor } from '../src/world/wind.ts';

function chart(p:Progress,region:string){
  if(!p.visited.includes(region))p.visited.push(region);
  const r=regions[region];
  observe(p,region,[0,0],Math.hypot(r.width,r.height));
}

function passage(port:string,destination:string,seed=1){
  const w=newWorld('normal'),{progress:p,ship:s}=w;
  const start=portLocation(port),end=portLocation(destination);
  Object.assign(s,{region:start.region,point:[...start.place.point],berth:port,lastPort:port,seed});
  p.tutorial=true;
  p.quests['main-first']='claimed';
  p.ports.push(port);
  chart(p,start.region);
  if(start.region!==end.region){
    chart(p,end.region);
    const exit=regions[start.region].exits.find(e=>e.to===end.region)!;
    p.crossings.push(exit.id);
    p.lights[exit.id]='lit';
  }
  const marker=addMarker(p,end.region,end.place.point)!;
  setDestination(p,marker.id);
  assert.ok(fit(w,0,'cruise'));
  return {w,p,s,marker};
}

test('各海区全测后，本区 81 处灯湾均能从本区港口沿线到达',()=>{
  const {progress:p}=newWorld();
  let count=0;
  for(const r of Object.values(regions)){
    chart(p,r.id);
    const port=r.places.find(site=>site.kind==='port')!;
    for(const lamp of r.places.filter(site=>site.kind==='beacon')){
      const route=knownRoute(p,r.id,port.point,{region:r.id,point:lamp.point});
      assert.ok(route,r.id+' → '+lamp.id);
      assert.ok(route.every(n=>n.region===r.id&&isMapped(p,n.region,n.point)));
      count++;
    }
  }
  assert.equal(count,81);
});

test('41 条海峡逐一单独开放，双向均有已测航路，边界航点不越界',()=>{
  const {progress:p}=newWorld();
  for(const r of Object.values(regions))chart(p,r.id);
  const crossings=new Set<string>();
  let count=0;
  for(const r of Object.values(regions))for(const e of r.exits){
    p.crossings=[e.id];
    const here=r.places.find(site=>site.kind==='port')!;
    const there=regions[e.to].places.find(site=>site.kind==='port')!;
    const route=knownRoute(p,r.id,here.point,{region:e.to,point:there.point});
    assert.ok(route,r.id+' → '+e.id+' → '+e.to);
    assert.ok(route.every(n=>isMapped(p,n.region,n.point)),e.id);
    const across=route.findIndex(n=>n.region===e.to);
    assert.deepEqual(route[across-1].point,e.point,e.id);
    assert.deepEqual(route[across].point,regions[e.to].exits.find(exit=>exit.id===e.id)!.point,e.id);
    crossings.add(e.id);count++;
  }
  assert.equal(crossings.size,41);
  assert.equal(count,82);
});

test('月牙港向西接入月牙灯航道，40 次实航不折返出发港',()=>{
  for(const target of ['采珠港','蚌沙渡'])for(let seed=1;seed<=20;seed++){
    const {w,s}=passage('月牙港',target,seed);
    assert.ok(depart(w));assert.ok(cast(w,0));
    assert.ok(s.cruise?.every(n=>n.region!==s.region||n.point[0]<860),'无需先向东绕行 400 单位');
    step(w,360000);
    assert.notEqual(s.berth,'月牙港',target+' seed '+seed);
    // Other seeds may encounter storms or nets. A clear passage must dock at the marked port.
    if(seed===1)assert.equal(s.berth,target);
  }
});

test('拖带商船时立即更新航时，放弃后恢复，低补给实航结果与预算一致',()=>{
  for(const cancel of [false,true]){
    const {w,p,s,marker}=passage('潮门港','南帆港',39);
    assert.ok(depart(w));
    Object.assign(s,{point:[900,1000],heading:0,speed:30,supplies:4});
    p.lights['北风灯']='lit';p.requestDelay=0;
    advanceRequests(w,50,true);
    const offer=requestCue(w)!;
    assert.equal(offer.kind,'tow');
    s.point=[...offer.point!];
    const free=destinationRoute(p,s)!.seconds!;
    assert.ok(handleRequest(w));
    const tow=destinationRoute(p,s)!.seconds!;
    assert.equal(windFor(w).cruiseSpeed,24);
    assert.ok(Math.abs(tow-free/.8)<1e-8);
    assert.equal(tow,knownRouteSeconds(p,s,marker));
    assert.equal(supplyProjection(w,free).shortage,false);
    assert.equal(supplyProjection(w,tow).shortage,true);
    if(cancel){
      assert.ok(abandonRequest(w));
      assert.equal(destinationRoute(p,s)!.seconds,free);
    }
    assert.ok(cast(w,0));
    step(w,50000);
    if(cancel)assert.equal(s.berth,'南帆港');
    else{
      assert.equal(s.phase,'lost');
      assert.match(s.message,/补给耗尽/);
    }
  }
});

test('弦月渡到长帆渡的巡航会先停外环埠，实航补满后重算下一段',()=>{
  const {w,p,s,marker}=passage('弦月渡','长帆渡');
  const plan=knownRoutePlan(p,s,marker)!;
  assert.deepEqual(plan.legs.map(l=>l.port),['外环埠',undefined]);
  assert.ok(Math.abs(plan.legs[0].seconds-45.148)<.001);
  assert.ok(Math.abs(plan.legs[1].seconds-325)<.001);
  assert.equal(plan.seconds,plan.legs[0].seconds+plan.legs[1].seconds);
  assert.deepEqual(destinationRoute(p,s)!.legs,plan.legs);
  assert.ok(plan.legs.every((leg,i)=>!supplyProjection(w,leg.seconds,i>0).shortage));
  assert.ok(depart(w));assert.ok(cast(w,0));
  step(w,10000);
  const underway=destinationRoute(p,s)!;
  assert.deepEqual(underway.legs,knownRoutePlan(p,s,marker)!.legs);
  assert.ok(underway.legs![0].seconds<plan.legs[0].seconds);
  step(w,350000);
  assert.equal(s.berth,'外环埠');
  assert.equal(s.supplies,36);
  assert.equal(s.cruise,null);
  assert.equal(p.destination,marker.id);
  assert.deepEqual(destinationRoute(p,s)!.legs,[plan.legs[1]]);
});

test('西湾邮埠到风口渡依次经过引航港、潮门港，终点和出发港不重复列入中途停靠',()=>{
  const {p,s,marker}=passage('西湾邮埠','风口渡');
  const plan=knownRoutePlan(p,s,marker)!;
  assert.deepEqual(plan.legs.map(leg=>leg.port),['引航港','潮门港',undefined]);
  assert.equal(plan.legs[0].seconds,90);
  assert.equal(plan.legs[1].seconds,590/30);
  assert.ok(plan.legs[2].seconds>0);
  assert.deepEqual(knownRoutePlan(p,s,s),{seconds:0,legs:[{seconds:0}]});
});

test('救援艇和失去动力的商船只拖到首个中途港，未测通不预估分段',()=>{
  const {w,p,s,marker}=passage('弦月渡','长帆渡');
  const [first,last]=knownRoutePlan(p,s,marker)!.legs;
  assert.ok(depart(w));
  s.voyage.towedSurvivor='月牙环礁/raft/1';
  s.voyage.requests={job:{kind:'tow'}};
  const towing=destinationRoute(p,s)!.legs!;
  assert.ok(Math.abs(towing[0].seconds-first.seconds/(.9*.8))<1e-8);
  assert.deepEqual(towing[1],last);
  assert.deepEqual(knownRoutePlan(p,s,marker)!.legs,towing);
  p.crossings=[];
  assert.equal(knownRoutePlan(p,s,marker),null);
  assert.equal(destinationRoute(p,s)!.legs,null);
});

test('解缆后尚未脱离起点港，回穿码头不预报补给和乘客交接',()=>{
  const {w,p,s,marker}=passage('外环埠','长帆渡',5);
  p.won=true;
  for(const exit of regions[s.region].exits)p.lights[exit.id]='lit';
  toggleFerry(w);
  assert.ok(depart(w));
  steer(w,Math.PI/2);
  step(w,3000);
  assert.equal(s.latch,'外环埠');
  assert.ok(distance(portLocation('外环埠').place.point,s.point)>dockRadius);
  assert.ok(cast(w,0));
  assert.equal(destinationRoute(p,s)!.legs!.length,1);
  assert.equal(knownRoutePlan(p,s,marker)!.legs.length,1);
  assert.ok(routeProjection(w,destinationRoute(p,s)!.legs!).shortage);
  step(w,6000);
  assert.equal(s.aboard,2);
  assert.equal(s.phase,'sailing');
});

test('抵达目标港再解缆时保留标记，原地或稍有漂移都不会启动巡航',()=>{
  const {w,p,s,marker}=passage('潮门港','风口渡');
  assert.ok(depart(w));
  assert.ok(cast(w,0));
  step(w,230000);
  assert.equal(s.berth,'风口渡');
  assert.equal(p.destination,marker.id);
  s.seed=1;
  assert.ok(depart(w));
  const ready=s.readyAt.cruise;
  for(const dt of [0,500]){
    step(w,dt);
    assert.equal(cast(w,0),false);
    assert.equal(s.cruise,null);
    assert.equal(s.readyAt.cruise,ready);
    assert.match(s.message,/已抵达/);
    assert.match(destinationBearing(p,s),/已抵达/);
  }
});

test('舱容不足也可沿已测路线巡航，直到航口才暂停，确认后沿原路线进入',()=>{
  const {w,p,s}=passage('鹰嘴渡','浪齿埠',2);
  p.quests['main-shoal-marks']='claimed';
  assert.ok(depart(w));assert.ok(cast(w,0));
  step(w,160000);
  assert.equal(s.phase,'paused');
  assert.ok(s.cruise);
  assert.match(pendingPassage(w)!.detail,/补给舱.*60.*36/);
  assert.ok(confirmPassage(w));
  assert.equal(s.region,'碎浪群礁');
  assert.ok(s.cruise);
  step(w,80000);
  assert.equal(s.phase,'lost');assert.match(s.message,/逆浪.*补给耗尽/);
});

for(const reef of [false,true])test('巡航至'+(reef?'封港礁':'未开通的浪齿埠')+'在破礁锤有效范围内暂停，清礁后可继续',()=>{
  const {w,p,s,marker}=passage('鹰嘴渡','浪齿埠',2);
  s.tier=1;s.supplies=60;
  if(reef)marker.point=[...harborReef.point];
  p.quests['main-shoal-marks']='claimed';
  p.quests['main-breakers']='active';
  p.lights['浪齿灯']='lit';
  s.inventory.breaker=1;
  assert.ok(fit(w,1,'breaker'));
  assert.ok(depart(w));
  assert.ok(cast(w,0));
  step(w,160000);
  assert.equal(s.phase,'paused');
  assert.equal(s.region,harborReef.region);
  assert.equal(s.cruise,null);
  assert.ok(distance(s.point,harborReef.point)<=harborReef.range);
  assert.equal(s.inventory.breaker,1);
  assert.match(s.message,/封港礁/);
  assert.match(destinationBearing(p,s),/清礁|清开/);
  s.phase=s.resume;
  assert.equal(cast(w,0),false);
  assert.ok(cast(w,1));
  assert.ok(p.harborReefCleared);
  assert.ok(cast(w,0));
  if(!reef){
    step(w,15000);
    assert.equal(s.berth,harborReef.port);
  }
});

test('未测通封港路线时不改走旁线，未带锤到礁前会提示补领',()=>{
  const {w,p,s}=passage('鹰嘴渡','浪齿埠',2);
  s.tier=1;s.supplies=60;
  p.quests['main-shoal-marks']='claimed';
  p.quests['main-breakers']='active';
  p.lights['浪齿灯']='lit';
  p.crossings=[];
  assert.ok(depart(w));
  assert.equal(cast(w,0),false);
  assert.match(s.message,/尚未测通/);
  assert.equal(s.cruise,null);
  p.crossings.push('回声灯');
  assert.ok(cast(w,0));
  step(w,160000);
  assert.equal(s.phase,'paused');
  assert.match(s.message,/封港礁.*补领/);
  assert.ok(!p.harborReefCleared);
});

test('目的地预算含驶入逆浪的沿途消耗，已进入后只估算前方浪段，返航不重复收取',()=>{
  const {w,p,s,marker}=passage('霜桥港','冰缝港');
  const before=knownRoutePlan(p,s,marker)!;
  const budget=routeProjection(w,before.legs);
  assert.ok(budget.shortage);
  assert.match(budget.hud,/逆浪/);
  const r=regions[marker.region],mouth=r.exits.find(e=>e.to===s.region)!;
  Object.assign(s,{region:r.id,point:[mouth.point[0],mouth.point[1]-368],supplies:30});
  s.voyage.headSea=mouth.id;
  const rest=knownRoutePlan(p,s,marker)!;
  assert.ok(rest.legs[0].waveCost!>=18&&rest.legs[0].waveCost!<25);
  const retreat=knownRoutePlan(p,s,{region:r.id,point:mouth.point})!;
  assert.ok((retreat.legs[0].waveCost??0)<4);
});

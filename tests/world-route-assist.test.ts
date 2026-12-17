import assert from 'node:assert/strict';
import test from 'node:test';
import { portLocation, regions } from '../src/world/atlas.ts';
import { depart, newWorld } from '../src/world/harbor.ts';
import { headSea, entryInset } from '../src/world/head-seas.ts';
import { chooseItinerary, chooseDetour } from '../src/world/itineraries.ts';
import { followItinerary, itineraryNavigation } from '../src/world/itinerary-navigation.ts';
import { sailingForecast } from '../src/world/forecast.ts';
import { collectDispatch } from '../src/world/outer-chapters.ts';
import { addMarker, observe, setDestination } from '../src/world/survey.ts';
import { waveSupplyWarning } from '../src/world/hazardous-seas.ts';
import { entryBudget, headSeaGuidance } from '../src/world/wave-budget.ts';
import type { Point } from '../src/world/types.ts';

function fork() {
  const w=newWorld('normal'),{progress:p,ship:s}=w;
  const {region,place}=portLocation('礁南站');
  Object.assign(s,{region,point:[...place.point],berth:place.id,lastPort:place.id});
  p.visited.push(region);
  p.quests['main-south-post']='active';
  p.quests['route-east']='claimed';
  observe(p,region,s.point);
  assert.ok(chooseItinerary(w,'暮色浅滩绕行'));
  return w;
}

test('取件路线须经手动确认才会切换目的地，按位置复用标记，改道切换会停止正在执行的巡航',()=>{
  const w=fork(),{progress:p,ship:s}=w;
  observe(p,s.region,s.point,5000);
  const lamp=(id:string)=>regions[s.region].places.find(place=>place.id===id)!;
  const old=addMarker(p,s.region,lamp('礁门灯').point)!;
  const note=addMarker(p,s.region,lamp('落霞灯').point,'拍照点')!;
  setDestination(p,old.id);
  const before=structuredClone(w);
  assert.equal(itineraryNavigation(w)?.target?.name,'落霞灯');
  assert.deepEqual(w,before);
  assert.ok(followItinerary(w));
  assert.equal(p.destination,note.id);
  assert.equal(p.markers.length,2);
  assert.equal(p.markers[1].label,'拍照点');
  assert.match(sailingForecast(w).passages[0],/^落霞灯/);
  assert.ok(depart(w));
  s.cruise=[note];
  assert.ok(chooseDetour(w,'礁门灯直返'));
  assert.equal(p.destination,note.id);
  assert.ok(s.cruise);
  assert.ok(followItinerary(w));
  assert.equal(p.destination,old.id);
  assert.equal(s.cruise,null);
  assert.match(s.message,/重新.*巡航/);
  assert.ok(chooseDetour(w,null));
  assert.equal(p.destination,old.id);
  assert.equal(itineraryNavigation(w)?.target?.name,'落霞灯');
});

test('取件指引不代替测绘，未测通时保留旧目标，灯亮后可改成航口',()=>{
  const w=fork(),{progress:p,ship:s}=w;
  setDestination(p,addMarker(p,s.region,s.point)!.id);
  const lamp=regions[s.region].places.find(place=>place.id==='落霞灯')!;
  for(const visible of [false,true]){
    if(visible)observe(p,s.region,lamp.point);
    const before=structuredClone(w);
    assert.match(itineraryNavigation(w)!.advice,/未测通/);
    assert.equal(followItinerary(w),false);
    assert.deepEqual(w,before);
  }
  observe(p,s.region,s.point,5000);
  delete p.quests['route-east'];
  assert.match(itineraryNavigation(w)!.advice,/目视/);
  assert.equal(itineraryNavigation(w)?.target?.name,'落霞灯航口');
  p.lights['落霞灯']='lit';
  p.quests['route-east']='claimed';
  assert.ok(followItinerary(w));
  assert.equal(p.markers.at(-1)?.label,'落霞灯航口');
  assert.deepEqual(p.markers.at(-1)?.point,regions[s.region].exits.find(e=>e.id==='落霞灯')!.point);
  assert.equal(p.markers.length,2);
  assert.equal(followItinerary(w),false);
  assert.equal(p.markers.length,2);
});

test('驶入取件港所在海区后，最后一段也需亲自确认，取件时结束指引并保留海图标记',()=>{
  const w=fork(),{progress:p,ship:s}=w;
  const {region,place}=portLocation('红树渡');
  const original=addMarker(p,s.region,s.point)!;
  setDestination(p,original.id);
  depart(w);
  p.visited.push(region);
  const mouth=regions[region].exits.find(e=>e.id==='红树灯')!;
  Object.assign(s,{region,point:[...mouth.point]});
  observe(p,region,s.point);
  assert.match(itineraryNavigation(w)!.advice,/红树渡.*未测通/);
  observe(p,region,s.point,5000);
  assert.equal(itineraryNavigation(w)?.target?.name,'红树渡');
  assert.equal(p.destination,original.id);
  assert.ok(followItinerary(w));
  assert.equal(p.markers.length,2);
  const selected=p.destination;
  Object.assign(s,{phase:'port',point:[...place.point],berth:place.id});
  assert.ok(collectDispatch(w));
  assert.equal(itineraryNavigation(w),undefined);
  assert.equal(p.destination,selected);
  assert.equal(p.markers.length,2);
});

test('常速直穿的估算含基础耗粮，区分必然不足和常速下预计不足',()=>{
  const w=newWorld('normal'),s=w.ship;
  s.supplies=60;
  assert.equal(entryBudget(w,'长雷洋')?.cost,62.4);
  assert.match(waveSupplyWarning(w,'长雷洋'),/余粮不足.*无法穿越/);
  assert.equal(waveSupplyWarning(w,'潮门湾'),'');
  s.supplies=37;
  assert.equal(entryBudget(w,'裂冰峡')?.cost,38.4);
  assert.match(waveSupplyWarning(w,'裂冰峡'),/常速.*差 2 点/);
  assert.doesNotMatch(waveSupplyWarning(w,'裂冰峡'),/无法穿越/);
  s.supplies=39;
  assert.equal(waveSupplyWarning(w,'裂冰峡'),'');
  s.used=.6;
  assert.match(waveSupplyWarning(w,'裂冰峡'),/差 1 点/);
  depart(w);
  s.aboard=1;
  s.voyage.towedSurvivor='1';
  s.voyage.requests={job:{kind:'tow'}};
  assert.ok(Math.abs(entryBudget(w,'裂冰峡')!.cost-(36+720/21.6*.2))<1e-9);
});

function inWaves(){
  const world=newWorld('normal'),s=world.ship;
  depart(world);
  s.region='裂冰峡';
  const mouth=regions[s.region].exits.find(e=>e.id==='裂冰灯')!;
  const [nx,ny]=mouth.normal;
  s.voyage.headSea=mouth.id;
  const point=(progress:number,across:number):Point=>[
    mouth.point[0]-nx*(progress+entryInset)+ny*across,mouth.point[1]-ny*(progress+entryInset)-nx*across];
  const speed=(inward:number,across:number):Point=>[-nx*inward+ny*across,-ny*inward-nx*across];
  const read=(off=false)=>headSeaGuidance(world,headSea(s)!,off);
  return {world,s,point,speed,read};
}

test('按航迹估算出浪余粮，返至航口需算入横漂并预留掉头时间，转身后不再反向劝掉头',()=>{
  const {s,point,speed,read}=inWaves();
  s.point=point(0,0);
  s.voyage.velocity=speed(30,0);
  s.supplies=37;
  assert.equal(read().short,true);
  assert.match(read().text,/当前航迹.*出浪.*差 2 点/);
  assert.match(read().text,/返至航口.*余 37 点/);
  assert.match(read().text,/最迟约 20 秒后掉头/);
  s.supplies=39;
  assert.equal(read().short,false);
  assert.match(read().text,/如需返航/);
  s.supplies=60;
  assert.match(read().text,/预计可穿越/);
  assert.doesNotMatch(read().text,/秒后掉头|立即掉头/);
  s.supplies=39;
  s.voyage.velocity=speed(30,10);
  assert.match(read().text,/出浪.*差 2 点/);
  assert.equal(read().short,true);
  assert.match(read(true).text,/出浪.*差 5 点/);
  s.point=point(300,100);
  s.supplies=12;
  s.voyage.velocity=speed(30,0);
  assert.match(read().text,/无法穿越/);
  assert.match(read().text,/返至航口.*余 10 点/);
  s.supplies=4;
  assert.match(read().text,/立即掉头/);
  s.voyage.turnabout={at:s.voyage.ms,heading:0,speed:30};
  assert.equal(read().returning,true);
  assert.match(read().text,/常速直穿[^\n]*\n.*正在掉头/);
  delete s.voyage.turnabout;
  s.voyage.velocity=speed(-20,0);
  assert.match(read().text,/正往航口/);
  assert.doesNotMatch(read().text,/秒后掉头|立即掉头/);
  s.voyage.velocity=speed(0,0);
  assert.match(read().text,/常速直穿/);
  assert.doesNotMatch(read().text,/Infinity|NaN/);
});

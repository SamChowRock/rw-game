import { regions } from "../src/world/atlas.ts";
import { cruiseHeading, openWaterMotion, windFor } from "../src/world/wind.ts";
import assert from 'node:assert/strict';
import test from 'node:test';
import { newWorld, depart } from '../src/world/harbor.ts';
import { flash, step } from '../src/world/sailing.ts';
import { observe, worldCoverage } from '../src/world/survey.ts';
import type { Point, World } from '../src/world/types.ts';

function sailing(region:string,point:Point) {
  const w=newWorld('normal');
  depart(w);
  w.progress.visited.push(region);
  Object.assign(w.ship,{region,point:[...point],seed:6,anchorUntil:300000});
  return w;
}
function pass(w:World,point:Point) {
  w.ship.point=[...point];
  step(w,50);
}
function outward(w:World,angle:number) {
  Object.assign(w.ship,{heading:angle,helm:angle,speed:18});
}

test('lighting the homeward beacon opens the red-pile crossing at a second mouth on both shores',()=>{
  const w=sailing('断桅群礁',[9653,849]),s=w.ship;
  s.voyage.ms=2000;s.aboard=1;
  assert.ok(flash(w));
  assert.equal(s.voyage.delivered,1);
  assert.equal(w.progress.charts['断桅群礁']?.places.includes('红桩潮门')??false,false);
  s.point=[9819,750];outward(w,0);step(w,200);
  assert.equal(s.region,'远星洋');
  assert.ok(Math.abs(s.point[1]-1950)<1);
  assert.ok(w.progress.charts['断桅群礁'].places.includes('红桩潮门'));
  assert.ok(w.progress.charts['远星洋'].places.includes('红桩潮门'));
  outward(w,Math.PI);step(w,1000);
  assert.equal(s.region,'断桅群礁');
  assert.ok(Math.abs(s.point[1]-750)<1);
  assert.deepEqual(w.progress.crossings,['归帆灯']);
  assert.equal(worldCoverage(w.progress).lights,1);
});

test('the red piles hold the boat afloat on a closed tide; the ordinary mouth stays open',()=>{
  const w=sailing('远星洋',[1,1950]),s=w.ship;
  w.progress.lights['归帆灯']='lit';s.voyage.ms=10000;outward(w,Math.PI);
  step(w,1500);
  assert.deepEqual([s.region,s.phase,s.hp],['远星洋','sailing',12]);
  const main=structuredClone(w);main.ship.point=[1,2300];step(main,200);
  assert.equal(main.ship.region,'断桅群礁');
  assert.ok(!main.progress.charts['断桅群礁'].places.includes('红桩潮门'));
  step(w,5000);
  assert.equal(s.region,'断桅群礁');
});

test('a star fix needs both local bearings and a visit to the water boat; signaling fills at most eight once per voyage',()=>{
  const w=sailing('远星洋',[2033,352]),s=w.ship;
  const known=()=>w.progress.charts['远星洋'].places;
  w.progress.lights['望星灯']='lit';s.supplies=12;
  observe(w.progress,s.region,s.point,450);
  assert.ok(!known().includes('守望水船'));
  assert.equal(flash(w),false);
  pass(w,[2095,235]);pass(w,[2033,352]);
  assert.equal(flash(w),false);
  pass(w,[1977,256]);pass(w,[2033,352]);
  assert.ok(known().includes('守望水船'));
  assert.ok(flash(w));assert.equal(s.supplies,20);
  assert.equal(flash(w),false);assert.equal(s.supplies,20);
  s.region='鲸脊海沟';w.progress.visited.push(s.region);
  pass(w,[9015,1305]);pass(w,[8994,1423]);pass(w,[8898,1367]);
  assert.equal(flash(w),false);assert.equal(s.supplies,20);
});

test('a dark moon beacon leaves the water still; its lit current carries the boat around the bend only inside the ribbon',()=>{
  const dark=sailing('月牙环礁',[975,359]),w=structuredClone(dark);
  w.progress.lights['月轮灯']='perfect';
  step(dark,1200);step(w,1200);
  assert.deepEqual(dark.ship.point,[975,359]);
  assert.ok(w.ship.point[0]>980&&w.ship.point[1]>364);
  assert.ok(w.progress.charts['月牙环礁'].places.includes('月弧流'));
  w.ship.point=[1100,300];
  step(w,1200);assert.deepEqual(w.ship.point,[1100,300]);
  w.ship.phase='paused';w.ship.point=[975,359];
  step(w,1200);assert.deepEqual(w.ship.point,[975,359]);
});

test('the dark red shore and an unlit star station cannot be used or discovered by remote survey',()=>{
  const dark=sailing('断桅群礁',[9819,750]);
  outward(dark,0);step(dark,200);
  assert.equal(dark.ship.region,'断桅群礁');
  assert.ok(!dark.progress.crossings.includes('归帆灯'));
  const w=sailing('远星洋',[2033,352]);
  for(const pt of [[2095,235],[1977,256],[2033,352]] as Point[])pass(w,pt);
  observe(w.progress,'远星洋',w.ship.point,400);
  assert.ok(!w.progress.charts['远星洋'].places.includes('单闪星标'));
  assert.ok(!w.progress.charts['远星洋'].places.includes('守望水船'));
  assert.equal(flash(w),false);
});

test('one bearing from each shore cannot locate a water boat, and a full hold keeps the offer available',()=>{
  const w=sailing('远星洋',[2095,235]),s=w.ship;
  w.progress.lights['望星灯']='perfect';
  pass(w,[2095,235]);
  s.region='鲸脊海沟';w.progress.visited.push(s.region);
  pass(w,[8994,1423]);pass(w,[8898,1367]);
  assert.equal(flash(w),false);
  pass(w,[9015,1305]);pass(w,[8898,1367]);
  assert.equal(flash(w),false);assert.equal(s.supplies,36);
  s.supplies=34;
  assert.ok(flash(w));assert.equal(s.supplies,36);
});

test('following the marked moon stream uses ordinary lane rations even where the original fairway is far away',()=>{
  const lit=sailing('月牙环礁',[975,359]),dark=structuredClone(lit);
  lit.progress.lights['月轮灯']='lit';
  step(lit,1000);step(dark,1000);
  assert.ok(Math.abs(dark.ship.used-.2)<1e-8);
  assert.ok(Math.abs(lit.ship.used-.1)<1e-8);
});

test('a second strait answers on either shore, with benefits only along the connected trunks',()=>{
  const w=sailing('浮标群岛',[0,0]),s=w.ship;
  const lamp=regions[s.region].places.find(p=>p.kind==='beacon'&&p.id==='双帆灯')!;
  s.point=lamp.point;s.voyage.ms=2000;
  w.progress.lights['北风灯']='lit';
  assert.ok(flash(w));assert.match(s.message,/北风灯回闪/);
  assert.equal(windFor(w).linked,false);
  s.region='潮门湾';s.point=[1000,600];
  assert.equal(windFor(structuredClone(w)).linked,true);
  s.point=[1046,600];assert.equal(windFor(w).linked,false);
  s.point=[1045,600];assert.equal(windFor(w).linked,true);
  s.point=[440,1000];assert.equal(windFor(w).linked,false);
  s.region='浮标群岛';s.point=[1200,1000];
  assert.equal(windFor(w).linked,false);
  w.progress.lights['晚潮灯']='perfect';
  assert.equal(windFor(w).linked,true);
});

test('linked lights assist full sail in following, beam and head winds, including automatic steering',()=>{
  const w=sailing('潮门湾',[1000,600]),s=w.ship;
  Object.assign(w.progress.lights,{'北风灯':'lit','双帆灯':'lit'});
  s.anchorUntil=0;s.heading=0;
  const calm={...windFor(w),type:'clear' as const,bearing:0};
  const drive=calm.cruiseSpeed;
  const near=(actual:number,expected:number)=>assert.ok(Math.abs(actual-expected)<.001,`${actual} vs ${expected}`);
  near(openWaterMotion(s,calm,drive).speed,(drive+.2)*1.2);
  near(openWaterMotion(s,calm,0).speed,2);
  const storm={...calm,type:'storm' as const,bearing:Math.PI};
  near(openWaterMotion(s,storm,drive).speed,drive-9.5*.75);
  storm.bearing=Math.PI/2;
  near(openWaterMotion(s,storm,drive).velocity[1],5);
  near(openWaterMotion(s,storm,0).velocity[1],7.5);
  s.heading=cruiseHeading(s,storm,0);
  near(openWaterMotion(s,storm,drive).velocity[1],0);
});

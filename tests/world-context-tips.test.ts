import test from 'node:test';
import assert from 'node:assert/strict';
import { regions } from '../src/world/atlas.ts';
import { contextTip } from '../src/world/context-tips.ts';
import { newWorld } from '../src/world/harbor.ts';

test('首港装配后未领首章时持续指向当前能点的入口，接单后撤下',()=>{
  const w=newWorld('normal'),p=w.progress;
  const tip=(stationOpen:boolean,overview=true)=>contextTip(w,{stationOpen,overview},()=>false);
  assert.equal(tip(true),undefined);
  delete p.pilotIntroPending;
  p.pilotLessons!.outfit=true;
  assert.equal(tip(true)?.target,'quest-action');
  assert.match(tip(true)!.speech,/领取.*湾口试航/);
  assert.equal(tip(true,false)?.target,'station-overview');
  assert.equal(tip(false)?.target,'quest-track');
  assert.match(tip(false)!.speech,/打开任务/);
  p.quests['main-first']='active';
  assert.equal(tip(true),undefined);
  assert.equal(tip(false),undefined);
});

test('off-course advice directs the ship back toward the nearest route from either side',()=>{
  const w=newWorld('normal');
  w.ship.phase='sailing';
  const underway={stationOpen:false,offCourse:true};
  w.ship.point=[240,900];
  assert.match(contextTip(w,underway,()=>true)!.speech,/朝北方掌舵/);
  w.ship.point=[250,60];
  assert.match(contextTip(w,underway,()=>true)!.speech,/朝南方掌舵/);
  assert.equal(contextTip(w,underway,id=>id!=='off-course'),undefined);
  assert.equal(contextTip(w,{...underway,stationOpen:true},()=>true),undefined);
});

test('friendly island guidance follows the berth, landing and service controls in order',()=>{
  const w=newWorld('normal');
  const island=regions['潮门湾'].places.find(place=>place.id==='青帆集')!;
  const near={island,stationOpen:false};
  w.ship.phase='sailing';
  assert.equal(contextTip(w,near,()=>true)?.target,'moor');
  w.ship.phase='moored';
  assert.equal(contextTip(w,near,()=>true)?.target,'land');
  w.ship.phase='ashore';
  assert.equal(contextTip(w,near,()=>true)?.target,'station-toggle');
  assert.equal(contextTip(w,{...near,stationOpen:true},()=>true)?.target,'station-services');
  w.progress.pilotLessons!['island-services']=true;
  w.ship.phase='moored';
  assert.equal(contextTip(w,near,()=>true),undefined);
  w.ship.phase='sailing';
  assert.equal(contextTip(w,near,()=>true),undefined);
});

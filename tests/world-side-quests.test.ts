import assert from 'node:assert/strict';
import test from 'node:test';
import { portLocation, regions } from '../src/world/atlas.ts';
import { arrive, board, castOff, depart, fit, goAshore, handoverAtIsland, mail, newWorld, recover, signal } from '../src/world/harbor.ts';
import { acceptQuest, claimQuest, questJournal } from '../src/world/quests.ts';
import { flash, moor, rescue, steer, step } from '../src/world/sailing.ts';
import { observe } from '../src/world/survey.ts';
import type { Point, World } from '../src/world/types.ts';

function getUnderway(w:World) {
  if(w.ship.phase==='port')assert.ok(depart(w));
  if(w.ship.phase==='ashore')assert.ok(board(w));
  if(w.ship.phase==='moored')assert.ok(castOff(w));
  assert.equal(w.ship.phase,'sailing');
}
// Start each short action at its real chart coordinates and use the normal landing and sailing commands.
function approach(w:World,region:string,point:Point) {
  getUnderway(w);
  Object.assign(w.ship,{region,point:[...point],latch:null});
  if(!w.progress.visited.includes(region))w.progress.visited.push(region);
  observe(w.progress,region,point);
}
function visitIsland(w:World,island:string) {
  const region=Object.values(regions).find(r=>r.places.some(p=>p.kind==='island'&&p.id===island))!;
  const place=region.places.find(p=>p.id===island)!;
  approach(w,region.id,place.point);
  assert.ok(moor(w));assert.ok(goAshore(w));
}
function enterPort(w:World,id:string) {
  const {region,place}=portLocation(id);
  approach(w,region,place.point);
  assert.ok(arrive(w,id));
}
function surveyExit(w:World,region:string,id:string) {
  const exit=regions[region].exits.find(e=>e.id===id)!;
  const [nx,ny]=exit.normal;
  approach(w,region,[exit.point[0]-100*nx,exit.point[1]-100*ny]);
}
function hint(w:World,id:string) {
  const entry=questJournal(w).find(row=>row.id===id);
  assert.ok(entry);return entry.hint;
}
function pickUp(w:World,count:number) {
  const r=regions[w.ship.region];
  const rafts=r.places.filter(p=>p.kind==='raft'&&!w.progress.rescued.includes(p.id)).slice(0,count);
  assert.equal(rafts.length,count);
  for(const raft of rafts){
    approach(w,r.id,raft.point);
    assert.ok(rescue(w));
  }
}
function crossStrait(w:World,region:string,id:string) {
  const exit=regions[region].exits.find(e=>e.id===id)!;
  const [nx,ny]=exit.normal;
  approach(w,region,[exit.point[0]-nx,exit.point[1]-ny]);
  delete w.ship.voyage.velocity;
  w.ship.heading=Math.atan2(ny,nx);w.ship.speed=18;w.ship.seed=1;
  steer(w,w.ship.heading);step(w,200);
  assert.equal(w.ship.region,exit.to);
}

test('only a newly signed letter at Qingfan advances its order',()=>{
  const w=newWorld('normal'),id='side-qingfan';
  visitIsland(w,'青帆集');
  assert.ok(mail(w,'market'));assert.equal(w.progress.quests[id],undefined);
  assert.ok(acceptQuest(w,id));assert.match(hint(w,id),/先靠正式港再出航/);
  assert.equal(mail(w,'market'),false);assert.equal(w.progress.quests[id],'active');
  visitIsland(w,'双桅埠');
  assert.ok(mail(w,'market'));assert.equal(w.progress.quests[id],'active');
  enterPort(w,'潮门港');visitIsland(w,'青帆集');
  assert.doesNotMatch(hint(w,id),/先靠正式港再出航/);
  assert.equal(mail(w,'yard'),false);assert.equal(w.progress.quests[id],'active');
  assert.ok(mail(w,'market'));assert.equal(w.progress.quests[id],'ready');
  assert.equal(w.ship.coins,9);assert.equal(w.ship.inventory.sailfish,2);
  assert.ok(claimQuest(w,id));assert.equal(w.ship.coins,11);assert.equal(w.ship.inventory.sailfish,3);
  enterPort(w,'潮门港');visitIsland(w,'青帆集');assert.ok(mail(w,'market'));
  assert.equal(w.progress.quests[id],'claimed');assert.equal(claimQuest(w,id),false);
});

test('Shanmu needs an actual island handover with at least one passenger',()=>{
  const w=newWorld('normal'),id='side-shanmu';
  const starterPlates=w.ship.inventory.turtle;
  visitIsland(w,'杉木坞');pickUp(w,1);visitIsland(w,'杉木坞');
  assert.ok(handoverAtIsland(w));assert.equal(w.progress.quests[id],undefined);
  assert.ok(acceptQuest(w,id));
  assert.equal(handoverAtIsland(w),false);assert.equal(w.progress.quests[id],'active');
  pickUp(w,1);
  const r=regions['北汊水道'],lamp=r.places.find(p=>p.kind==='beacon')!;
  approach(w,r.id,lamp.point);w.ship.voyage.ms=2000;
  assert.ok(flash(w));assert.equal(w.progress.quests[id],'active');
  pickUp(w,1);visitIsland(w,'青帆集');
  assert.ok(handoverAtIsland(w));assert.equal(w.progress.quests[id],'active');
  pickUp(w,1);visitIsland(w,'杉木坞');
  assert.ok(handoverAtIsland(w));assert.equal(w.progress.quests[id],'ready');
  assert.equal(w.ship.coins,4);assert.equal(w.ship.inventory.turtle,starterPlates);
  assert.equal(fit(w,0,'patchHull'),false);
  assert.ok(claimQuest(w,id));assert.equal(w.ship.coins,6);assert.equal(w.ship.inventory.turtle,starterPlates+1);
  assert.ok(fit(w,0,'patchHull'));
});

test('the Bailu signal order completes only on the last correct beat to a surveyed local exit',()=>{
  const w=newWorld('normal'),id='side-bailu',exit='晚潮灯';
  visitIsland(w,'白鹭灯屿');
  assert.ok(acceptQuest(w,id));
  assert.equal(signal(w,'短',exit),false);assert.equal(w.progress.quests[id],'active');
  surveyExit(w,'潮门湾','北风灯');assert.match(hint(w,id),/先.*浮标群岛.*航口/);
  surveyExit(w,'浮标群岛',exit);visitIsland(w,'白鹭灯屿');
  assert.doesNotMatch(hint(w,id),/先.*浮标群岛.*航口/);
  assert.equal(signal(w,'短','月轮灯'),false);
  assert.ok(signal(w,'短',exit));assert.ok(signal(w,'短',exit));
  assert.equal(w.progress.quests[id],'active');assert.equal(w.ship.voyage.islandWork['白鹭灯屿'].signals,0);
  assert.ok(signal(w,'短',exit));assert.ok(signal(w,'长',exit));
  assert.equal(w.progress.quests[id],'active');
  assert.ok(signal(w,'短',exit));assert.equal(w.progress.quests[id],'ready');
  assert.equal(w.ship.coins,0);assert.equal(w.ship.inventory.ray,0);
  assert.ok(claimQuest(w,id));assert.equal(w.ship.coins,3);assert.equal(w.ship.inventory.ray,1);
});

test('a reply received at Bailu before accepting its order calls for a fresh voyage',()=>{
  const w=newWorld('normal'),id='side-bailu',exit='晚潮灯';
  surveyExit(w,'浮标群岛',exit);visitIsland(w,'白鹭灯屿');
  for(const beat of ['短','长','短'] as const)assert.ok(signal(w,beat,exit));
  assert.equal(w.progress.quests[id],undefined);
  assert.ok(acceptQuest(w,id));assert.match(hint(w,id),/先靠正式港再出航/);
  assert.equal(signal(w,'短',exit),false);assert.equal(w.progress.quests[id],'active');
  enterPort(w,'浮标站');visitIsland(w,'白鹭灯屿');
  assert.doesNotMatch(hint(w,id),/先靠正式港再出航/);
  for(const beat of ['短','长','短'] as const)assert.ok(signal(w,beat,exit));
  assert.equal(w.progress.quests[id],'ready');
});

test('Shuangwei needs two people handed over together at its own quay',()=>{
  const w=newWorld('normal'),id='side-shuangwei';
  visitIsland(w,'双桅埠');pickUp(w,2);visitIsland(w,'双桅埠');
  assert.ok(handoverAtIsland(w));assert.equal(w.progress.quests[id],undefined);
  assert.ok(acceptQuest(w,id));
  for(let i=0;i<2;i++){
    pickUp(w,1);visitIsland(w,'双桅埠');assert.ok(handoverAtIsland(w));
    assert.equal(w.progress.quests[id],'active');
  }
  pickUp(w,2);visitIsland(w,'杉木坞');
  assert.ok(acceptQuest(w,'side-shanmu'));
  assert.ok(handoverAtIsland(w));assert.equal(w.progress.quests[id],'active');
  assert.equal(w.progress.quests['side-shanmu'],'ready');
  pickUp(w,2);visitIsland(w,'双桅埠');
  assert.ok(handoverAtIsland(w));assert.equal(w.progress.quests[id],'ready');
  assert.equal(w.ship.coins,8);assert.equal(w.ship.inventory.dolphin,0);
  assert.equal(fit(w,0,'rescueBoat'),false);
  assert.ok(claimQuest(w,id));assert.equal(w.ship.coins,12);assert.equal(w.ship.inventory.dolphin,1);
  assert.ok(fit(w,0,'rescueBoat'));
});

for(const [id,island,target,other,coins,item] of [
  ['side-tongding','铜钉岛','钟楼港','铜铃渡',3,'breaker'],
  ['side-lansheng','缆绳岛','避礁埠','旧桅港',4,'windlass'],
] as const) {
  test(island+' delivers its cargo only by sailing into '+target,()=>{
    const w=newWorld('normal');enterPort(w,target);
    assert.equal(w.progress.quests[id],undefined);
    visitIsland(w,island);assert.ok(acceptQuest(w,id));
    assert.equal(arrive(w,target),false);assert.equal(w.progress.quests[id],'active');
    getUnderway(w);
    assert.equal(arrive(w,target),false);assert.equal(w.progress.quests[id],'active');
    const {region,place}=portLocation(target);
    approach(w,region,place.point);w.ship.supplies=0;
    assert.equal(arrive(w,target),false);assert.equal(w.ship.phase,'lost');
    assert.ok(recover(w));assert.equal(w.ship.berth,target);assert.equal(w.progress.quests[id],'active');
    enterPort(w,other);assert.equal(w.progress.quests[id],'active');
    approach(w,region,place.point);step(w,10);
    assert.equal(w.ship.berth,target);assert.equal(w.progress.quests[id],'ready');
    assert.equal(w.ship.coins,0);assert.equal(w.ship.inventory[item],0);assert.equal(claimQuest(w,id),false);
    visitIsland(w,island);assert.ok(claimQuest(w,id));
    assert.equal(w.ship.coins,coins);assert.equal(w.ship.inventory[item],1);
  });
}

for(const side of ['月牙环礁','远星洋']){
  test('Xiansha registers a new Moon Wheel crossing from '+side,()=>{
    const w=newWorld('normal'),id='side-xiansha';
    crossStrait(w,'远星洋','月轮灯');assert.equal(w.progress.quests[id],undefined);
    enterPort(w,'外环埠');
    visitIsland(w,'弦沙岛');assert.ok(acceptQuest(w,id));
    crossStrait(w,'月牙环礁','月牙灯');assert.equal(w.progress.quests[id],'active');
    const lamp=regions[side].places.find(p=>p.kind==='beacon'&&p.id==='月轮灯')!;
    approach(w,side,lamp.point);w.ship.voyage.ms=2000;
    if(side==='月牙环礁')assert.ok(flash(w));
    else assert.equal(w.progress.lights['月轮灯'],undefined);
    assert.equal(w.progress.quests[id],'active');
    crossStrait(w,side,'月轮灯');assert.equal(w.progress.quests[id],'ready');
    assert.equal(w.ship.coins,0);assert.equal(w.ship.inventory.sailfish,2);
    assert.equal(claimQuest(w,id),false);visitIsland(w,'弦沙岛');assert.ok(claimQuest(w,id));
    assert.equal(w.ship.coins,5);assert.equal(w.ship.inventory.sailfish,3);
  });
}

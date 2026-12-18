import test from 'node:test';
import assert from 'node:assert/strict';
import { loadWorld,saveWorld,hasCheckpoint,loadCheckpoint,saveCheckpoint,resetWorld,stageWorldOnExit,exportWorld,previewWorld,importWorld,saveClock } from '../src/world/storage.ts';
import { arrive, board, castOff, depart, goAshore, handoverAtIsland, lose, mail, newWorld, recover, startGame, upgrade } from '../src/world/harbor.ts';
import { setDestination } from '../src/world/survey.ts';
import { cruisingSpeed } from '../src/world/ship-upgrades.ts';
import { islandCheckpoint, newLogbook } from '../src/game/save.ts';
import { outposts } from '../src/game/factions.ts';
import { portLocation, regions, village } from '../src/world/atlas.ts';
import { usePassageFind, type PassageEvent } from '../src/world/passage-events.ts';
import { lampWaterCue } from '../src/world/lighthouse.ts';
import { acceptQuest, claimQuest } from '../src/world/quests.ts';
import { cast, flash, moor, nearbyRaft, rescue, steer, step } from '../src/world/sailing.ts';
import type {World} from '../src/world/types.ts';

const auto='fog-harbor-world-v1',manual='fog-harbor-world-island-v1';
function memory():Storage {
  const entries=new Map<string,string>();
  return {get length(){return entries.size;},key:i=>[...entries.keys()][i]??null,clear:()=>entries.clear(),
    removeItem:k=>{entries.delete(k);},getItem:k=>entries.get(k)??null,setItem:(k,v)=>{entries.set(k,v);}};
}
function ashore(w:World) {
  const port=regions['潮门湾'].places.find(p=>p.id==='青帆集')!;
  Object.assign(w.ship,{region:'潮门湾',phase:'ashore',berth:port.id,point:[...port.point]});
}

test('存档文件带走友岛进度与计时，导入后独立于原来的时钟、备份和旧窗口',()=>{
  const from=memory(),source=loadWorld(from);
  startGame(source,'hard');ashore(source);source.ship.coins=29;
  assert.ok(saveWorld(from,source));
  source.progress.playtime!.totalMs=54000;
  assert.ok(saveClock(from,source));
  const file=exportWorld(loadWorld(from))!;
  const preview=previewWorld(file)!;
  assert.equal(preview.ship.berth,'青帆集');
  assert.equal(preview.ship.difficulty,'hard');
  assert.equal(preview.progress.playtime!.totalMs,54000);

  // A player can re-import their own older file after spending more time on the island.
  assert.ok(saveCheckpoint(from,source));
  source.progress.playtime!.totalMs=90000;
  assert.ok(saveClock(from,source));
  const imported=importWorld(from,source,file)!;
  assert.notEqual(imported.id,source.id);
  assert.equal(hasCheckpoint(from,imported),false);
  assert.equal(from.getItem('fog-harbor-world-backup-v1'),from.getItem(auto));
  assert.equal(saveWorld(from,source),false);
  assert.equal(loadWorld(from).progress.playtime!.totalMs,54000);
  imported.ship.coins++;
  assert.ok(saveWorld(from,imported));
  assert.equal(loadWorld(from).ship.coins,30);
  const to=memory();
  assert.ok(importWorld(to,loadWorld(to),file));
  assert.equal(loadWorld(to).ship.coins,29);
});

test('无效、未开始及海上航程不能覆盖存档，多窗口冲突或写入失败保留原档',()=>{
  const store=memory(),current=loadWorld(store),other=loadWorld(store);
  assert.equal(exportWorld(current),null);
  const offshore=newWorld('easy');
  depart(offshore);
  assert.equal(exportWorld(offshore),null);
  const before=store.getItem(auto);
  for(const bad of ['{','{}',JSON.stringify(current),JSON.stringify(offshore),JSON.stringify({...newWorld('hard'),version:2})]){
    assert.equal(previewWorld(bad),null);
    assert.equal(importWorld(store,current,bad),null);
    assert.equal(store.getItem(auto),before);
  }
  const file=exportWorld(newWorld('hard'))!;
  startGame(other,'normal');
  assert.ok(saveWorld(store,other));
  const saved=store.getItem(auto);
  assert.equal(importWorld(store,current,file),null);
  assert.equal(store.getItem(auto),saved);
  store.setItem=()=>{throw Error('full');};
  assert.equal(importWorld(store,other,file),null);
  assert.equal(store.getItem(auto),saved);
});

test('导入前拒绝嵌套异常、伪造字段和越界船位，不改本地存档与备份',()=>{
  const store=memory(),current=loadWorld(store),w=newWorld('easy');
  const before=store.getItem(auto);
  const nested=JSON.parse('['.repeat(100)+'0'+']'.repeat(100));
  for(const ship of [
    {...w.ship,region:[w.ship.region]},
    {...w.ship,point:[Number.MAX_SAFE_INTEGER,0]},
    {...w.ship,loadout:[['turtle'],null]},
    {...w.ship,voyage:{...w.ship.voyage,extra:nested}},
    {...w.ship,inventory:{...w.ship.inventory,['__proto__']:{coins:99}}},
    {...w.ship,voyage:{...w.ship.voyage,constructor:{prototype:{value:1}}}},
  ]){
    const file=JSON.stringify({...w,ship});
    assert.equal(previewWorld(file),null);
    assert.equal(importWorld(store,current,file),null);
    assert.equal(store.getItem(auto),before);
    assert.equal(store.getItem('fog-harbor-world-backup-v1'),before);
  }
});

test('首港实操能续接缺少教学记录的存档，忽略无效或已完成的步骤',()=>{
  const store=memory(),w=newWorld('normal');
  w.progress.pilotIntroPending='outfit';
  delete w.progress.pilotLessons;
  store.setItem(auto,JSON.stringify(w));
  const resumed=loadWorld(store);
  assert.equal(resumed.progress.pilotIntroPending,'outfit');
  assert.deepEqual(resumed.progress.pilotLessons,{});
  w.progress.pilotLessons={outfit:true};
  store.setItem(auto,JSON.stringify(w));
  assert.equal(loadWorld(store).progress.pilotIntroPending,undefined);
  Object.assign(w.progress,{pilotLessons:{},pilotIntroPending:'unknown'});
  store.setItem(auto,JSON.stringify(w));
  assert.equal(loadWorld(store).progress.pilotIntroPending,undefined);
});

test('补漏上限随船保存，无效设置按默认值处理且不损坏原档',()=>{
  const store=memory(),w=newWorld('normal');
  for(const limit of [2,4,0,5,-1,1.2,'2',null]){
    Object.assign(w.ship,{patchLimit:limit});
    store.setItem(auto,JSON.stringify(w));
    const saved=loadWorld(store);
    assert.equal(saved.id,w.id);
    assert.equal(saved.ship.patchLimit,limit===2||limit===4?limit:undefined);
  }
});

test('island saves resume both pirate ships and preserve single-ship voyages from older saves',()=>{
  const store=memory(),w=loadWorld(store),s=w.ship;
  assert.ok(startGame(w,'normal'));assert.ok(depart(w));
  const r=regions['浮标群岛'],berth=r.places.find(p=>p.kind==='pirate')!,island=r.places.find(p=>p.kind==='island')!;
  Object.assign(s,{region:r.id,point:[island.point[0],island.point[1]-40],anchorUntil:60000});
  step(w,200);
  const flanker=s.pirates[1];
  s.net={at:s.voyage.ms,point:[...flanker.position]};
  step(w,100);
  const [lead,caught]=s.pirates;
  assert.equal(lead.snaredUntil,0);
  assert.ok(caught.snaredUntil>s.voyage.ms);
  assert.ok(moor(w));assert.ok(goAshore(w));
  assert.ok(saveWorld(store,w));
  const loaded=loadWorld(store);
  assert.deepEqual(loaded.ship.pirates,[lead,caught]);
  assert.ok(board(loaded));assert.ok(castOff(loaded));
  step(loaded,100);
  assert.deepEqual(loaded.ship.pirates[1].position,caught.position);
  assert.notDeepEqual(loaded.ship.pirates[0].position,lead.position);

  const legacy=JSON.parse(store.getItem(auto)!);
  delete legacy.ship.pirates;
  const {phase,position,target,since}=caught;
  legacy.ship.contact={phase,position,target,since};
  legacy.ship.snaredUntil=caught.snaredUntil;
  delete legacy.ship.voyage.enemies[berth.id].maxHp;
  legacy.ship.voyage.enemies[berth.id].hits=1;
  store.setItem(auto,JSON.stringify(legacy));
  const old=loadWorld(store);
  assert.equal(old.ship.phase,'ashore');
  assert.deepEqual(old.ship.pirates,[{...caught,patrolIndex:0}]);
  assert.deepEqual(old.ship.voyage.enemies[berth.id].hits,[1]);

  legacy.ship.contact=null;legacy.ship.enemyId=null;
  legacy.ship.voyage.enemies[berth.id].hits=2;
  store.setItem(auto,JSON.stringify(legacy));
  const cleared=loadWorld(store);
  assert.ok(board(cleared));assert.ok(castOff(cleared));
  cleared.ship.point=[...berth.point];step(cleared,100);
  assert.equal(cleared.ship.phase,'moored','a berth already cleared in the old save stays neutral');
});

test('友岛续航保留受伤敌船、装填计时与未落的海盗弹，旧档中已沉的船不复活',()=>{
  const store=memory(),w=loadWorld(store),s=w.ship;
  assert.ok(startGame(w,'normal'));assert.ok(depart(w));
  const r=regions['浮标群岛'],base=r.places.find(p=>p.kind==='pirate'&&!p.darkOnly)!;
  Object.assign(s,{region:r.id,point:[810,1350],anchorUntil:60000});
  step(w,1100);
  assert.equal(s.voyage.pirateShells?.length,1);
  const record=s.voyage.enemies[base.id];
  record.hits[1]=2;
  assert.ok(moor(w));assert.ok(goAshore(w));assert.ok(saveWorld(store,w));
  const loaded=loadWorld(store),ship=loaded.ship;
  assert.deepEqual(ship.voyage.pirateShells,s.voyage.pirateShells);
  assert.deepEqual(ship.pirates,s.pirates);
  assert.deepEqual(ship.voyage.enemies[base.id].hits,[0,2]);
  step(loaded,6000);assert.equal(ship.voyage.ms,1100);
  assert.ok(board(loaded));assert.ok(castOff(loaded));
  step(loaded,2400);assert.equal(ship.hp,11);
  step(loaded,100);assert.equal(ship.hp,11);
  const legacy=JSON.parse(store.getItem(auto)!);
  delete legacy.ship.voyage.enemies[base.id].maxHp;
  legacy.ship.voyage.enemies[base.id].hits=[1,2];
  legacy.ship.pirates.pop();
  delete legacy.ship.pirates[0].homeId;
  legacy.ship.voyage.pirateShells[0].at=99999999;
  store.setItem(auto,JSON.stringify(legacy));
  const old=loadWorld(store).ship;
  assert.equal(old.pirates[0].homeId,base.id);
  assert.deepEqual(old.voyage.enemies[base.id].hits,[1,3]);
  assert.equal(old.voyage.pirateShells,undefined);
});

test('a saved keeper travels with his passenger seat, including across an island stop',()=>{
  const store=memory(),w=loadWorld(store);
  assert.ok(startGame(w,'normal'));assert.ok(depart(w));
  w.ship.point=[290,500];assert.ok(rescue(w));ashore(w);assert.ok(saveWorld(store,w));
  const raw=JSON.parse(store.getItem(auto)!);
  function backAtLamp(){
    const loaded=loadWorld(store);
    assert.ok(board(loaded));assert.ok(castOff(loaded));
    Object.assign(loaded.ship,{region:village,point:[1475,482]});
    return loaded;
  }
  assert.match(lampWaterCue(backAtLamp()),/守灯人.*绿区/);
  raw.ship.aboard=0;
  store.setItem(auto,JSON.stringify(raw));
  assert.equal(lampWaterCue(backAtLamp()),'');
  delete raw.ship.voyage.keeper;raw.ship.aboard=1;
  store.setItem(auto,JSON.stringify(raw));
  const legacy=backAtLamp();legacy.ship.point=[640,500];assert.ok(rescue(legacy));
  assert.doesNotMatch(legacy.ship.message,/守灯人/);
});

test('an island saves the respite after a sea monster, and stale pursuit data cannot strand a save',()=>{
  const store=memory(),w=loadWorld(store);
  assert.ok(startGame(w,'normal'));assert.ok(depart(w));
  w.progress.visited.push('潮门湾');
  Object.assign(w.ship,{region:'潮门湾',point:[440,650],anchorUntil:90000,seed:17});
  for(let i=0;i<150&&w.ship.voyage.seaMonster?.phase!=='wake';i++)step(w,100);
  assert.equal(w.ship.voyage.seaMonster?.phase,'wake');
  const quay=regions['潮门湾'].places.find(p=>p.id==='青帆集')!;
  w.ship.point=[...quay.point];assert.ok(moor(w));assert.ok(goAshore(w));assert.ok(saveWorld(store,w));
  const resumed=loadWorld(store);
  assert.equal(resumed.ship.voyage.seaMonster?.phase,'cooldown');
  assert.ok(board(resumed));assert.ok(castOff(resumed));
  resumed.ship.point=[440,650];step(resumed,20000);
  assert.equal(resumed.ship.hp,12);assert.equal(resumed.ship.voyage.seaMonster?.phase,'cooldown');
  const raw=JSON.parse(store.getItem(auto)!);
  raw.ship.voyage.seaMonster={phase:'chase',point:null,until:'bad'};
  store.setItem(auto,JSON.stringify(raw));
  const repaired=loadWorld(store);
  assert.equal(repaired.ship.berth,'青帆集');assert.equal(repaired.ship.voyage.seaMonster,undefined);
});

test('island saves retain valid skill effects and drop damaged or expired effects individually',()=>{
  const store=memory(),w=newWorld('normal');
  ashore(w);
  const s=w.ship,r=regions[s.region],raft='西湾救生圈1',origin=[...s.point];
  const reef=r.places.find(p=>p.reef)!;
  s.aboard=2;
  w.progress.rescued.push(raft);
  w.progress.quests['side-shuangwei']='claimed';
  s.credited.push('quest/side-shuangwei');
  const raw=JSON.parse(JSON.stringify(w)),v=raw.ship.voyage;
  v.ms=2000;
  raw.ship.loadout[0]='rescueBoat';
  v.towedSurvivor=raft;
  v.patchedHull=true;
  v.turnabout={at:1700,heading:0.5,speed:25};
  v.ballastGuard={region:r.id,mouth:r.exits[0].id,until:7500};
  v.calmUntil=16000;
  v.grappleMarker={region:r.id,origin,target:[origin[0]+10,origin[1]],until:2500};
  v.sounding={region:r.id,origin,heading:0,reefIds:[reef.id],until:5800};
  store.setItem(auto,JSON.stringify(raw));
  const resumed=loadWorld(store);
  assert.equal(resumed.id,w.id);
  const log={from:s.lastPort,coins:s.coins,known:Object.values(w.progress.charts).reduce((n,c)=>n+c.places.length,0),
    distance:0,rescued:0,trials:[],partial:{ms:2000,lights:0},
    costs:{time:0,off:0,waves:0,net:0,patch:0,damage:{},partial:true}};
  assert.deepEqual(resumed.ship.voyage,{...v,log});
  v.ballastGuard.mouth=r.tideGate!.mark.id;
  store.setItem(auto,JSON.stringify(raw));
  assert.deepEqual(loadWorld(store).ship.voyage.ballastGuard,v.ballastGuard);

  v.towedSurvivor='不存在的人';
  v.patchedHull='yes';
  v.turnabout.at=900;
  v.ballastGuard.mouth='不存在的航口';
  v.calmUntil=1999;
  v.grappleMarker.target=[null,0];
  v.sounding.reefIds=['不存在的礁'];
  store.setItem(auto,JSON.stringify(raw));
  const repaired=loadWorld(store);
  assert.equal(repaired.id,w.id);
  assert.equal(repaired.ship.aboard,2);
  assert.deepEqual(repaired.progress.rescued,[raft]);
  assert.deepEqual(repaired.ship.voyage,{...s.voyage,ms:2000,log});
});

test('only a docked port or a landed island can replace the last playable save point',()=>{
  const store=memory(),w=loadWorld(store);
  assert.ok(startGame(w,'hard'));assert.ok(acceptQuest(w,'main-first'));assert.ok(saveWorld(store,w));
  const port=store.getItem(auto);
  assert.ok(depart(w));w.ship.point=[290,500];assert.ok(rescue(w));
  w.ship.coins+=4;w.progress.lights['湾口灯']='perfect';w.ship.inventory.sailfish--;
  for(const phase of ['sailing','moored','paused','away','lost'] as const){
    w.ship.phase=phase;
    assert.equal(saveWorld(store,w),false,phase);
    assert.equal(stageWorldOnExit(store,w),false,phase);
    assert.equal(saveCheckpoint(store,w),false,phase);
    assert.equal(store.getItem(auto),port);
  }
  const back=loadWorld(store);
  assert.equal(back.ship.berth,'西湾邮埠');assert.equal(back.progress.quests['main-first'],'active');
  assert.deepEqual([back.ship.aboard,back.ship.coins,back.ship.inventory.sailfish],[0,0,2]);
  assert.deepEqual(back.progress.rescued,[]);assert.deepEqual(back.progress.lights,{});

  ashore(w);assert.ok(saveWorld(store,w));
  assert.ok(board(w));w.ship.coins=90;
  assert.equal(saveWorld(store,w),false);
  const island=loadWorld(store);
  assert.deepEqual([island.ship.berth,island.ship.aboard,island.ship.coins],['青帆集',1,4]);
});

test('automatic port saves need no manual slot and old offshore records resume at a real save point',()=>{
  const store=memory(),w=loadWorld(store);
  assert.ok(startGame(w,'hard'));assert.ok(saveWorld(store,w));
  assert.equal(store.getItem(manual),null);
  assert.equal(loadWorld(store).ship.berth,'西湾邮埠');
  ashore(w);w.ship.coins=3;w.progress.rescued=['西湾救生圈0'];assert.ok(saveCheckpoint(store,w));
  assert.ok(board(w));assert.ok(castOff(w));w.ship.coins=7;
  store.setItem(auto,JSON.stringify(w));
  const back=loadWorld(store);
  assert.deepEqual([back.id,back.ship.phase,back.ship.berth,back.ship.coins],[w.id,'ashore','青帆集',3]);
  w.ship.point=[...portLocation('潮门港').place.point];assert.ok(arrive(w,'潮门港'));assert.ok(depart(w));
  w.progress.rescued=[]; // Older versions forgot the preceding voyage's rescues on departure.
  store.setItem(auto,JSON.stringify(w));
  const newerPort=loadWorld(store);
  assert.deepEqual([newerPort.ship.phase,newerPort.ship.berth,newerPort.ship.coins],['port','潮门港',7]);
  assert.deepEqual(newerPort.progress.rescued,['西湾救生圈0']);
  store.removeItem(manual);
  const migrant=loadWorld(store);
  assert.deepEqual([migrant.id,migrant.ship.phase,migrant.ship.berth,migrant.ship.coins,migrant.ship.difficulty],
    [w.id,'port','潮门港',7,'hard']);
});

test('autosave and an earlier island checkpoint remember every pickup, and a new game starts with all rafts',()=>{
  const store=memory(),w=loadWorld(store);
  assert.ok(startGame(w,'normal'));assert.ok(depart(w));
  w.ship.point=[290,500];assert.ok(rescue(w));
  ashore(w);assert.ok(saveCheckpoint(store,w));
  assert.ok(board(w));assert.ok(castOff(w));
  Object.assign(w.ship,{region:village,point:[640,500]});assert.ok(rescue(w));
  w.ship.point=[...portLocation('引航港').place.point];assert.ok(arrive(w,'引航港'));
  assert.ok(saveWorld(store,w));
  const resumed=loadWorld(store);
  const back=loadCheckpoint(store,resumed)!;
  assert.ok(depart(resumed));resumed.ship.point=[640,500];
  assert.equal(nearbyRaft(resumed),undefined);
  assert.equal(back.ship.aboard,1);assert.ok(handoverAtIsland(back));
  assert.ok(board(back));assert.ok(castOff(back));back.ship.region=village;
  for(const x of [290,640]){
    back.ship.point=[x,500];assert.equal(rescue(back),false);
  }
  back.ship.point=[1170,500];assert.ok(rescue(back));ashore(back);assert.ok(saveWorld(store,back));
  const fresh=resetWorld(store,back)!;
  assert.ok(startGame(fresh,'normal'));assert.ok(depart(fresh));
  fresh.ship.point=[290,500];assert.ok(rescue(fresh));
});

test('older saves recover known rescues from both slots of the same world and settle passengers already in port once',()=>{
  const store=memory(),w=newWorld('normal'),s=w.ship;
  assert.ok(depart(w));ashore(w);
  const island=JSON.parse(JSON.stringify(w));
  delete island.progress.rescued;island.ship.voyage.rescued=['西湾救生圈0'];
  store.setItem(manual,JSON.stringify(island));

  Object.assign(s,{phase:'sailing',region:village,point:[...portLocation('引航港').place.point],hp:7});
  s.voyage.score=40;s.voyage.escaped=true;
  assert.ok(arrive(w,'引航港'));
  const old=JSON.parse(JSON.stringify(w));
  delete old.progress.rescued;
  old.ship.voyage.rescued=['西湾救生圈1','西湾救生圈2'];old.ship.aboard=2;
  old.ship.settlement.pendingItems=[];old.ship.inventory.flyingfish=0;
  store.setItem(auto,JSON.stringify(old));

  const loaded=loadWorld(store),receipt=loaded.ship.settlement;
  assert.equal(loaded.id,w.id);
  assert.deepEqual([loaded.ship.aboard,loaded.ship.coins,receipt?.delivered,receipt?.score,receipt?.health],[0,2,2,640,7]);
  assert.deepEqual(receipt?.fresh,['flyingfish','breaker','dolphin']);
  assert.deepEqual(receipt?.pendingItems,['breaker','dolphin']);
  assert.equal(loaded.progress.best['引航港'],640);
  assert.ok(saveWorld(store,loaded));
  const again=loadWorld(store);
  assert.deepEqual([again.ship.coins,again.ship.inventory.breaker,again.ship.inventory.flyingfish],[2,1,0]);
  assert.ok(depart(again));
  for(const x of [290,640,1170]){
    again.ship.point=[x,500];assert.equal(nearbyRaft(again),undefined);
  }
  again.ship.point=[2140,500];assert.ok(rescue(again));
});

test('a paused single shot retains its target while reloading restores the lit lamp and the undamaged port',()=>{
  const store=memory(),w=loadWorld(store),fort=regions[village].places.find(p=>p.kind==='fort');
  assert.ok(fort);
  assert.ok(startGame(w,'normal'));w.progress.lights['湾口灯']='lit';
  assert.ok(saveWorld(store,w));assert.ok(depart(w));
  Object.assign(w.ship,{point:[fort.point[0],500],seed:22,anchorUntil:40000});
  step(w,7300);
  assert.equal(w.ship.hp,10);
  assert.equal(w.ship.contact?.phase,'warning');
  const held=structuredClone(w.ship.contact);w.ship.phase='paused';
  assert.equal(saveWorld(store,w),false);
  const back=loadWorld(store);
  assert.deepEqual([back.ship.phase,back.ship.hp,back.ship.contact,back.ship.voyage.ms],['port',12,null,0]);
  assert.equal(back.progress.lights['湾口灯'],'lit');
  step(w,6000);
  assert.deepEqual(w.ship.contact,held);assert.equal(w.ship.voyage.ms,7300);
  w.ship.phase='sailing';step(w,2200);
  assert.equal(w.ship.contact?.phase,'impact');assert.deepEqual(w.ship.contact?.target,held.target);
  assert.equal(w.ship.hp,8);
  step(w,1400);assert.equal(w.ship.contact?.phase,'warning');
  step(w,6000);assert.equal(w.ship.contact,null);assert.equal(w.ship.voyage.evadedShell,false);
});

test('a fresh game waits for a choice and locks its difficulty before the first departure',()=>{
  const store=memory(), opening=loadWorld(store);
  assert.equal(opening.ship.phase,'setup');
  assert.equal(depart(opening),false);
  const w=loadWorld(store);
  assert.equal(w.id,opening.id);
  assert.equal(w.ship.phase,'setup');
  assert.equal(startGame(w,'unknown'),false);
  assert.equal(w.ship.phase,'setup');
  assert.equal(startGame(w,'hard'),true);
  assert.equal(w.ship.phase,'port');
  assert.equal(startGame(w,'easy'),false);
  assert.ok(saveWorld(store,w));
  const back=loadWorld(store);
  assert.equal(back.ship.phase,'port');
  assert.equal(back.ship.difficulty,'hard');
  assert.equal(startGame(back,'normal'),false);
  assert.ok(depart(back));
  lose(back,'迷航');
  assert.ok(recover(back));
  assert.equal(startGame(back,'easy'),false);
  assert.equal(back.ship.difficulty,'hard');
});

test('reset opens a new choice while stale tabs cannot replace either chosen difficulty',()=>{
  const store=memory(), a=loadWorld(store), b=loadWorld(store);
  assert.equal(a.ship.phase,'setup');
  assert.ok(startGame(a,'hard'));
  assert.ok(saveWorld(store,a));
  assert.ok(startGame(b,'normal'));
  assert.equal(saveWorld(store,b),false);
  const fresh=resetWorld(store,a)!;
  assert.notEqual(fresh.id,a.id);
  assert.equal(fresh.ship.phase,'setup');
  const back=loadWorld(store);
  assert.equal(back.ship.phase,'setup');
  assert.ok(startGame(back,'easy'));
  assert.ok(saveWorld(store,back));
  assert.equal(saveWorld(store,a),false);
  assert.equal(loadWorld(store).ship.difficulty,'easy');
});

test('confirming a new game replaces the voyage and island checkpoint together at the chosen difficulty',()=>{
  const store=memory(), old=loadWorld(store);
  assert.ok(startGame(old,'hard'));
  ashore(old);
  assert.ok(saveCheckpoint(store,old));
  assert.ok(saveWorld(store,old));
  const stale=loadWorld(store);
  const fresh=resetWorld(store,old,'easy');
  assert.ok(fresh);
  const resumed=loadWorld(store);
  assert.equal(resumed.ship.phase,'port');
  assert.equal(resumed.ship.difficulty,'easy');
  assert.equal(resumed.id,fresh.id);
  assert.notEqual(resumed.id,old.id);
  assert.equal(hasCheckpoint(store,resumed),false);
  assert.equal(resetWorld(store,stale,'normal'),null);
});

test('a failed first autosave reports a session-only game, but an existing read-only save still resumes',()=>{
  const store=memory(),existing=newWorld('hard');
  const write=store.setItem;
  store.setItem=()=>{throw new Error('storage full');};
  let temporary=false;
  const fresh=loadWorld(store,()=>{temporary=true;});
  assert.equal(temporary,true);
  assert.equal(fresh.ship.phase,'setup');
  assert.ok(startGame(fresh,'easy'));
  write(auto,JSON.stringify(existing));
  temporary=false;
  const saved=loadWorld(store,()=>{temporary=true;});
  assert.equal(temporary,false);
  assert.equal(saved.id,existing.id);
  assert.equal(resetWorld(store,saved),null);
  assert.equal(loadWorld(store).ship.difficulty,'hard');
});

test('a port save keeps the fitted sail and stock when a boosted voyage is abandoned',()=>{
  const store=memory(),old=newWorld('normal');
  old.ship.credited=[];old.ship.inventory.sailfish=0;
  store.setItem(auto,JSON.stringify(old));
  const w=loadWorld(store);
  assert.equal(w.ship.inventory.sailfish,2);
  w.ship.loadout[0]='sailfish';assert.ok(saveWorld(store,w));assert.ok(depart(w));
  w.ship.point=[820,500];w.ship.anchorUntil=10000;
  assert.ok(cast(w,0));steer(w,0);step(w,1000);
  assert.equal(w.ship.speed,45);assert.equal(saveWorld(store,w),false);
  const resumed=loadWorld(store);
  assert.equal(resumed.ship.phase,'port');
  assert.equal(resumed.ship.speed,0);assert.equal(resumed.ship.voyage.ms,0);
  assert.equal(resumed.ship.inventory.sailfish,2);assert.equal(resumed.ship.loadout[0],'sailfish');
  assert.equal(w.ship.inventory.sailfish,1);assert.equal(w.ship.loadout[0],null);
  step(w,1000);assert.ok(Math.abs(w.ship.speed-90)<1e-8);
});

test('captains with both earlier sail designs resume at level three and can earn the fourth level',()=>{
  const store=memory(),w=newWorld('normal');
  w.progress.blueprints=['oceanSails','lightRigging'];
  store.setItem(auto,JSON.stringify(w));
  const saved=loadWorld(store);
  assert.equal(cruisingSpeed(saved.progress),42);
  for(const quest of ['main-first','main-inner','main-four','main-far','main-world','route-north','side-lansheng'])saved.progress.quests[quest]='claimed';
  for(const sea of ['白夜海','断桅群礁','风剪海峡','远星洋']){
    saved.progress.ports.push(regions[sea].places.find(p=>p.kind==='port')!.id);
  }
  assert.ok(saveWorld(store,saved));
  const upgraded=loadWorld(store);
  assert.equal(cruisingSpeed(upgraded.progress),45);
  assert.deepEqual(upgraded.progress.blueprints,['oceanSails','lightRigging','stormRig']);
  assert.equal(upgraded.ship.fragments.stormRig,undefined);
});

test('existing port saves keep their difficulty even when an older island snapshot used a different one',()=>{
  const store=memory(), old=newWorld('hard');
  old.ship.coins=7;
  store.setItem(auto,JSON.stringify(old));
  ashore(old);old.ship.difficulty='easy';old.ship.coins=2;
  store.setItem(manual,JSON.stringify(old));
  const current=loadWorld(store);
  assert.equal(current.ship.phase,'port');
  assert.equal(current.ship.difficulty,'hard');
  const back=loadCheckpoint(store,current)!;
  assert.equal(back.ship.coins,2);
  assert.equal(back.ship.difficulty,'hard');
  assert.equal(startGame(back,'normal'),false);
  assert.ok(saveWorld(store,back));
  assert.equal(loadWorld(store).ship.difficulty,'hard');
});

test('pre-blueprint saves keep purchased holds and receive only pages backed by a claim and a port call',()=>{
  const store=memory(),w=newWorld('hard'),raw=JSON.parse(JSON.stringify(w));
  delete raw.progress.blueprints;delete raw.ship.fragments;
  raw.progress.tutorial=true;
  raw.progress.visited.push('潮门湾','北汊水道','浮标群岛','白夜海','风剪海峡');
  raw.progress.ports.push('引航港','潮门港','剪风港');
  raw.progress.quests={'main-first':'claimed','main-inner':'claimed','main-four':'claimed','side-qingfan':'claimed'};
  raw.ship.credited=Object.keys(raw.progress.quests).map(id=>'quest/'+id);
  Object.assign(raw.ship,{tier:2,supplies:90,coins:13});
  store.setItem(auto,JSON.stringify(raw));
  const saved=loadWorld(store);
  assert.equal(saved.id,w.id);assert.equal(saved.ship.coins,13);assert.equal(saved.ship.hp,12);
  assert.equal(saved.ship.tier,2);assert.equal(saved.ship.supplies,90);assert.equal(upgrade(saved),false);
  assert.deepEqual(saved.ship.loadout,[null,null]);assert.deepEqual(saved.progress.blueprints,[]);
  const expected={bracing:[village,'潮门湾'],instrumentRack:['风剪海峡'],lightRigging:['潮门湾'],stormRig:['风剪海峡']};
  assert.deepEqual(saved.ship.fragments,expected);
  assert.ok(saveWorld(store,saved));
  const reloaded=loadWorld(store);
  assert.equal(reloaded.ship.coins,13);assert.deepEqual(reloaded.ship.fragments,expected);
});

test('old unnumbered stacks retain their earned pages once and installed fittings keep their limits',()=>{
  const store=memory(),w=newWorld('normal'),raw=JSON.parse(JSON.stringify(w));
  raw.progress.blueprints=['frames'];
  Object.assign(raw.ship,{tier:1,hp:16,supplies:60,fragments:{bracing:2,instrumentRack:3,frames:1,dryLocker:2}});
  store.setItem(auto,JSON.stringify(raw));
  const saved=loadWorld(store);
  const expected={bracing:[village,'潮门湾'],instrumentRack:['浮标群岛','冰镜湾','断桅群礁']};
  assert.equal(saved.id,w.id);assert.deepEqual(saved.ship.fragments,expected);
  assert.deepEqual(saved.progress.blueprints,['frames']);
  assert.deepEqual([saved.ship.hp,saved.ship.supplies,saved.ship.tier],[16,60,1]);
  assert.ok(saveWorld(store,saved));assert.deepEqual(loadWorld(store).ship.fragments,expected);
});

test('unexpected and repeated sea names in a saved stack cannot complete a fitting',()=>{
  const store=memory(),w=newWorld('normal'),raw=JSON.parse(JSON.stringify(w));
  raw.ship.fragments={bracing:['潮门湾','潮门湾','白夜海',false],frames:['鸣钟群岛'],unknown:['冰镜湾']};
  store.setItem(auto,JSON.stringify(raw));
  const saved=loadWorld(store);
  assert.equal(saved.id,w.id);assert.deepEqual(saved.progress.blueprints,[]);
  assert.deepEqual(saved.ship.fragments,{bracing:['潮门湾'],frames:['鸣钟群岛']});
});

test('old pending finds keep their rolled bonus on a missing local page across reloads',()=>{
  const store=memory(),w=newWorld('normal');
  const starterPlates=w.ship.inventory.turtle;
  depart(w);ashore(w);
  const s=w.ship;
  s.voyage.passage={random:123,remaining:220,bag:[],recent:[],active:[
    {kind:'cargo',point:[820,500],expiresAt:40000,cargoItem:'turtle',fragment:'frames'},
    {kind:'fisher',point:[825,500],expiresAt:40000,fragment:'bracing'},
  ]};
  store.setItem(auto,JSON.stringify(w));
  const saved=loadWorld(store),passage=saved.ship.voyage.passage!;
  assert.deepEqual(passage.active.map(event=>event.fragment),['dryLocker','bracing']);
  assert.equal(passage.random,123);
  assert.deepEqual(loadWorld(store).ship.voyage.passage,passage);
  assert.ok(saveWorld(store,saved));
  const resumed=loadWorld(store);
  assert.ok(board(resumed));assert.ok(castOff(resumed));resumed.ship.point=[820,500];
  assert.ok(usePassageFind(resumed));assert.ok(usePassageFind(resumed));
  assert.deepEqual(resumed.ship.fragments,{dryLocker:['潮门湾'],bracing:['潮门湾']});
  assert.equal(resumed.ship.coins,1);assert.equal(resumed.ship.inventory.turtle,starterPlates+1);

  Object.assign(s,{phase:'port',region:village,berth:'西湾邮埠',point:[...portLocation('西湾邮埠').place.point]});
  store.setItem(auto,JSON.stringify(w));
  assert.deepEqual(loadWorld(store).ship.voyage.passage!.active.map(event=>event.fragment),['bracing','bracing']);

  ashore(w);
  w.progress.quests['main-first']='claimed';w.progress.quests['side-qingfan']='claimed';w.progress.ports.push('潮门港');
  s.voyage.passage.active=[{kind:'fisher',point:[820,500],expiresAt:40000,fragment:'frames'}];
  store.setItem(auto,JSON.stringify(w));
  const complete=loadWorld(store);
  assert.equal(complete.ship.voyage.passage!.active[0].fragment,undefined);
  assert.deepEqual(complete.ship.fragments,{bracing:[village,'潮门湾'],dryLocker:['潮门湾'],lightRigging:['潮门湾']});
});

test('an old island find uses the current world’s port and quest records when restored',()=>{
  const store=memory(),w=loadWorld(store);
  const starterPlates=w.ship.inventory.turtle;
  assert.ok(startGame(w,'normal'));assert.ok(depart(w));
  const island=regions['北汊水道'].places.find(p=>p.id==='杉木坞')!;
  Object.assign(w.ship,{region:'北汊水道',phase:'ashore',berth:island.id,point:[...island.point]});
  w.ship.voyage.passage={random:321,remaining:210,bag:[],recent:[],active:[
    {kind:'cargo',point:[...island.point],expiresAt:40000,fragment:'frames',cargoItem:'breaker'},
  ]};
  assert.ok(saveCheckpoint(store,w));
  w.progress.ports.push('北汊口');w.progress.quests['side-shanmu']='claimed';
  assert.ok(saveWorld(store,w));

  const back=loadCheckpoint(store,w)!;
  const guaranteed={bracing:['北汊水道'],foldingBunk:['北汊水道']};
  assert.deepEqual(back.ship.fragments,guaranteed);
  assert.equal(back.ship.voyage.passage!.active[0].fragment,'dryLocker');
  assert.ok(board(back));assert.ok(castOff(back));assert.ok(usePassageFind(back));
  assert.deepEqual(back.ship.fragments,{...guaranteed,dryLocker:['北汊水道']});
  assert.equal(back.ship.inventory.breaker,1);assert.equal(back.ship.inventory.turtle,starterPlates+1);
});

test('a saved find finishes its fitting, while an island rewind keeps quest-backed pages and restores ordinary partials',()=>{
  const store=memory(),w=loadWorld(store);
  assert.ok(startGame(w,'normal'));assert.ok(depart(w));ashore(w);
  w.progress.visited.push('潮门湾','松门峡','浮标群岛','冰镜湾','断桅群礁');
  w.ship.fragments={instrumentRack:['浮标群岛','冰镜湾','断桅群礁'],frames:['松门峡']};
  assert.ok(acceptQuest(w,'side-qingfan'));
  assert.ok(saveCheckpoint(store,w));
  assert.ok(mail(w,'market'));assert.ok(claimQuest(w,'side-qingfan'));
  assert.ok(board(w));assert.ok(castOff(w));
  w.ship.point=[...portLocation('潮门港').place.point];assert.ok(arrive(w,'潮门港'));assert.ok(depart(w));
  w.ship.region='鸣钟群岛';w.ship.point=[820,500];w.progress.visited.push('鸣钟群岛');
  w.ship.voyage.passage={random:123,remaining:220,bag:[],recent:['fisher'],active:[
    {kind:'fisher',point:[820,500],expiresAt:40000,fragment:'frames'},
  ]};
  assert.ok(usePassageFind(w));
  w.ship.region='风剪海峡';w.progress.visited.push('风剪海峡');
  w.ship.voyage.passage.active=[
    {kind:'fisher',point:[820,500],expiresAt:40000,fragment:'instrumentRack'},
  ];
  assert.ok(usePassageFind(w));ashore(w);
  assert.ok(saveWorld(store,w));
  const loaded=loadWorld(store);
  assert.deepEqual(loaded.ship.voyage.passage,w.ship.voyage.passage);
  const guaranteed={bracing:['潮门湾'],dryLocker:['潮门湾']};
  assert.deepEqual(loaded.ship.fragments,{...guaranteed,frames:['松门峡','鸣钟群岛']});
  const restored=loadCheckpoint(store,loaded)!;
  assert.deepEqual(restored.ship.fragments,{...guaranteed,frames:['松门峡']});
  assert.deepEqual(restored.ship.loadout,[null,null,null]);
  assert.deepEqual(restored.progress.blueprints,['instrumentRack']);
  assert.ok(saveWorld(store,restored));
  assert.deepEqual(loadCheckpoint(store,loadWorld(store))!.ship.fragments,restored.ship.fragments);
  const fresh=resetWorld(store,restored)!;
  assert.deepEqual(fresh.ship.fragments,{});assert.deepEqual(fresh.progress.blueprints,[]);
  assert.deepEqual(fresh.ship.loadout,[null,null]);
});

test('a departing fisher resumes off the island after a reload without offering a second sail',()=>{
  const store=memory(),w=newWorld('normal'),s=w.ship;
  depart(w);ashore(w);
  const [x,y]=s.point;
  s.voyage.passage={random:123,remaining:250,bag:[],recent:['fisher'],active:[
    {kind:'fisher',point:[x+35,y-40],expiresAt:45000},
  ]};
  assert.ok(board(w));assert.ok(castOff(w));
  s.point=[x,y-40];s.anchorUntil=60000;
  assert.ok(usePassageFind(w));
  step(w,500);ashore(w);assert.ok(saveWorld(store,w));
  const saved=loadWorld(store),boat=saved.ship.voyage.passage?.departingFishers?.[0];
  assert.ok(boat);
  const before=[...boat.point],sails=saved.ship.inventory.sailfish;
  assert.ok(board(saved));assert.ok(castOff(saved));
  saved.ship.point=[x,y-40];
  assert.equal(usePassageFind(saved),false);
  step(saved,500);
  assert.ok(boat.point[0]>before[0]);
  assert.equal(saved.ship.inventory.sailfish,sails);
});

test('a supply barrel survives a reload and its rations can only be salvaged once',()=>{
  const store=memory(),w=newWorld('normal'),s=w.ship;
  depart(w);s.point=[820,500];s.anchorUntil=100000;s.supplies=34;s.used=.5;
  step(w,50);ashore(w);
  const barrel:PassageEvent={kind:'supplyBarrel',point:[...s.point],expiresAt:40000};
  s.voyage.passage!.active=[barrel];
  assert.ok(saveWorld(store,w));
  const resumed=loadWorld(store);
  assert.deepEqual(resumed.ship.voyage.passage?.active,[barrel]);
  assert.equal(usePassageFind(resumed),false);
  assert.ok(board(resumed));assert.ok(castOff(resumed));assert.ok(usePassageFind(resumed));
  ashore(resumed);assert.ok(saveWorld(store,resumed));
  const claimed=loadWorld(store);assert.ok(board(claimed));assert.ok(castOff(claimed));
  assert.equal(usePassageFind(claimed),false);assert.equal(claimed.ship.supplies,36);
  assert.equal(claimed.ship.used,s.used);
  assert.deepEqual(claimed.progress.sightings,[{kind:'supplyBarrel',region:'潮门湾'}]);
});

test('long nets keep their course and only count down a snag during sailing after either save loads',()=>{
  const store=memory(),w=newWorld('normal'),s=w.ship;
  depart(w);ashore(w);
  Object.assign(s,{point:[820,500],hp:10,supplies:30,speed:0});
  s.voyage.ms=12000;
  s.voyage.passage={random:123,remaining:220,bag:[],recent:['net'],active:[
    {kind:'net',point:[820,500],expiresAt:12500,net:{angle:Math.PI/2,halfLength:96,hit:true}},
    {kind:'net',point:[960,500],expiresAt:57000,net:{angle:-Math.PI/3,halfLength:96}},
  ]};
  assert.ok(saveWorld(store,w));assert.ok(saveCheckpoint(store,w));
  const loaded=loadWorld(store);
  for(const resumed of [loaded,loadCheckpoint(store,loaded)!]){
    const ship=resumed.ship,v=ship.voyage;
    step(resumed,20000);
    assert.ok(board(resumed));step(resumed,20000);
    assert.ok(castOff(resumed));
    for(const phase of ['paused','away'] as const){ship.phase=phase;step(resumed,20000);}
    assert.equal(v.ms,12000);assert.deepEqual(v.passage,s.voyage.passage);
    ship.phase='sailing';ship.helm=0;
    step(resumed,499);
    assert.equal(ship.speed,0);assert.equal(v.passage!.active.length,2);
    step(resumed,1);
    assert.deepEqual(v.passage!.active,[s.voyage.passage.active[1]]);
    assert.deepEqual([ship.hp,ship.supplies],[10,30]);
  }
});

test('damaged long nets are discarded individually, preserving old small nets and rolled finds',()=>{
  const store=memory(),w=newWorld('normal');
  const old={kind:'net',point:[450,450],expiresAt:40000};
  const box={kind:'cargo',point:[570,480],expiresAt:40000,cargoItem:'turtle'};
  const net={angle:.4,halfLength:72,hit:true};
  const caught={kind:'net',point:[720,500],expiresAt:16000,net};
  const raw=JSON.parse(JSON.stringify(w)),v=raw.ship.voyage;
  v.ms=12000;
  v.passage={random:123,remaining:220,bag:[],recent:[],active:[old,box,caught]};
  store.setItem(auto,JSON.stringify(raw));
  assert.deepEqual(loadWorld(store).ship.voyage.passage,v.passage);
  for(const changes of [
    {net:null},{net:{...net,angle:'0'}},{net:{...net,halfLength:96}},{net:{...net,hit:1}},
    {expiresAt:12000},{expiresAt:16001},{expiresAt:null},{net:{...net,hit:false},expiresAt:57001},
    {point:[0,0]},{kind:'logs'},
  ]){
    v.passage.active=[old,box,{...caught,...changes}];
    store.setItem(auto,JSON.stringify(raw));
    const back=loadWorld(store);
    assert.equal(back.id,w.id);
    assert.deepEqual(back.ship.voyage.passage,{...v.passage,active:[old,box]},JSON.stringify(changes));
  }
  // At this magnitude a 50 ms simulation step cannot advance the saved clock.
  v.ms=2**60;
  v.passage.active=[{...caught,expiresAt:v.ms+2048}];
  store.setItem(auto,JSON.stringify(raw));
  assert.deepEqual(loadWorld(store).ship.voyage.passage?.active,[]);
});

test('old and damaged encounter records can resume, and a claimed find stays claimed after reload',()=>{
  const store=memory(),old=newWorld('normal');
  depart(old);ashore(old);old.ship.coins=3;
  const legacy=JSON.parse(JSON.stringify(old));delete legacy.progress.sightings;
  store.setItem(auto,JSON.stringify(legacy)); // Voyage written before passage encounters existed.
  const w=loadWorld(store),s=w.ship;
  assert.equal(w.id,old.id);assert.deepEqual(w.progress.sightings,[]);
  assert.ok(board(w));assert.ok(castOff(w));s.point=[820,500];s.anchorUntil=100000;
  step(w,50);ashore(w);
  s.voyage.passage!.active=[{kind:'cargo',point:[...s.point],expiresAt:40000}];
  assert.ok(saveWorld(store,w));
  const resumed=loadWorld(store);
  const box=resumed.ship.voyage.passage!.active[0],item=box.cargoItem;
  assert.ok(item);
  assert.deepEqual(box,{...s.voyage.passage!.active[0],cargoItem:item});
  assert.equal(resumed.ship.voyage.passage!.remaining,s.voyage.passage!.remaining);
  assert.deepEqual(loadWorld(store).ship.voyage.passage,resumed.ship.voyage.passage);
  assert.ok(saveWorld(store,resumed));
  assert.deepEqual(loadWorld(store).ship.voyage.passage,resumed.ship.voyage.passage);
  assert.ok(board(resumed));assert.ok(castOff(resumed));assert.ok(usePassageFind(resumed));
  ashore(resumed);assert.ok(saveWorld(store,resumed));
  const claimed=loadWorld(store);assert.ok(board(claimed));assert.ok(castOff(claimed));
  assert.equal(usePassageFind(claimed),false);assert.equal(claimed.ship.coins,4);
  assert.equal(claimed.ship.inventory[item],old.ship.inventory[item]+1);
  const damaged=JSON.parse(store.getItem(auto)!);
  damaged.ship.voyage.passage.active=[{kind:'unknown',point:[820,500],expiresAt:40000}];
  store.setItem(auto,JSON.stringify(damaged));
  const recovered=loadWorld(store);assert.ok(board(recovered));assert.ok(castOff(recovered));
  recovered.ship.point=[820,500];step(recovered,50);
  assert.equal(recovered.id,w.id);assert.equal(recovered.ship.coins,4);
  assert.equal(recovered.ship.voyage.passage!.active.length,0);
});

test('a stale tab cannot revert beacons, seals, marker edits, or the saved ship',()=>{
  const store=memory(),a=loadWorld(store),b=loadWorld(store);
  a.progress.lights['北风灯']='perfect';a.progress.seals['引航港']=['breaker'];a.ship.coins=13;
  a.progress.markers=[{region:a.ship.region,point:[...a.ship.point],label:'新航点',id:'new'}];a.progress.destination='new';
  assert.equal(saveWorld(store,a),true);
  b.ship.coins=1;assert.equal(saveWorld(store,b),false);
  const winner=loadWorld(store);
  assert.deepEqual(winner.progress,a.progress);assert.equal(winner.ship.coins,13);
  const edited=loadWorld(store);edited.progress.markers=[];edited.progress.destination=null;saveWorld(store,edited);
  assert.equal(saveWorld(store,winner),false);assert.deepEqual(loadWorld(store).progress.markers,[]);
});

test('manual save replacement and restore share conflict checks with autosave and reset',()=>{
  const store=memory(),a=loadWorld(store);ashore(a);a.ship.coins=1;saveWorld(store,a);saveCheckpoint(store,a);
  const b=loadWorld(store);
  a.ship.coins=7;saveCheckpoint(store,a);
  assert.equal(saveCheckpoint(store,b),false);assert.equal(loadCheckpoint(store,b),null);
  assert.equal(saveWorld(store,b),false);assert.equal(resetWorld(store,b),null);
  const latest=loadWorld(store);const restored=loadCheckpoint(store,latest)!;
  assert.equal(restored.ship.coins,7);assert.equal(saveWorld(store,restored),true);
  assert.equal(saveWorld(store,latest),false);
});

test('confirmed reset fences stale tabs from even recreating a deleted manual slot',()=>{
  const store=memory(),old=loadWorld(store);ashore(old);saveWorld(store,old);saveCheckpoint(store,old);
  const active=loadWorld(store);const fresh=resetWorld(store,active)!;
  assert.notEqual(fresh.id,old.id);assert.equal(hasCheckpoint(store,fresh),false);
  assert.equal(saveWorld(store,old),false);assert.equal(saveCheckpoint(store,old),false);
  assert.equal(resetWorld(store,old),null);
  assert.equal(loadWorld(store).id,fresh.id);assert.equal(store.getItem(manual),null);
});

test('pre-conflict-protection raw saves load, restore and remain writable',()=>{
  const store=memory(),w=newWorld();ashore(w);w.ship.coins=2;delete w.ship.bearingReading;
  store.setItem(manual,JSON.stringify(w));w.ship.coins=4;store.setItem(auto,JSON.stringify(w));
  const current=loadWorld(store);assert.equal(current.id,w.id);assert.equal(current.ship.coins,4);
  const restored=loadCheckpoint(store,current)!;assert.equal(restored.ship.coins,2);assert.equal(saveWorld(store,restored),true);
});

test('an unload handoff preserves the last island snapshot even if asynchronous writes never run',()=>{
  const store=memory(),departing=loadWorld(store);ashore(departing);
  departing.ship.voyage.ms=1198;departing.ship.used=.1198;
  assert.equal(stageWorldOnExit(store,departing),true);
  const resumed=loadWorld(store);
  assert.deepEqual([resumed.ship.phase,resumed.ship.voyage.ms,resumed.ship.used],['ashore',1198,.1198]);
  assert.equal(saveWorld(store,departing),true);
});

test('a pending handoff from an older version cannot replace a save point with an offshore frame',()=>{
  const store=memory(),w=loadWorld(store);
  assert.ok(startGame(w,'normal'));assert.ok(saveWorld(store,w));
  const base={auto:store.getItem(auto),manual:null};
  assert.ok(depart(w));w.ship.coins=7;
  store.setItem('fog-harbor-world-exit/older',JSON.stringify({base,raw:JSON.stringify(w)}));
  const resumed=loadWorld(store);
  assert.deepEqual([resumed.ship.phase,resumed.ship.coins],['port',0]);
  assert.equal(store.getItem(auto),base.auto);
  assert.equal(store.getItem('fog-harbor-world-exit/older'),null);
});

test('unload handoffs cannot overwrite a new world or a newer autosave or manual checkpoint',async()=>{
  const { stageWorldOnExit }=await import('../src/world/storage.ts');
  for(const change of ['reset','auto','manual']){
    const store=memory(),a=loadWorld(store);ashore(a);saveWorld(store,a);
    const old=loadWorld(store);
    if(change==='reset')resetWorld(store,a);
    if(change==='auto'){a.ship.coins=6;saveWorld(store,a);}
    if(change==='manual'){a.ship.coins=3;saveCheckpoint(store,a);}
    old.ship.coins=5;stageWorldOnExit(store,old);
    const winner=loadWorld(store);
    assert.notEqual(winner.ship.coins,5);
    if(change==='reset')assert.notEqual(winner.id,old.id);
    if(change==='manual')assert.equal(loadCheckpoint(store,winner)?.ship.coins,3);
  }
});

test('an existing tab must synchronize before editing a voyage handed off by a closing tab',async()=>{
  const { stageWorldOnExit }=await import('../src/world/storage.ts');
  const store=memory(),a=loadWorld(store),b=loadWorld(store);
  a.ship.coins=8;stageWorldOnExit(store,a);b.ship.coins=1;
  assert.equal(saveWorld(store,b),false);assert.equal(loadWorld(store).ship.coins,8);
});

test('invalid legacy automatic saves fall back to the valid island slot while valid automatic saves take precedence',()=>{
  const old=newLogbook();
  Object.assign(old.voyage,{phase:'ashore',shoreLatch:true,berth:outposts(1).find(p=>p.side==='ally')!.shore,
    vouchers:7,loadout:['turtle','bearing']});
  old.voyage.inventory.turtle=1;old.seals[0]=['sailfish'];
  const manual=JSON.stringify(islandCheckpoint(old,42));
  for(const invalid of ['not JSON',JSON.stringify({...old,version:0})]){
    const store=memory();store.setItem('fog-harbor-logbook-v1',invalid);store.setItem('fog-harbor-island-save',manual);
    const w=loadWorld(store);
    assert.equal(w.ship.coins,7);assert.deepEqual(w.ship.loadout,['turtle','bearing']);
    assert.equal(w.ship.inventory.turtle,1);assert.deepEqual(w.progress.seals,{});
    assert.equal(store.getItem('fog-harbor-island-save'),manual);
  }
  const store=memory(),preferred=newLogbook();preferred.voyage.vouchers=4;
  store.setItem('fog-harbor-island-save',manual);store.setItem('fog-harbor-logbook-v1',JSON.stringify(preferred));
  assert.equal(loadWorld(store).ship.coins,4);
});

test('migration reserves inventory in slot order, imports unique aids and discards open ammunition',()=>{
  const input=newLogbook(),ship=input.voyage;
  const migrate=()=>{const store=memory();store.setItem('fog-harbor-logbook-v1',JSON.stringify(input));return loadWorld(store).ship;};
  ship.inventory.turtle=1;ship.loadout=['turtle','turtle'];assert.deepEqual(migrate().loadout,['turtle',null]);
  ship.loadout=['bearing','bearing'];assert.deepEqual(migrate().loadout,[null,null]);
  input.seals[0]=['sailfish'];assert.deepEqual(migrate().loadout,['bearing',null]);
  ship.inventory.flyingfish=1;ship.loadout=['flyingfish','flyingfish'];ship.rounds=[1,0];
  let next=migrate();assert.deepEqual(next.loadout,[null,'flyingfish']);assert.deepEqual(next.rounds,[0,0]);assert.equal(next.inventory.flyingfish,1);
  ship.phase='arrived';ship.rounds=[0,0];ship.loadout=['sailfish',null];input.fresh=['sailfish'];
  next=migrate();assert.equal(next.inventory.sailfish,2);assert.deepEqual(next.loadout,['sailfish',null]);
});

test('invalid saved markers are dropped independently while other world progress and discovered landmarks survive',()=>{
  const store=memory(),w=newWorld(),p=w.progress,r=w.ship.region;
  w.ship.coins=42;
  const known={id:'port',region:r,point:[...w.ship.point] as [number,number],label:'起点'};
  // A discovered landmark remains eligible even in a chart without its old water cells.
  p.charts[r].cells={};
  p.markers=[known,{...known,id:'unvisited',region:'鸣钟群岛'},{...known,id:'unknown',point:[1500,400]},
    {...known,id:'outside',point:[-50,10]}];
  p.destination='unvisited';
  const raw=JSON.parse(JSON.stringify(w));raw.progress.markers.push(null,{id:'malformed'});
  store.setItem(auto,JSON.stringify(raw));
  const back=loadWorld(store);assert.equal(back.id,w.id);assert.equal(back.ship.coins,42);
  assert.deepEqual(back.progress.markers,[known]);assert.equal(back.progress.destination,null);
  setDestination(p,'unknown');assert.equal(p.destination,null);setDestination(p,'port');assert.equal(p.destination,'port');
  assert.deepEqual(p.markers,[known]);
  raw.progress.markers=[known];raw.progress.destination='deleted';
  store.setItem(auto,JSON.stringify(raw));assert.equal(loadWorld(store).progress.destination,null);
});

test('previously lit seas retain their star bearings across reloads and separate the world chart from each voyage’s water',()=>{
  const store=memory(),legacy=newWorld('normal');
  legacy.progress.visited.push('远星洋','潮门湾');
  legacy.progress.lights['望星灯']='lit';
  store.setItem(auto,JSON.stringify(legacy));
  let w=loadWorld(store);
  assert.ok(depart(w));
  Object.assign(w.ship,{region:'远星洋',point:[2095,235],supplies:12,anchorUntil:60000});
  step(w,50);ashore(w);
  assert.ok(saveWorld(store,w));
  w=loadWorld(store);
  assert.equal(w.ship.phase,'ashore');
  assert.ok(w.progress.charts['远星洋'].places.includes('单闪星标'));
  assert.ok(saveCheckpoint(store,w));assert.ok(board(w));assert.ok(castOff(w));
  Object.assign(w.ship,{region:'远星洋',point:[1977,256]});
  step(w,50);w.ship.point=[2033,352];step(w,50);
  assert.ok(flash(w));assert.equal(w.ship.supplies,20);
  ashore(w);assert.ok(saveWorld(store,w));
  w=loadWorld(store);
  const back=loadCheckpoint(store,w)!;
  assert.ok(back.progress.charts['远星洋'].places.includes('守望水船'));
  assert.equal(back.ship.supplies,12);
  assert.ok(board(w));assert.ok(castOff(w));w.ship.region='远星洋';w.ship.point=[2033,352];
  assert.equal(flash(w),false);assert.equal(w.ship.supplies,20);
  // Returning to port provisions a new voyage. The plotted boat needs no new bearings.
  w.ship.point=[2300,1120];
  assert.ok(arrive(w,'观星港'));assert.ok(depart(w));
  w.ship.point=[2033,352];w.ship.supplies=15;step(w,50);
  assert.ok(flash(w));assert.equal(w.ship.supplies,23);
});

test('入口探图未穿过逆浪，靠港存读档仍不能触发胜利，原版已通航存档保持原记录',()=>{
  const store=memory(),w=newWorld('normal'),p=w.progress;
  p.visited=Object.keys(regions);
  for(const r of Object.values(regions))for(const e of r.exits)if(e.id!=='引航水道')p.lights[e.id]='lit';
  p.unfinishedSeas=['回风海'];
  assert.ok(saveWorld(store,w));
  const loaded=loadWorld(store);
  assert.deepEqual(loaded.progress.unfinishedSeas,['回风海']);
  assert.equal(loaded.progress.won,false);
  delete p.unfinishedSeas;
  p.won=true;
  assert.ok(saveWorld(store,w));
  assert.equal(loadWorld(store).progress.won,true);
});

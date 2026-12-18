import test from 'node:test';
import assert from 'node:assert/strict';
import { portLocation, regions, village } from '../src/world/atlas.ts';
import { arrive, board, castOff, depart, goAshore, mail, newWorld, startGame, trade } from '../src/world/harbor.ts';
import { acceptQuest, claimQuest, creditQuestRewards, missingChartQuest, questJournal } from '../src/world/quests.ts';
import { choosePostRoute } from '../src/world/post.ts';
import { outerChapters } from '../src/world/outer-chapters.ts';
import { advancePassage, usePassageFind, type PassageKind } from '../src/world/passage-events.ts';
import { flash, moor } from '../src/world/sailing.ts';
import { createAchievementFeed, victoryRecord } from '../src/world/achievement-feed.ts';
import { loadCheckpoint, loadWorld, resetWorld, saveCheckpoint, saveWorld } from '../src/world/storage.ts';
import type { World } from '../src/world/types.ts';

const autoKey='fog-harbor-world-v1', islandKey='fog-harbor-world-island-v1';

function memory():Storage {
  const data=new Map<string,string>();
  return {
    get length(){return data.size;},
    key:index=>Array.from(data.keys())[index]??null,
    getItem:key=>data.get(key)??null,
    setItem:(key,value)=>{data.set(key,value);},
    removeItem:key=>{data.delete(key);},
    clear:()=>data.clear(),
  };
}

function landAtQingfan(w:World) {
  const region=regions['潮门湾'], quay=region.places.find(p=>p.id==='青帆集')!;
  Object.assign(w.ship,{region:region.id,point:[...quay.point],latch:null});
  assert.ok(moor(w));
  assert.ok(goAshore(w));
}

function dockAtPilotHarbor(w:World) {
  const {region,place}=portLocation('引航港');
  Object.assign(w.ship,{region,point:[...place.point],latch:null});
  assert.ok(arrive(w,'引航港'));
}

function recordOriginalChart(w:World) {
  const seas=[village,'潮门湾','北汊水道','浮标群岛','暮色浅滩','松门峡','冰镜湾','鸣钟群岛','白夜海',
    '长礁海','鲸脊海沟','断桅群礁','远星洋','红树水巷','珍珠浅湾','风剪海峡','月牙环礁'];
  w.progress.visited=seas;
  for(const id of seas)for(const exit of regions[id].exits)
    if(seas.includes(exit.to)&&id!==village&&exit.to!==village)w.progress.lights[exit.id]='lit';
  w.progress.won=true;
}

test('pre-quest autosaves and island checkpoints retain their ships and can be saved in place',()=>{
  const store=memory(), original=newWorld('normal');
  const legacySave=()=>JSON.stringify(original,(key,value)=>key==='quests'?undefined:value);
  assert.ok(depart(original));
  dockAtPilotHarbor(original);
  original.ship.coins=7;
  store.setItem(autoKey,legacySave());
  assert.ok(depart(original));
  landAtQingfan(original);
  original.ship.coins=4;
  store.setItem(islandKey,legacySave());

  const current=loadWorld(store);
  assert.equal(current.id,original.id);
  assert.equal(current.progress.tutorial,true);
  assert.deepEqual(current.progress.quests,{});
  assert.equal(current.ship.coins,7);
  assert.ok(saveWorld(store,current));
  const restored=loadCheckpoint(store,current);
  assert.ok(restored);
  assert.equal(restored.ship.berth,'青帆集');
  assert.equal(restored.ship.coins,4);
  assert.deepEqual(restored.progress.quests,{});
  assert.ok(saveCheckpoint(store,restored));
  assert.ok(saveWorld(store,restored));
  assert.equal(loadWorld(store).id,original.id);
});

test('malformed quest records are discarded independently of valid quests and other world progress',()=>{
  const store=memory(), original=newWorld('normal');
  original.ship.coins=9;
  original.progress.lights['北风灯']='lit';
  const raw=JSON.parse(JSON.stringify(original));
  for(const [quests,expected] of [
    [{'main-first':'active','side-qingfan':'mistyped','unknown-quest':'claimed'},{'main-first':'active'}],
    [['main-first'],{}], [null,{}],
  ]){
    raw.progress.quests=quests;
    store.setItem(autoKey,JSON.stringify(raw));
    const back=loadWorld(store);
    assert.equal(back.id,original.id);
    assert.equal(back.ship.coins,9);
    assert.equal(back.progress.lights['北风灯'],'lit');
    assert.deepEqual(back.progress.quests,expected);
  }
});

test('old paid quests teach their permanent skills once without recreating spent rewards',()=>{
  const store=memory(),old=newWorld('normal');
  const chapters=['main-first','main-inner','main-four','main-far',...outerChapters.map(q=>q.id)];
  for(const id of [...chapters,'side-shanmu','side-shuangwei']){
    old.progress.quests[id]='claimed';
    old.ship.credited.push('quest/'+id);
  }
  old.ship.coins=9;
  old.progress.aids=['cruise','survey','bearing','survey'];
  store.setItem(autoKey,JSON.stringify(old));
  const expected=['cruise','survey','bearing','aboutFace','seaBrake','soundReefs','ballast','calmSeas','patchHull','rescueBoat'];
  for(let i=0;i<2;i++){
    const w=loadWorld(store);
    assert.equal(w.id,old.id);
    assert.deepEqual([...w.progress.aids].sort(),[...expected].sort());
    assert.equal(w.ship.coins,9);
    assert.deepEqual(w.ship.inventory,old.ship.inventory);
    assert.ok(saveWorld(store,w));
  }
  old.progress.quests['main-porcelain']='active';
  old.progress.quests['side-shanmu']='ready';
  old.progress.quests['side-shuangwei']='active';
  store.setItem(autoKey,JSON.stringify(old));
  const partiallyClaimed=loadWorld(store);
  assert.deepEqual(partiallyClaimed.progress.aids.sort(),['aboutFace','bearing','cruise','seaBrake','survey']);
});

test('island saves keep the fitted brake and its cooldown without restoring a stale anchor lock',()=>{
  const store=memory(),w=newWorld('normal'),s=w.ship;
  w.progress.quests['main-first']='claimed';s.credited.push('quest/main-first');
  depart(w);landAtQingfan(w);
  s.loadout[0]='seaBrake';s.voyage.ms=1500;s.readyAt.seaBrake=25000;
  s.voyage.seaBrakeUntil=5000;
  assert.ok(saveWorld(store,w));assert.ok(saveCheckpoint(store,w));
  const loaded=loadWorld(store);
  for(const resumed of [loaded,loadCheckpoint(store,loaded)!]){
    assert.equal(resumed.ship.loadout[0],'seaBrake');
    assert.equal(resumed.ship.voyage.seaBrakeUntil,undefined);
    assert.equal(resumed.ship.readyAt.seaBrake,25000);
  }
});

test('old saved slots keep one copy of each equipped skill after its legitimate grants are restored',()=>{
  const store=memory(),old=newWorld('normal');
  old.progress.quests['main-first']='claimed';
  old.ship.credited.push('quest/main-first');
  old.progress.aids.push('bearing'); // Migrated from the ten-port game before world quests existed.
  old.ship.loadout=['aboutFace','bearing'];
  store.setItem(autoKey,JSON.stringify(old));
  assert.deepEqual(loadWorld(store).ship.loadout,['aboutFace','bearing']);

  old.ship.loadout=['aboutFace','aboutFace'];
  old.ship.rounds=[0,1];
  store.setItem(autoKey,JSON.stringify(old));
  const deduplicated=loadWorld(store);
  assert.deepEqual(deduplicated.ship.loadout,['aboutFace',null]);
  assert.deepEqual(deduplicated.ship.rounds,[0,0]);

  assert.ok(depart(old));
  landAtQingfan(old);
  old.ship.loadout=['rescueBoat','aboutFace'];
  old.ship.voyage.towedSurvivor='西湾救生圈1';
  old.progress.rescued.push('西湾救生圈1');
  old.progress.quests['side-shuangwei']='ready';
  store.setItem(autoKey,JSON.stringify(old));
  // The island copy owned the rescue skill but the current record still awaits hand-in.
  old.progress.quests['side-shuangwei']='claimed';
  store.setItem(islandKey,JSON.stringify(old));
  const locked=loadWorld(store);
  assert.deepEqual(locked.ship.loadout,[null,'aboutFace']);
  assert.equal(locked.ship.voyage.towedSurvivor,undefined);
  assert.deepEqual(locked.progress.rescued,['西湾救生圈1']);

  const rewind=loadCheckpoint(store,locked);
  assert.ok(rewind);
  assert.deepEqual(rewind.ship.loadout,[null,'aboutFace']);
  assert.equal(rewind.ship.voyage.towedSurvivor,undefined);
});

test('old third chapters keep their status and lit entrances, and only a real new postal route can offer a reply',()=>{
  const store=memory(),old=newWorld('normal');
  Object.assign(old.progress.quests,{'main-first':'claimed','main-inner':'claimed','main-four':'active'});
  old.progress.lights['松针灯']='perfect';
  for(const firstPost of [undefined,{route:'unknown',collected:true}]){
    store.setItem(autoKey,JSON.stringify({...old,progress:{...old.progress,firstPost}}));
    const w=loadWorld(store);
    assert.equal(w.id,old.id);
    assert.equal(w.progress.quests['main-four'],'active');
    assert.equal(w.progress.firstPost,undefined);
    assert.equal(w.progress.lights['松针灯'],'perfect');
    assert.match(questJournal(w).find(q=>q.id==='main-four')!.hint,/选/);
    assert.ok(choosePostRoute(w,'north'));
  }
  old.progress.quests['main-four']='claimed';
  old.progress.quests['side-post-reply']='claimed';
  store.setItem(autoKey,JSON.stringify(old));
  const paid=loadWorld(store);
  assert.equal(paid.progress.quests['main-four'],'claimed');
  assert.equal(paid.progress.quests['side-post-reply'],undefined);
  assert.ok(questJournal(paid).find(q=>q.id==='main-far')?.canAccept);
  assert.ok(saveWorld(store,paid));
  assert.equal(loadWorld(store).ship.coins,paid.ship.coins);
});

test('mail pickup, hand-in and a carried reply survive saves and an older island checkpoint',()=>{
  const store=memory(),w=loadWorld(store);
  assert.ok(startGame(w,'normal'));
  Object.assign(w.progress.quests,{'main-first':'claimed','main-inner':'claimed'});
  assert.ok(depart(w));landAtQingfan(w);assert.ok(saveCheckpoint(store,w));
  assert.ok(board(w));assert.ok(castOff(w));dockAtPilotHarbor(w);
  assert.ok(acceptQuest(w,'main-four'));
  assert.match(questJournal(w).find(q=>q.id==='main-four')!.goal,/首封信/);
  assert.ok(choosePostRoute(w,'east'));assert.ok(saveWorld(store,w));
  const outbound=loadWorld(store);
  function call(ship:World,port:string){
    assert.ok(depart(ship));
    const {region,place}=portLocation(port);
    Object.assign(ship.ship,{region,point:[...place.point],latch:null});assert.ok(arrive(ship,port));
  }
  call(outbound,'浮标站');assert.ok(saveWorld(store,outbound));
  const carrying=loadWorld(store);
  assert.equal(questJournal(carrying).find(q=>q.id==='main-four')?.nextStop,'礁门灯');
  carrying.progress.lights['礁门灯']='lit';
  call(carrying,'礁南站');assert.ok(claimQuest(carrying,'main-four'));
  assert.ok(acceptQuest(carrying,'side-post-reply'));assert.ok(saveWorld(store,carrying));
  const restored=loadCheckpoint(store,loadWorld(store))!;
  assert.equal(restored.ship.berth,'青帆集');
  assert.ok(board(restored));assert.ok(castOff(restored));dockAtPilotHarbor(restored);
  assert.equal(claimQuest(restored,'side-post-reply'),false);
  call(restored,'浮标站');assert.ok(claimQuest(restored,'side-post-reply'));
  assert.ok(saveWorld(store,restored));
  const paid=loadWorld(store);
  assert.equal(paid.progress.quests['side-post-reply'],'claimed');
  assert.equal(paid.ship.coins,restored.ship.coins);
  assert.equal(claimQuest(paid,'side-post-reply'),false);
});

test('an old save with multiple open routes lets the captain choose again and keeps that choice across rewinds',()=>{
  const store=memory(), old=newWorld('normal');
  Object.assign(old.progress.quests,{'main-first':'claimed','route-north':'active','route-east':'active','route-south':'ready'});
  old.progress.lights['红树灯']='perfect';
  store.setItem(autoKey,JSON.stringify(old));
  const w=loadWorld(store);
  const routes=questJournal(w).filter(q=>q.kind==='route');
  assert.equal(routes.length,3);
  assert.ok(routes.every(q=>q.canAccept));
  assert.equal(w.progress.lights['红树灯'],'perfect');

  assert.ok(depart(w));landAtQingfan(w);assert.ok(saveCheckpoint(store,w));
  assert.ok(board(w));assert.ok(castOff(w));dockAtPilotHarbor(w);
  assert.ok(acceptQuest(w,'route-south'));assert.ok(saveWorld(store,w));
  const current=loadWorld(store);
  assert.equal(acceptQuest(current,'route-north'),false);
  assert.ok(claimQuest(current,'route-south'));assert.ok(saveWorld(store,current));
  const restored=loadCheckpoint(store,current);
  assert.ok(restored);
  assert.ok(board(restored));assert.ok(castOff(restored));dockAtPilotHarbor(restored);
  assert.equal(acceptQuest(restored,'route-east'),false);
  assert.equal(missingChartQuest(restored.progress,'红树水巷'),undefined);
});

test('legacy paid routes keep their maps while any unfinished alternatives close',()=>{
  const store=memory(),old=newWorld('normal');
  Object.assign(old.progress.quests,{'main-first':'claimed','route-north':'claimed','route-east':'claimed','route-south':'active'});
  old.progress.lights['红树灯']='lit';
  store.setItem(autoKey,JSON.stringify(old));
  const w=loadWorld(store);
  assert.equal(missingChartQuest(w.progress,'冰镜湾'),undefined);
  assert.equal(missingChartQuest(w.progress,'长礁海'),undefined);
  assert.equal(missingChartQuest(w.progress,'裂冰峡'),undefined);
  assert.equal(missingChartQuest(w.progress,'海燕水道'),undefined);
  assert.equal(missingChartQuest(w.progress,'回风海')?.id,'route-south');
  assert.equal(claimQuest(w,'route-south'),false);
  assert.equal(acceptQuest(w,'route-south'),false);
  assert.equal(missingChartQuest(w.progress,'红树水巷')?.id,'route-south');
  assert.ok(saveWorld(store,w));
  assert.deepEqual(loadWorld(store).progress.quests,{'main-first':'claimed','route-north':'claimed','route-east':'claimed'});
});

test('the original victory retains its reward and chart pages, then celebrates the expanded map once',()=>{
  const store=memory(),old=newWorld('normal'),p=old.progress;
  recordOriginalChart(old);
  assert.equal(Object.keys(p.lights).length,24);
  Object.assign(p.quests,{'main-first':'claimed','main-inner':'claimed','main-four':'claimed','main-far':'claimed','main-world':'claimed'});
  creditQuestRewards(old);
  const paid=old.ship.coins,stock=old.ship.inventory.sailfish;
  store.setItem(autoKey,JSON.stringify(old));
  const w=loadWorld(store);
  assert.equal(w.progress.won,false);
  assert.match(victoryRecord(w.progress)?.detail??'',/16\/26.*24\/40/);
  assert.equal(w.ship.coins,paid);
  assert.equal(w.ship.inventory.sailfish,stock);
  assert.equal(questJournal(w).filter(q=>q.kind==='main').at(-1)?.id,'main-north-post');
  assert.equal(questJournal(w).find(q=>q.id==='original-world')?.state,'claimed');
  assert.equal(claimQuest(w,'original-world'),false);
  assert.ok(!Object.hasOwn(w.ship.fragments,'deckSeat'));
  assert.ok(depart(w));
  const quay=portLocation('观星港');
  Object.assign(w.ship,{region:quay.region,point:quay.place.point});
  assert.ok(arrive(w,'观星港'));
  assert.ok(w.ship.fragments.deckSeat?.includes('远星洋'));
  assert.ok(w.ship.fragments.stormRig?.includes('远星洋'));
  const notifications:string[]=[];
  const feed=createAchievementFeed(w,n=>{if(n)notifications.push(n.detail);});
  w.progress.visited=Object.keys(regions);
  for(const sea of Object.values(regions))for(const exit of sea.exits)
    if(exit.id!=='引航水道'&&exit.id!=='鲸背灯')w.progress.lights[exit.id]='lit';
  delete w.progress.lights['鲸背灯'];
  assert.ok(depart(w));
  const beacon=regions['白夜海'].places.find(place=>place.id==='鲸背灯')!;
  Object.assign(w.ship,{region:'白夜海',point:beacon.point});w.ship.voyage.ms=2000;
  assert.ok(flash(w));feed.sync(w);feed.sync(w);
  assert.equal(w.progress.won,true);
  assert.match(victoryRecord(w.progress)?.detail??'',/26.*40.*原海图/);
  assert.equal(notifications.length,1);assert.match(notifications[0],/26.*40/);
  dockAtPilotHarbor(w);
  for(let i=0;i<19;i++){
    const chapter=questJournal(w).filter(q=>q.kind==='main').at(-1)!;
    assert.notEqual(chapter.id,'main-world');
    w.progress.quests[chapter.id]='claimed';
  }
  creditQuestRewards(w);
  const before=[w.ship.coins,w.ship.inventory.sailfish];
  assert.ok(acceptQuest(w,'main-world'));assert.ok(claimQuest(w,'main-world'));
  assert.deepEqual([w.ship.coins,w.ship.inventory.sailfish],before);
  assert.ok(saveWorld(store,w));
  const loaded=loadWorld(store);
  assert.equal(loaded.progress.won,true);
  assert.equal(loaded.progress.quests['main-world'],'claimed');
  assert.deepEqual([loaded.ship.coins,loaded.ship.inventory.sailfish],before);
});

test('an earned but uncollected original finale pays once at a harbor after migration',()=>{
  const store=memory(),old=newWorld('normal');
  Object.assign(old.progress.quests,{'main-first':'claimed','main-inner':'claimed','main-four':'claimed','main-far':'claimed','main-world':'active'});
  recordOriginalChart(old);
  creditQuestRewards(old);
  store.setItem(autoKey,JSON.stringify(old));
  const w=loadWorld(store),coins=w.ship.coins;
  assert.ok(claimQuest(w,'original-world'));
  assert.equal(w.ship.coins,coins+8);
  assert.equal(claimQuest(w,'original-world'),false);
  assert.ok(saveWorld(store,w));
  const saved=loadWorld(store);
  assert.equal(saved.ship.coins,w.ship.coins);
  assert.equal(saved.progress.won,false);
  assert.equal(questJournal(saved).find(q=>q.id==='original-world')?.state,'claimed');
});

test('an old at-sea victory survives relocating the ship to an earlier island of that voyage',()=>{
  const store=memory(),w=newWorld('normal');
  Object.assign(w.progress.quests,{'main-first':'claimed','main-inner':'claimed','main-four':'claimed','main-far':'claimed','main-world':'active'});
  creditQuestRewards(w);
  assert.ok(depart(w));landAtQingfan(w);
  const islandCoins=w.ship.coins;
  store.setItem(islandKey,JSON.stringify(w));
  assert.ok(board(w));assert.ok(castOff(w));
  recordOriginalChart(w);
  w.ship.coins+=3;
  store.setItem(autoKey,JSON.stringify(w));
  const back=loadWorld(store);
  assert.equal(back.ship.berth,'青帆集');
  assert.equal(back.ship.coins,islandCoins);
  assert.equal(questJournal(back).find(q=>q.id==='original-world')?.state,'ready');
  assert.match(victoryRecord(back.progress)?.detail??'',/16\/26.*24\/40/);
  assert.ok(saveWorld(store,back));
  assert.equal(loadWorld(store).progress.originalWorldVictory,'earned');
});

test('a later island victory takes precedence over an earlier offshore snapshot of the same voyage',()=>{
  const store=memory(),w=newWorld('normal');
  Object.assign(w.progress.quests,{'main-first':'claimed','main-inner':'claimed','main-four':'claimed','main-far':'claimed'});
  assert.ok(depart(w));w.ship.voyage.ms=100;
  store.setItem(autoKey,JSON.stringify(w));
  w.ship.voyage.ms=200;recordOriginalChart(w);landAtQingfan(w);
  store.setItem(islandKey,JSON.stringify(w));
  const back=loadWorld(store);
  assert.equal(back.ship.berth,'青帆集');
  assert.equal(back.progress.originalWorldVictory,'earned');
  assert.match(victoryRecord(back.progress)?.detail??'',/16\/26.*24\/40/);
});

test('a collected chapter dispatch survives reload and an island rewind, then clears upon hand-in',()=>{
  const store=memory(),w=loadWorld(store);
  assert.ok(startGame(w,'normal'));
  Object.assign(w.progress.quests,{'main-first':'claimed','main-inner':'claimed','main-four':'claimed','main-far':'claimed'});
  assert.ok(depart(w));landAtQingfan(w);assert.ok(saveCheckpoint(store,w));
  assert.ok(board(w));assert.ok(castOff(w));dockAtPilotHarbor(w);
  assert.ok(acceptQuest(w,'main-north-post'));
  function call(world:World,port:string){
    assert.ok(depart(world));
    const quay=portLocation(port);
    Object.assign(world.ship,{region:quay.region,point:quay.place.point,latch:null});
    assert.ok(arrive(world,port));
  }
  call(w,'松门港');assert.ok(saveWorld(store,w));
  const back=loadCheckpoint(store,loadWorld(store))!;
  assert.ok(board(back));assert.ok(castOff(back));dockAtPilotHarbor(back);
  back.progress.crossings.push('石拱灯');
  call(back,'钟楼港');assert.ok(claimQuest(back,'main-north-post'));
  assert.ok(saveWorld(store,back));
  assert.equal(loadWorld(store).progress.quests['main-north-post'],'claimed');
});

test('rewinding the island mail preserves the completed quest and its payout',()=>{
  const store=memory(), w=loadWorld(store);
  assert.ok(startGame(w,'normal'));
  assert.ok(depart(w));
  landAtQingfan(w);
  assert.ok(acceptQuest(w,'side-qingfan'));
  assert.ok(saveCheckpoint(store,w));
  assert.ok(mail(w,'market'));
  assert.ok(saveWorld(store,w));

  const current=loadWorld(store);
  assert.equal(current.progress.quests['side-qingfan'],'ready');
  assert.equal(current.ship.coins,3);
  const restored=loadCheckpoint(store,current);
  assert.ok(restored);
  assert.ok(!restored.ship.voyage.islandWork['青帆集']?.mail);
  assert.equal(restored.ship.coins,0);
  assert.ok(claimQuest(restored,'side-qingfan'));
  assert.equal(restored.ship.coins,2);
  assert.equal(restored.ship.inventory.sailfish,3);
  assert.ok(saveWorld(store,restored));
  const paid=loadCheckpoint(store,loadWorld(store));
  assert.ok(paid);
  assert.equal(paid.ship.coins,2);
  assert.equal(paid.ship.inventory.sailfish,3);
});

test('the notebook survives an older island checkpoint, cargo rewinds and the field guide pays once',()=>{
  const store=memory(),w=loadWorld(store),s=w.ship,quest='side-wildlife';
  const starterPlates=s.inventory.turtle;
  function encounter(kind:PassageKind,region:string){
    s.region=region;s.point=[820,500];
    const sea=regions[region];
    advancePassage(w,sea,s.point);
    s.voyage.passage!.active=[{kind,point:[...s.point],expiresAt:45000,...(kind==='cargo'?{cargoItem:'turtle' as const}:{})}];
    advancePassage(w,sea,s.point);
  }
  assert.ok(startGame(w,'normal'));assert.ok(depart(w));
  encounter('terns',village);
  landAtQingfan(w);assert.ok(saveCheckpoint(store,w));
  assert.ok(board(w));assert.ok(castOff(w));
  encounter('cargo','潮门湾');assert.ok(usePassageFind(w));
  for(const [kind,sea] of [['shoal','潮门湾'],['seals','冰镜湾'],['puffins','松门峡'],['whale','鲸脊海沟'],
    ['flyingFish','远星洋'],['turtles','珍珠浅湾'],['egrets','红树水巷']] as const)encounter(kind,sea);
  dockAtPilotHarbor(w);assert.ok(acceptQuest(w,quest));assert.ok(claimQuest(w,quest));
  assert.ok(saveWorld(store,w));
  const saved=loadWorld(store);
  assert.equal(saved.progress.sightings.length,9);
  assert.deepEqual(saved.progress.sightings,w.progress.sightings);
  assert.deepEqual([saved.ship.coins,saved.ship.inventory.turtle,saved.ship.inventory.dolphin],[6,starterPlates+1,1]);
  for(let i=0;i<2;i++){
    const restored=loadCheckpoint(store,loadWorld(store))!;
    assert.equal(restored.ship.berth,'青帆集');
    assert.deepEqual(restored.progress.sightings,w.progress.sightings);
    assert.equal(restored.progress.quests[quest],'claimed');
    assert.deepEqual([restored.ship.coins,restored.ship.inventory.turtle,restored.ship.inventory.dolphin],[5,starterPlates,1]);
    assert.ok(saveWorld(store,restored));
  }
  const fresh=resetWorld(store,loadWorld(store))!;
  assert.deepEqual(fresh.progress.sightings,[]);
  assert.equal(fresh.progress.quests[quest],undefined);
});

test('跨海域再次目击才记入当地，存档保留初见地，支线仍只算一种',()=>{
  const store=memory(),w=loadWorld(store),s=w.ship;
  assert.ok(startGame(w,'normal'));assert.ok(depart(w));
  function see(region:string,gap:number){
    s.region=region;s.point=[820,500];
    s.voyage.passage={random:42,remaining:100,bag:[],recent:[],active:[
      {kind:'shoal',point:[820+gap,500],expiresAt:45000},
    ]};
    advancePassage(w,regions[region],s.point);
  }
  see(village,0);
  see('潮门湾',180);
  assert.deepEqual(w.progress.sightings,[{kind:'shoal',region:village}]);
  see('潮门湾',0);
  see('北汊水道',0);
  see(village,0);
  dockAtPilotHarbor(w);
  assert.ok(acceptQuest(w,'side-wildlife'));
  assert.ok(saveWorld(store,w));
  const saved=loadWorld(store);
  assert.deepEqual(saved.progress.sightings,[{kind:'shoal',region:village,otherSeas:['内湾诸港']}]);
  assert.match(questJournal(saved).find(q=>q.id==='side-wildlife')!.progress,/1\/8/);
});

test('notebook migration keeps the original first sea and skips invalid entries independently',()=>{
  const store=memory(),world=newWorld('normal');
  const raw=JSON.parse(JSON.stringify(world));
  raw.progress.sightings=[{kind:'terns',region:village,otherSeas:['西湾','未知','东部外海',null]},null,{kind:'terns',region:'潮门湾'},
    {kind:'unknown',region:village},{kind:'seals',region:'未知海区'},{kind:'fisher',region:'潮门湾',otherSeas:['西湾']}];
  store.setItem(autoKey,JSON.stringify(raw));
  const loaded=loadWorld(store);
  assert.equal(loaded.id,world.id);
  assert.deepEqual(loaded.progress.sightings,[{kind:'terns',region:village},{kind:'fisher',region:'潮门湾'}]);
});

test('an island checkpoint credits only later payouts and preserves rewards spent before the snapshot',()=>{
  const store=memory(), w=loadWorld(store);
  const starterPlates=w.ship.inventory.turtle;
  assert.ok(startGame(w,'normal'));
  assert.ok(acceptQuest(w,'main-first'));
  assert.ok(depart(w));
  landAtQingfan(w);
  assert.ok(acceptQuest(w,'side-qingfan'));
  assert.ok(mail(w,'market'));
  assert.ok(claimQuest(w,'side-qingfan'));
  assert.ok(trade(w,'sailfish','sell'));
  assert.ok(saveCheckpoint(store,w));
  assert.ok(board(w));
  assert.ok(castOff(w));
  dockAtPilotHarbor(w);
  assert.ok(claimQuest(w,'main-first'));
  assert.ok(saveWorld(store,w));
  let current=loadWorld(store);
  assert.equal(current.ship.coins,8);

  for(let i=0;i<2;i++){
    const back=loadCheckpoint(store,current);
    assert.ok(back);
    assert.deepEqual(back.progress.quests,{'main-first':'claimed','side-qingfan':'claimed'});
    assert.equal(back.ship.coins,8);
    assert.equal(back.ship.inventory.turtle,starterPlates+1);
    assert.equal(back.ship.inventory.sailfish,2);
    assert.ok(saveWorld(store,back));
    current=loadWorld(store);
  }

  assert.ok(trade(current,'turtle','sell'));
  for(let i=0;i<3;i++)assert.ok(trade(current,'breaker','buy'));
  assert.ok(saveCheckpoint(store,current));
  assert.ok(saveWorld(store,current));
  const afterSpending=loadCheckpoint(store,loadWorld(store));
  assert.ok(afterSpending);
  assert.equal(afterSpending.ship.coins,0);
  assert.equal(afterSpending.ship.inventory.breaker,3);
  assert.equal(afterSpending.ship.inventory.turtle,starterPlates);
  assert.equal(afterSpending.ship.inventory.sailfish,2);
  assert.equal(claimQuest(afterSpending,'side-qingfan'),false);
});

test('a stale second claim cannot overwrite the winning save or reappear after starting a new world',()=>{
  const store=memory(), first=loadWorld(store);
  assert.ok(startGame(first,'normal'));
  assert.ok(acceptQuest(first,'main-first'));
  assert.ok(depart(first));
  dockAtPilotHarbor(first);
  assert.ok(saveWorld(store,first));
  const second=loadWorld(store);
  assert.ok(claimQuest(first,'main-first'));
  assert.ok(saveWorld(store,first));
  assert.ok(claimQuest(second,'main-first'));
  assert.equal(saveWorld(store,second),false);
  const winner=loadWorld(store);
  assert.equal(winner.progress.quests['main-first'],'claimed');
  assert.equal(winner.ship.coins,2);
  assert.equal(winner.ship.inventory.turtle,2);

  assert.ok(resetWorld(store,winner));
  assert.equal(saveWorld(store,first),false);
  const fresh=loadWorld(store);
  assert.deepEqual(fresh.progress.quests,{});
  assert.deepEqual(fresh.ship.credited,['outfit/starter-sails','outfit/starter-shield']);
  assert.equal(fresh.ship.coins,0);
  assert.equal(fresh.ship.inventory.turtle,1);
});

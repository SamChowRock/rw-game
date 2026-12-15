import assert from 'node:assert/strict';
import test from 'node:test';
import { distance, isShipwright, portLocation, regions, village, westBayLamp } from '../src/world/atlas.ts';
import { arrive, board, castOff, depart, handover, handoverAtIsland, newWorld } from '../src/world/harbor.ts';
import { acceptQuest, claimQuest, questJournal } from '../src/world/quests.ts';
import { beaconWindow, flash, rescue, step } from '../src/world/sailing.ts';
import { abandonRequest, advanceRequests, ferryOffer, handleRequest, hasMeteorologist, passengerGuide, passengerPreview, passengerSummary, requestCue, restoreRequests, toggleFerry } from '../src/world/sea-requests.ts';
import { clearWater } from '../src/world/sea-passengers.ts';
import { isMapped } from '../src/world/survey.ts';
import { loadWorld, saveWorld } from '../src/world/storage.ts';
import { windFor } from '../src/world/wind.ts';
import type { World } from '../src/world/types.ts';

function atPort(port='潮门港'){
  const w=newWorld('normal'),{region,place}=portLocation(port);
  w.progress.visited.push(region);
  w.progress.ports.push(port);
  w.progress.tutorial=true;
  w.progress.quests['main-first']='claimed';
  w.ship.credited.push('quest/main-first');
  Object.assign(w.ship,{point:[...place.point],region,berth:port,lastPort:port});
  return w;
}
function underway(port='潮门港'){
  const w=atPort(port);
  assert.ok(depart(w));
  return w;
}
function saveAndResume(w:World){
  const items=new Map<string,string>();
  const store:Storage={get length(){return items.size;},key:n=>[...items.keys()][n]??null,clear:()=>items.clear(),
    getItem:k=>items.get(k)??null,setItem:(k,v)=>{items.set(k,v);},removeItem:k=>{items.delete(k);}};
  assert.ok(saveWorld(store,w));
  const next=loadWorld(store);
  assert.equal(next.id,w.id);
  return next;
}
function moveTo(w:World,id:string){
  const s=w.ship;
  const site=regions[s.region].places.find(p=>p.id===id)!;
  s.point=[...site.point];s.latch=null;
  return site;
}
function ashore(w:World,id:string){
  moveTo(w,id);
  Object.assign(w.ship,{phase:'ashore',berth:id});
}
function pickUp(w:World,id:string){
  const raft=moveTo(w,id);
  const info=passengerPreview(w,raft)!;
  assert.ok(rescue(w));
  return info;
}
test('外海普通救生圈固定分配六类乘客，船匠与西湾守灯人保留原有身份',()=>{
  const w=underway(),names=new Set<string>();
  let count=0;
  for(const r of Object.values(regions)){
    w.ship.region=r.id;
    for(const raft of r.places.filter(p=>p.kind==='raft')){
      const role=passengerPreview(w,raft);
      if(isShipwright(raft)||r.id===village){assert.equal(role,undefined);continue;}
      names.add(role!.name);
      assert.deepEqual(passengerPreview(w,raft),role);
      count++;
    }
  }
  assert.equal(count,95);
  assert.deepEqual([...names],['老水手','渔夫','气象员','制图师','商人','灯塔学徒']);
});
test('老水手标出实测避礁线，渔夫优先指向最近的货匣或渔舟，交接清空指路',()=>{
  const w=underway(),s=w.ship;
  assert.equal(pickUp(w,'潮门湾/raft/1').name,'老水手');
  const lane=passengerGuide(w)!.path!;
  assert.ok(clearWater(w,lane[0],lane[1]));
  assert.ok(isMapped(w.progress,s.region,lane[1]));
  assert.equal(pickUp(w,'潮门湾/raft/2').name,'渔夫');
  s.voyage.passage={bag:[],recent:[],remaining:300,random:1,active:[
    {point:[950,1000],kind:'cargo',expiresAt:1000},{point:[900,1000],kind:'fisher',expiresAt:1000}]};
  assert.deepEqual(passengerGuide(w)!.point,[900,1000]);
  s.voyage.passage.active.pop();
  assert.match(passengerSummary(w),/货匣/);
  assert.equal(handover(w),2);
  assert.equal(passengerGuide(w),undefined);
  assert.equal(passengerSummary(w),'');
});
test('气象员在友岛读档后仍能预报，制图师只补缺失的当地格子',()=>{
  const w=underway();
  assert.equal(pickUp(w,'潮门湾/raft/5').name,'气象员');
  assert.ok(hasMeteorologist(w));
  ashore(w,'青帆集');
  const saved=saveAndResume(w);
  assert.ok(hasMeteorologist(saved));
  assert.equal(passengerSummary(saved),'气象员预报 J');
  assert.ok(handoverAtIsland(saved));
  assert.equal(hasMeteorologist(saved),false);
  const other=underway('北汊口');
  assert.equal(pickUp(other,'北汊水道/raft/1').name,'制图师');
  assert.equal(Object.keys(other.progress.charts['北汊水道'].cells).length,64);
  assert.match(other.ship.message,/补绘北汊水道/);
  assert.equal(rescue(other),false);
});
test('商人指定的港口在登船前显示，误投只有基本奖励',()=>{
  for(const destination of ['回湾渡','北汊口']){
    const w=underway('北汊口');
    assert.equal(pickUp(w,'北汊水道/raft/2').port,'回湾渡');
    assert.match(passengerSummary(w),/回湾渡/);
    moveTo(w,destination);
    assert.ok(arrive(w,destination));
    assert.equal(w.ship.coins,destination==='回湾渡'?4:1);
    assert.equal(w.ship.voyage.score,300);
  }
});
test('学徒与电鳐叠加，普通航标不采用教学偏移，交接后绿区复原',()=>{
  const w=underway('北汊口'),s=w.ship;
  const base=beaconWindow(s);
  assert.equal(pickUp(w,'北汊水道/raft/3').name,'灯塔学徒');
  assert.deepEqual(beaconWindow(s),{window:base.window+250,perfect:base.perfect});
  s.charge=true;
  assert.equal(beaconWindow(s).window,base.window+650);
  moveTo(w,'北风灯');
  assert.equal(flash(w,0),false);
  s.voyage.ms=300;
  assert.ok(flash(w));
  assert.equal(s.aboard,0);
  assert.deepEqual(beaconWindow(s),base);
  const starter=underway('西湾邮埠');
  moveTo(starter,westBayLamp.id);
  assert.ok(flash(starter,0));
  assert.equal(starter.progress.lights[westBayLamp.id],'perfect');
});

function offer(seed:number){
  const w=underway(),s=w.ship;
  Object.assign(s,{point:[900,1000],seed,heading:0,speed:30});
  w.progress.lights['北风灯']='lit';
  w.progress.requestDelay=0;
  advanceRequests(w,50,true);
  const cue=requestCue(w)!;
  assert.equal(cue.stage,'offer');
  assert.equal(cue.ready,false);
  assert.equal(handleRequest(w),false);
  s.point=[...cue.point!];
  assert.equal(requestCue(w)!.ready,true);
  return w;
}
test('航时和刷新间隔跨港保留，路过不会接单，暂停和西湾不生成委托',()=>{
  const w=underway(),s=w.ship;
  s.point=[900,1000];s.anchorUntil=10000;
  step(w,1000);
  assert.equal(w.progress.requestDelay,89000);
  s.phase='paused';step(w,5000);s.phase='sailing';
  moveTo(w,'风口渡');assert.ok(arrive(w,'风口渡'));
  const next=saveAndResume(w);
  assert.ok(depart(next));
  assert.equal(next.progress.requestDelay,89000);
  const starter=underway('西湾邮埠');
  advanceRequests(starter,180000,true);
  assert.equal(requestCue(starter),undefined);
  const skipped=offer(4);
  assert.ok(skipped.progress.requestDelay!>=120000&&skipped.progress.requestDelay!<=210000);
  skipped.ship.voyage.ms+=45000;
  advanceRequests(skipped,45000,true);
  assert.equal(requestCue(skipped),undefined);
  assert.equal(windFor(skipped).fullDrive,30);
  assert.equal(skipped.ship.coins,0);
});
test('拖带商船时推进上限减少两成，靠港收款一次，放弃恢复原速',()=>{
  for(const cancel of [false,true]){
    const w=offer(4);
    assert.ok(handleRequest(w));
    assert.equal(requestCue(w)!.kind,'tow');
    assert.equal(windFor(w).fullDrive,24);
    assert.equal(w.ship.speed,24);
    assert.equal(handleRequest(w),false);
    ashore(w,'青帆集');
    const next=saveAndResume(w);
    assert.equal(requestCue(next)?.kind,'tow');
    assert.ok(board(next));assert.ok(castOff(next));
    assert.equal(windFor(next).fullDrive,24);
    if(cancel){
      assert.ok(abandonRequest(next));
      assert.equal(windFor(next).fullDrive,30);
      assert.equal(abandonRequest(next),false);
    }
    moveTo(next,'风口渡');assert.ok(arrive(next,'风口渡'));
    assert.equal(next.ship.coins,cancel?0:4);
    assert.equal(windFor(next).fullDrive,30);
  }
});
test('求救信和残图只标出一片搜索区，显出目标后仍需靠近，单次结算',()=>{
  for(const seed of [0,1]){
    const w=offer(seed),s=w.ship;
    s.supplies=18;
    assert.ok(handleRequest(w));
    const clue=requestCue(w)!;
    assert.equal(clue.stage,'search');
    const job=s.voyage.requests!.job!;
    if(job.kind!=='chart'&&job.kind!=='letter')assert.fail('缺少搜索任务');
    const offset=distance(clue.point!,job.point);
    assert.ok(offset>65&&offset<=clue.radius!);
    s.point=[job.point[0]+60,job.point[1]];
    advanceRequests(w,50,true);
    assert.equal(requestCue(w)!.stage,'target');
    assert.equal(handleRequest(w),false);
    s.point=job.point;
    assert.ok(handleRequest(w));
    assert.equal(handleRequest(w),false);
    assert.equal(requestCue(w),undefined);
    assert.deepEqual([s.supplies,s.coins,s.aboard],seed?[18,0,1]:[26,1,0]);
  }
});
test('引领邮船必须通过委托所指的亮灯航口，换班必须送对灯塔',()=>{
  const escort=offer(3),s=escort.ship;
  assert.ok(handleRequest(escort));
  assert.equal(requestCue(escort)!.kind,'escort');
  Object.assign(s,{point:[1000,1],heading:-Math.PI/2,helm:-Math.PI/2,speed:30,anchorUntil:10000,seed:1});
  step(escort,100);
  assert.equal(s.region,'北汊水道');
  assert.equal(s.coins,3);
  assert.equal(requestCue(escort),undefined);
  for(const cancel of [false,true]){
    const w=offer(5);
    assert.ok(handleRequest(w));
    assert.equal(w.ship.aboard,1);
    if(cancel)assert.ok(abandonRequest(w));
    moveTo(w,'北风灯');
    assert.ok(flash(w));
    assert.deepEqual([w.ship.aboard,w.ship.coins],[0,cancel?1:4]);
  }
});
test('不足人数的友岛任务可预约等量渡客，交接照常计印记但不重复刷钱和分数',()=>{
  for(const [port,island,quest,n,aid] of [
    ['北汊口','杉木坞','side-shanmu',1,'patchHull'],
    ['暮湾渡','双桅埠','side-shuangwei',2,'rescueBoat'],
  ] as const){
    const w=underway(port),s=w.ship,p=w.progress;
    ashore(w,island);assert.ok(acceptQuest(w,quest));
    assert.ok(board(w));assert.ok(castOff(w));
    moveTo(w,port);assert.ok(arrive(w,port));
    assert.equal(ferryOffer(w),undefined);
    p.rescued.push(...regions[s.region].places.filter(p=>p.kind==='raft').map(p=>p.id));
    assert.match(questJournal(w).find(q=>q.id===quest)!.hint,/预约渡客/);
    assert.ok(toggleFerry(w));assert.ok(toggleFerry(w));assert.ok(toggleFerry(w));
    const next=saveAndResume(w);
    assert.ok(ferryOffer(next)!.booked);
    assert.ok(depart(next));
    assert.equal(next.ship.aboard,n);
    const before=next.ship.coins;
    ashore(next,island);assert.ok(handoverAtIsland(next));
    assert.equal(next.ship.coins,before);
    assert.equal(next.ship.voyage.score,0);
    assert.equal(next.ship.voyage.delivered,n);
    assert.equal(next.ship.voyage.doubleDelivery,n===2);
    assert.ok(claimQuest(next,quest));
    assert.ok(next.progress.aids.includes(aid));
  }
});
test('坏的搜索坐标或冷却值单独清除，其他角色与普通存档仍保留',()=>{
  const w=offer(0);
  assert.ok(handleRequest(w));
  const job=w.ship.voyage.requests!.job!;
  if(job.kind!=='chart')assert.fail();
  job.point=[Infinity,1];
  w.progress.requestDelay=-1;
  pickUp(w,'潮门湾/raft/5');
  restoreRequests(w);
  assert.equal(requestCue(w),undefined);
  assert.ok(hasMeteorologist(w));
  assert.equal(w.progress.requestDelay,undefined);
});

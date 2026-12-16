import assert from 'node:assert/strict';
import test from 'node:test';
import { portLocation, regions } from '../src/world/atlas.ts';
import { arrive, board, castOff, depart, fit, goAshore, newWorld, startGame } from '../src/world/harbor.ts';
import { addPlaytime } from '../src/world/logbook.ts';
import { cast, flash, moor } from '../src/world/sailing.ts';
import {
  hasCheckpoint, isCurrentWorld, loadCheckpoint, loadWorld, recoverWorld, recoveryInfo, resetWorld,
  saveCheckpoint, saveClock, saveWorld, stageClockOnExit, stageWorldOnExit, syncSavedClock,
} from '../src/world/storage.ts';

const auto='fog-harbor-world-v1',backup='fog-harbor-world-backup-v1',manual='fog-harbor-world-island-v1';
function memory():Storage {
  const data=new Map<string,string>();
  return {get length(){return data.size;},key:i=>[...data.keys()][i]??null,clear:()=>data.clear(),
    getItem:key=>data.get(key)??null,setItem:(key,value)=>{data.set(key,value);},removeItem:key=>{data.delete(key);}};
}
function island(store:Storage){
  const w=loadWorld(store);
  startGame(w,'hard');
  const r=regions['潮门湾'],port=r.places.find(p=>p.id==='青帆集')!;
  w.progress.visited.push(r.id);
  Object.assign(w.ship,{region:r.id,phase:'ashore',berth:port.id,point:[...port.point],coins:143});
  assert.ok(saveWorld(store,w));
  return w;
}

test('损坏的自动档不会在标题页、退出或普通写档时被覆盖，确认后能恢复同局完整备份',()=>{
  const store=memory(),w=island(store);
  w.ship.coins+=12;
  assert.ok(saveWorld(store,w));
  const broken='{"version":1,';
  store.setItem(auto,broken);
  const blocked=loadWorld(store);
  assert.equal(recoveryInfo(blocked)?.source,'backup');
  assert.equal(recoveryInfo(blocked)?.place,'青帆集');
  assert.equal(blocked.ship.phase,'setup');
  assert.equal(saveWorld(store,blocked),false);
  assert.equal(stageWorldOnExit(store,blocked),false);
  assert.equal(store.getItem(auto),broken);
  const restored=recoverWorld(store,blocked);
  assert.ok(restored);
  assert.equal(restored.id,w.id);
  assert.equal(restored.ship.coins,155);
  assert.equal(restored.ship.difficulty,'hard');
  assert.equal(recoveryInfo(restored),undefined);
  assert.ok(Array.from({length:store.length},(_,i)=>store.getItem(store.key(i)!)).includes(broken));
  assert.equal(loadWorld(store).ship.coins,155);
  assert.equal(recoverWorld(store,blocked),null);
});

test('旧版自动档不可读时可找回同局旧友岛档，其他局的备份和旧友岛档不可用',()=>{
  const store=memory(),w=island(store);
  assert.ok(saveCheckpoint(store,w));
  store.removeItem(backup);
  const old=JSON.parse(store.getItem(auto)!);
  delete old.progress.practice;
  store.setItem(auto,JSON.stringify(old));
  const blocked=loadWorld(store);
  assert.equal(recoveryInfo(blocked)?.source,'island');
  const back=recoverWorld(store,blocked);
  assert.ok(back);
  assert.equal(back.ship.coins,143);
  assert.ok(hasCheckpoint(store,back));
  old.id='另一个档案';
  store.setItem(auto,JSON.stringify(old));
  const wrong=loadWorld(store);
  assert.equal(recoveryInfo(wrong)?.source,undefined);
  assert.ok(recoveryInfo(wrong));
  assert.equal(recoverWorld(store,wrong),null);
  assert.equal(store.getItem(auto),JSON.stringify(old));
});

test('没有可恢复记录也要保留原始文本，只有明确重开才能替换，不接受旧页面重开',()=>{
  const store=memory(),broken='not JSON';
  store.setItem(auto,broken);
  const first=loadWorld(store),second=loadWorld(store);
  assert.ok(recoveryInfo(first));
  assert.equal(store.getItem(auto),broken);
  assert.equal(saveWorld(store,first),false);
  const fresh=resetWorld(store,first,'easy');
  assert.ok(fresh);
  assert.equal(loadWorld(store).ship.difficulty,'easy');
  assert.equal(resetWorld(store,second,'hard'),null);
  assert.equal(isCurrentWorld(store,second),false);
  assert.equal(loadWorld(store).id,fresh.id);
  assert.equal(JSON.parse(store.getItem(backup)!).id,fresh.id);
});

test('恢复不能越过其他标签页的保存，原档无法归档时拒绝恢复和重开',()=>{
  const store=memory(),w=island(store),broken='broken';
  store.setItem(auto,broken);
  const blocked=loadWorld(store);
  const write=store.setItem;
  store.setItem=(key,raw)=>{
    if(key!==auto)throw Error('quota');
    write(key,raw);
  };
  assert.equal(recoverWorld(store,blocked),null);
  assert.equal(resetWorld(store,blocked,'normal'),null);
  assert.equal(store.getItem(auto),broken);
  store.setItem=write;
  store.setItem(auto,JSON.stringify(w));
  assert.equal(recoverWorld(store,blocked),null);
  assert.equal(loadWorld(store).ship.coins,143);
});

test('确认开新局后不再提供旧局备份或旧友岛记录',()=>{
  const store=memory(),w=island(store);
  assert.ok(saveCheckpoint(store,w));
  const fresh=resetWorld(store,w,'easy')!;
  assert.equal(store.getItem(manual),null);
  store.setItem(auto,'broken');
  const restored=recoverWorld(store,loadWorld(store));
  assert.ok(restored);
  assert.equal(restored.id,fresh.id);
  assert.equal(restored.ship.coins,0);
});

test('合法旧自动档优先于其他局的副本',()=>{
  const store=memory();island(store);
  const legacy=newWorld('easy');
  store.setItem(auto,JSON.stringify(legacy));
  assert.equal(loadWorld(store).id,legacy.id);
});

test('等风时只写一条计时记录，续玩恢复计时，下一次完整保存会合并时钟',()=>{
  const store=memory(),w=island(store);
  const write=store.setItem,writes:string[]=[];
  const full=store.getItem(auto);
  store.setItem=(key,raw)=>{writes.push(key);write(key,raw);};
  w.ship.berthMs=23456.25;
  w.progress.playtime={totalMs:26456.25,chapters:[3000,23456.25]};
  assert.ok(saveClock(store,w));
  assert.deepEqual(writes,['fog-harbor-world-clock-v1']);
  assert.equal(store.getItem(auto),full);
  const resumed=loadWorld(store);
  assert.equal(resumed.ship.berthMs,w.ship.berthMs);
  assert.deepEqual(resumed.progress.playtime,w.progress.playtime);
  assert.ok(saveWorld(store,resumed));
  assert.equal(store.getItem(writes[0]),null);
  assert.equal(JSON.parse(store.getItem(auto)!).ship.berthMs,w.ship.berthMs);
  assert.deepEqual(loadWorld(store).progress.playtime,w.progress.playtime);
});

test('纯计时不会挤掉其他标签页，真实进度更新后不能再用旧页写时钟',()=>{
  const store=memory(),w=island(store),other=loadWorld(store);
  w.ship.berthMs=30000;
  w.progress.playtime={totalMs:50000,chapters:[50000]};
  assert.ok(saveClock(store,w));
  assert.ok(isCurrentWorld(store,other));
  other.ship.berthMs=2500;
  other.progress.playtime={totalMs:10000,chapters:[10000]};
  assert.ok(saveClock(store,other));
  assert.equal(loadWorld(store).ship.berthMs,30000);
  assert.equal(loadWorld(store).progress.playtime?.totalMs,50000);
  other.ship.coins++;
  assert.ok(saveWorld(store,other));
  assert.equal(saveClock(store,w),false);
  assert.equal(loadWorld(store).ship.coins,144);
});

test('切回原页同步等风和累计时长，随后连续保存不会从旧画面回写短时钟',()=>{
  const store=memory(),other=island(store),point=loadWorld(store),live=structuredClone(point);
  addPlaytime(other,60000,1);other.ship.berthMs=42000;
  assert.ok(saveClock(store,other));
  assert.ok(isCurrentWorld(store,point));
  assert.ok(syncSavedClock(store,point,live));
  assert.equal(live.ship.berthMs,42000);
  assert.equal(live.progress.playtime?.totalMs,60000);
  assert.equal(syncSavedClock(store,point,live),false);
  assert.equal(live.ship.coins,143);
  for(const total of [61000,62000]){
    addPlaytime(live,1000,1);
    live.ship.coins++;
    Object.assign(point,structuredClone(live));
    assert.ok(saveWorld(store,point));
    assert.equal(loadWorld(store).progress.playtime?.totalMs,total);
  }
});

test('跨页同步只更新时钟，出海未存下的首胜、章节和船况不会写进存档点',()=>{
  const store=memory(),other=island(store),point=loadWorld(store),live=structuredClone(point);
  assert.ok(board(live));assert.ok(castOff(live));
  live.progress.won=true;live.progress.quests['main-first']='claimed';
  live.progress.playtime={totalMs:50000,chapters:[45000,5000],victoryMs:45000};
  addPlaytime(other,30000,0);other.ship.berthMs=21000;
  assert.ok(saveClock(store,other));
  syncSavedClock(store,point,live);
  assert.deepEqual(live.progress.playtime,{totalMs:50000,chapters:[45000,5000],victoryMs:45000});
  addPlaytime(other,30000,0);
  assert.ok(saveClock(store,other));
  assert.ok(syncSavedClock(store,point,live));
  assert.equal(live.progress.playtime.victoryMs,45000);
  assert.equal(live.progress.playtime.totalMs,60000);
  assert.equal(live.ship.phase,'sailing');
  assert.equal(live.ship.berthMs,0);
  assert.equal(point.ship.berthMs,21000);
  assert.equal(point.progress.won,false);
  assert.deepEqual(point.progress.playtime,{totalMs:60000,chapters:[60000]});
  assert.equal(point.progress.quests['main-first'],undefined);
});

test('整档写入和退出交接都不会丢掉另一页已保存的更长计时',()=>{
  for(const scenario of ['save','exit','previous-exit']){
    const store=memory(),first=island(store),point=loadWorld(store),live=structuredClone(point);
    addPlaytime(first,60000,0);first.ship.berthMs=52000;
    assert.ok(saveClock(store,first));
    addPlaytime(live,1000,0);live.ship.coins++;
    Object.assign(point,structuredClone(live));
    if(scenario==='save'){
      assert.ok(saveWorld(store,point));
      Object.assign(point,structuredClone(live));
      point.ship.message='船况更新';
      assert.ok(saveWorld(store,point));
    }else if(scenario==='exit')assert.ok(stageWorldOnExit(store,point));
    else store.setItem('fog-harbor-world-exit/previous',JSON.stringify({
      base:{auto:store.getItem(auto),manual:null},raw:JSON.stringify(point),
    }));
    const loaded=loadWorld(store);
    assert.equal(loaded.ship.coins,144);
    assert.equal(loaded.progress.playtime?.totalMs,60000,scenario);
    assert.equal(loaded.ship.berthMs,52000,scenario);
    assert.equal(JSON.parse(store.getItem(backup)!).progress.playtime.totalMs,60000);
  }
});

test('纯计时从退出页交接到下次读档，未变更时不写，不会抢占其他标签的进度',()=>{
  const store=memory(),leaving=island(store),current=loadWorld(store);
  const write=store.setItem,keys:string[]=[];
  store.setItem=(key,raw)=>{keys.push(key);write(key,raw);};
  assert.ok(stageClockOnExit(store,leaving));
  assert.deepEqual(keys,[]);
  addPlaytime(leaving,1525,0);leaving.ship.berthMs=1325;
  assert.ok(stageClockOnExit(store,leaving));
  assert.equal(keys.length,1);
  assert.match(keys[0],/^fog-harbor-world-exit\//);
  assert.ok(store.getItem(keys[0])!.length<500);
  const resumed=loadWorld(store);
  assert.equal(resumed.progress.playtime?.totalMs,1525);
  assert.equal(resumed.ship.berthMs,1325);
  assert.equal(store.getItem(keys[0]),null);
  assert.ok(isCurrentWorld(store,current));
  assert.ok(syncSavedClock(store,current,structuredClone(current)));
  assert.equal(current.progress.playtime?.totalMs,1525);
  current.ship.coins++;
  assert.ok(saveWorld(store,current));
  assert.equal(stageClockOnExit(store,leaving),false);
});

test('同时收到退出计时和整档交接时保留最新时长与船况',()=>{
  const store=memory(),a=island(store),b=loadWorld(store),c=loadWorld(store);
  a.ship.coins++;
  assert.ok(stageWorldOnExit(store,a));
  addPlaytime(b,4000,0);
  assert.ok(stageClockOnExit(store,b));
  addPlaytime(c,1000,0);
  assert.ok(stageClockOnExit(store,c));
  const next=loadWorld(store);
  assert.equal(next.ship.coins,144);
  assert.equal(next.progress.playtime?.totalMs,4000);
  assert.equal(JSON.parse(store.getItem(backup)!).progress.playtime.totalMs,4000);
});

test('浏览器恢复已做整档退出交接的页面，仍记得交接时合并的更长时钟',()=>{
  const store=memory(),other=island(store),point=loadWorld(store),live=structuredClone(point);
  addPlaytime(other,60000,0);
  assert.ok(saveClock(store,other));
  live.ship.coins++;
  Object.assign(point,structuredClone(live));
  assert.ok(stageWorldOnExit(store,point));
  assert.equal(loadWorld(store).progress.playtime?.totalMs,60000);
  Object.assign(point,structuredClone(live));
  assert.ok(isCurrentWorld(store,point));
  assert.ok(syncSavedClock(store,point,live));
  assert.equal(live.progress.playtime?.totalMs,60000);
});

test('运行状态的非有限等风时间不能覆盖最后一份有效时钟',()=>{
  const store=memory(),w=island(store);
  addPlaytime(w,12000,0);w.ship.berthMs=10000;
  assert.ok(saveClock(store,w));
  const previous=store.getItem('fog-harbor-world-clock-v1');
  addPlaytime(w,500,0);w.ship.berthMs=Number.NaN;
  assert.equal(saveClock(store,w),false);
  assert.equal(stageClockOnExit(store,w),false);
  assert.equal(store.getItem('fog-harbor-world-clock-v1'),previous);
  assert.equal(loadWorld(store).progress.playtime?.totalMs,12000);
});

test('旧版海上档迁回港口或友岛后仅写轻量时钟，刷新仍从已累计时间继续',()=>{
  for(const withIsland of [false,true]){
    const store=memory(),old=island(store);
    delete old.progress.playtime;
    delete old.ship.voyage.log;
    if(withIsland)store.setItem(manual,JSON.stringify(old));
    assert.ok(board(old));assert.ok(castOff(old));
    old.ship.voyage.ms=1234;
    const raw=JSON.stringify(old);
    store.setItem(auto,raw);
    const back=loadWorld(store);
    assert.equal(back.ship.phase,withIsland?'ashore':'port');
    addPlaytime(back,60000,1);
    if(withIsland)back.ship.berthMs=57000;
    assert.ok(saveClock(store,back));
    assert.equal(store.getItem(auto),raw);
    const resumed=loadWorld(store);
    assert.deepEqual(resumed.progress.playtime,{totalMs:60000,chapters:[0,60000],partial:true});
    assert.equal(resumed.ship.berthMs,withIsland?57000:0);
    addPlaytime(resumed,3000,1);
    assert.ok(saveClock(store,resumed));
    assert.equal(loadWorld(store).progress.playtime?.totalMs,63000);
  }
});

test('旧版海上档此前迁回港口留下的随机种子时钟仍可读，正式港存档严格核对航次',()=>{
  const store=memory(),old=newWorld('normal');
  delete old.progress.playtime;
  old.ship.seed=1;
  assert.ok(depart(old));
  store.setItem(auto,JSON.stringify(old));
  const playtime={partial:true,totalMs:73000,chapters:[73000]};
  const clock={id:old.id,seed:9,berth:old.ship.lastPort,voyageMs:0,berthMs:0,playtime};
  store.setItem('fog-harbor-world-clock-v1',JSON.stringify(clock));
  const back=loadWorld(store);
  assert.equal(back.ship.phase,'port');
  assert.deepEqual(back.progress.playtime,playtime);
  assert.ok(saveWorld(store,back));
  clock.seed=back.ship.seed===1?2:1;
  clock.playtime={partial:true,totalMs:81000,chapters:[81000]};
  store.setItem('fog-harbor-world-clock-v1',JSON.stringify(clock));
  assert.equal(loadWorld(store).progress.playtime?.totalMs,73000);
});

test('旧档缺计时时沿用同局已有用时，不能用友岛或备份覆盖船况、奖励和首胜',()=>{
  for(const source of [manual,backup]){
    const store=memory(),old=island(store);
    delete old.progress.playtime;
    old.ship.coins=198;
    const past=structuredClone(old);
    past.ship.coins=123;past.ship.berthMs=12000;
    past.progress.playtime={totalMs:92000,chapters:[92000],partial:true,victoryMs:71234};
    past.progress.trials=['anchor'];
    store.setItem(source,JSON.stringify(past));
    if(source===manual){
      assert.ok(board(old));assert.ok(castOff(old));
      old.ship.voyage.ms=1234;
    }
    store.setItem(auto,JSON.stringify(old));
    const back=loadWorld(store);
    assert.deepEqual(back.progress.playtime,{totalMs:92000,chapters:[92000],partial:true});
    assert.equal(back.ship.coins,source===manual?123:198);
    assert.equal(back.ship.berthMs,source===manual?12000:0);
    assert.equal(back.progress.trials,undefined);
    assert.equal(back.progress.won,false);
    assert.ok(saveWorld(store,back));
    assert.deepEqual(loadWorld(store).progress.playtime,back.progress.playtime);
  }
});

test('旧主档缺计时时，较短的独立时钟不能盖过同局备份或旧友岛档的累计用时',()=>{
  for(const source of [backup,manual]){
    const store=memory(),old=island(store);
    delete old.progress.playtime;
    old.ship.coins=198;
    store.setItem(auto,JSON.stringify(old));
    const past=structuredClone(old);
    past.ship.coins=123;past.ship.berthMs=12000;
    past.progress.playtime={totalMs:65000,chapters:[40000,25000],partial:true};
    store.setItem(source,JSON.stringify(past));
    const clock={id:old.id,seed:old.ship.seed,berth:old.ship.berth,voyageMs:old.ship.voyage.ms,
      berthMs:2500,playtime:{totalMs:2500,chapters:[0,2500],partial:true}};
    store.setItem('fog-harbor-world-clock-v1',JSON.stringify(clock));
    const back=loadWorld(store);
    assert.deepEqual(back.progress.playtime,past.progress.playtime);
    assert.equal(back.ship.berthMs,2500);
    assert.equal(back.ship.coins,198);
    clock.playtime={totalMs:70000,chapters:[40000,30000],partial:true};
    store.setItem('fog-harbor-world-clock-v1',JSON.stringify(clock));
    assert.deepEqual(loadWorld(store).progress.playtime,clock.playtime);
  }
});

test('读旧友岛档时保留最近尚未写盘的同局用时，船况和等风仍按友岛档恢复',()=>{
  const store=memory(),point=island(store);
  point.ship.berthMs=8000;
  assert.ok(saveCheckpoint(store,point));
  point.ship.coins=198;point.ship.berthMs=16000;
  point.progress.playtime={totalMs:100000,chapters:[40000,60000]};
  assert.ok(saveWorld(store,point));
  const live=structuredClone(point);
  addPlaytime(live,2200,1);
  live.ship.berthMs+=2200;
  const unrelated=structuredClone(live);
  unrelated.id+='-other';
  assert.deepEqual(loadCheckpoint(store,point,unrelated)?.progress.playtime,point.progress.playtime);
  live.progress.won=true;
  live.progress.playtime!.victoryMs=101000;
  const back=loadCheckpoint(store,point,live)!;
  assert.deepEqual(back.progress.playtime,{totalMs:102200,chapters:[40000,62200]});
  assert.equal(back.progress.won,false);
  assert.equal(back.ship.berthMs,8000);
  assert.equal(back.ship.coins,143);
  assert.ok(saveWorld(store,back));
  assert.deepEqual(loadWorld(store).progress.playtime,back.progress.playtime);
});

test('旧友岛无航次日志时从读档起记录挑战和收入，结算后回读不重复发奖',()=>{
  const store=memory(),old=newWorld('normal'),{region,place}=portLocation('潮门港');
  old.progress.tutorial=true;old.progress.quests['main-first']='claimed';
  old.progress.visited.push(region);old.progress.ports.push(place.id);old.progress.aids.push('seaBrake');
  old.ship.credited.push('quest/main-first');
  Object.assign(old.ship,{region,berth:place.id,lastPort:place.id,point:[...place.point],coins:10});
  assert.ok(fit(old,0,'seaBrake'));assert.ok(depart(old));
  const move=(w:typeof old,id:string)=>{
    w.ship.point=[...regions[region].places.find(p=>p.id===id)!.point];w.ship.latch=null;
  };
  move(old,'青帆集');
  assert.ok(moor(old));assert.ok(goAshore(old));
  delete old.ship.voyage.log;delete old.progress.playtime;
  Object.assign(old.ship.voyage,{ms:31000,lights:1});
  store.setItem(auto,JSON.stringify(old));store.setItem(manual,JSON.stringify(old));
  const w=loadWorld(store);
  assert.deepEqual(w.ship.voyage.log?.partial,{ms:31000,lights:1});
  assert.ok(board(w));assert.ok(castOff(w));
  move(w,'北风灯');assert.ok(cast(w,0));w.ship.voyage.ms+=2000;
  assert.ok(flash(w));move(w,'风口渡');assert.ok(arrive(w,'风口渡'));
  assert.deepEqual(w.progress.trials,['anchor']);
  assert.equal(w.ship.coins,11);
  assert.equal(w.ship.voyage.log?.coins,1);
  assert.ok(saveWorld(store,w));
  const again=loadCheckpoint(store,w)!;
  assert.equal(again.ship.coins,11);
  assert.equal(again.ship.voyage.log?.coins,11);
  assert.ok(board(again));assert.ok(castOff(again));move(again,'风口渡');assert.ok(arrive(again,'风口渡'));
  assert.equal(again.ship.coins,11);
  assert.equal(again.ship.voyage.log?.coins,0);
});

test('拒绝把无法回读的运行状态同时写入主档与备份，也不写入旧友岛档或退出交接',()=>{
  const store=memory(),w=island(store);
  const previous=store.getItem(auto);
  w.ship.used=Number.NaN;
  assert.equal(saveWorld(store,w),false);
  assert.equal(saveCheckpoint(store,w),false);
  assert.equal(stageWorldOnExit(store,w),false);
  assert.equal(store.getItem(manual),null);
  assert.equal(store.getItem(auto),previous);
  assert.equal(store.getItem(backup),previous);
  assert.equal(loadWorld(store).id,w.id);
});

test('过期或损坏的时钟不影响本局，存档损坏时也不能写时钟',()=>{
  const store=memory(),w=island(store),key='fog-harbor-world-clock-v1';
  const reading={id:w.id,seed:w.ship.seed,berth:w.ship.berth,voyageMs:0,berthMs:5000};
  for(const bad of ['bad',JSON.stringify({...reading,id:'old'}),JSON.stringify({...reading,seed:-1}),
    JSON.stringify({...reading,berthMs:-1,playtime:{totalMs:1000,chapters:'bad'}})]){
    store.setItem(key,bad);
    const loaded=loadWorld(store);
    assert.equal(loaded.id,w.id);
    assert.equal(loaded.ship.berthMs,0);
    assert.deepEqual(loaded.progress.playtime,w.progress.playtime);
  }
  store.setItem(auto,'bad');
  assert.equal(saveClock(store,loadWorld(store)),false);
});

test('备份写入失败保留上一份可读副本，读取被拒绝时不主动建档',()=>{
  const store=memory(),w=island(store),write=store.setItem;
  store.setItem=(key,raw)=>{if(key===backup)throw Error('quota');write(key,raw);};
  w.ship.coins+=8;
  assert.ok(saveWorld(store,w));
  assert.equal(loadWorld(store).ship.coins,151);
  store.setItem(auto,'broken');
  assert.equal(recoverWorld(store,loadWorld(store))?.ship.coins,143);
  const get=store.getItem;
  let unsaved=false;
  store.getItem=()=>{throw Error('denied');};
  loadWorld(store,()=>{unsaved=true;});
  assert.ok(unsaved);
  store.getItem=get;
  assert.equal(loadWorld(store).ship.coins,143);
});

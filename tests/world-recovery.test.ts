import assert from 'node:assert/strict';
import test from 'node:test';
import { regions } from '../src/world/atlas.ts';
import { newWorld, startGame } from '../src/world/harbor.ts';
import {
  hasCheckpoint, isCurrentWorld, loadWorld, recoverWorld, recoveryInfo, resetWorld,
  saveCheckpoint, saveClock, saveWorld, stageWorldOnExit,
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

import assert from 'node:assert/strict';
import test from 'node:test';
import { depart, fit, newWorld, slotQuantity } from '../src/world/harbor.ts';
import { applyOutfit, restoreOutfitPresets, saveOutfit } from '../src/world/outfit-presets.ts';
import { syncFittings } from '../src/world/ship-upgrades.ts';
import { loadCheckpoint, loadWorld, saveCheckpoint, saveWorld } from '../src/world/storage.ts';

function atPort(){
  const w=newWorld('normal');
  delete w.progress.pilotIntroPending;
  w.progress.pilotLessons={outfit:true};
  return w;
}

test('推荐方案按已开槽位调换装备，技能不重复占槽，不动库存和冷却',()=>{
  const w=atPort(),s=w.ship;
  s.inventory.sailfish=5;
  fit(w,0,'sailfish');fit(w,1,'cruise');
  s.readyAt.sailfish=8000;
  const stock={...s.inventory};
  assert.match(applyOutfit(w,'voyage'),/自动巡航.*旗鱼快帆 ×3/);
  assert.deepEqual(s.loadout,['cruise','sailfish']);
  assert.equal(slotQuantity(s,1),3);
  assert.deepEqual(stock,s.inventory);
  assert.equal(s.readyAt.sailfish,8000);
  const result=applyOutfit(w,'danger');
  assert.match(result,/海上补漏.*未学/);
  assert.deepEqual(s.loadout,['turtle','sailfish']);
  assert.equal(slotQuantity(s,1),3);
  assert.match(applyOutfit(w,'rescue'),/海豚救援哨.*缺/);
  assert.deepEqual(s.loadout,['turtle','sailfish']);
});

test('自定义方案记住各槽数量和空槽，升舱后的第三槽不受旧方案影响',()=>{
  const w=atPort(),s=w.ship;
  fit(w,0,'sailfish',1);
  assert.ok(saveOutfit(w,0));
  w.progress.blueprints.push('instrumentRack');syncFittings(w);
  fit(w,0,'cruise');fit(w,1,'sailfish',2);fit(w,2,'turtle');
  assert.ok(saveOutfit(w,1));
  applyOutfit(w,0);
  assert.deepEqual(s.loadout,['sailfish',null,'turtle']);
  assert.equal(slotQuantity(s,0),1);
  assert.ok(saveOutfit(w,0));
  s.inventory.sailfish=1;
  assert.match(applyOutfit(w,1),/库存.*1/);
  assert.deepEqual(s.loadout,['cruise','sailfish','turtle']);
  assert.equal(slotQuantity(s,1),1);
  s.inventory.sailfish=2;
  applyOutfit(w,1);
  assert.equal(slotQuantity(s,1),2);
  s.inventory.waterBag=2;
  applyOutfit(w,'voyage');
  assert.deepEqual(s.loadout,['cruise','sailfish','waterBag']);
  assert.equal(slotQuantity(s,2),2);
});

test('少货保留原槽，已有技能不复制。同类道具分装优先保障每个槽一件',()=>{
  const w=atPort(),s=w.ship;
  s.inventory.sailfish=4;
  fit(w,0,'sailfish',3);fit(w,1,'sailfish',1);saveOutfit(w,0);
  fit(w,0,'turtle');fit(w,1,'cruise');saveOutfit(w,1);
  s.inventory.sailfish=2;applyOutfit(w,0);
  assert.deepEqual(s.loadout,['sailfish','sailfish']);
  assert.deepEqual(s.slotReserves,[0,0]);
  fit(w,0,'cruise');s.inventory.turtle=0;
  assert.match(applyOutfit(w,1),/龟甲护板.*缺.*自动巡航/);
  assert.deepEqual(s.loadout,['cruise','sailfish']);
});

test('航行中不能换装或保存。友岛锁定余弹与拖艇，未改动的补回记录不丢失',()=>{
  const w=atPort(),s=w.ship;
  w.progress.blueprints.push('instrumentRack');syncFittings(w);
  w.progress.aids.push('rescueBoat');
  assert.ok(depart(w));
  const before=structuredClone(w);
  assert.equal(saveOutfit(w,0),false);
  assert.match(applyOutfit(w,'voyage'),/靠岸/);
  assert.deepEqual(w,before);
  Object.assign(s,{phase:'ashore',region:'潮门湾',berth:'青帆集',loadout:['flyingfish','rescueBoat','sailfish']});
  s.rounds[0]=2;
  s.voyage.towedSurvivor='西湾救生圈1';
  s.voyage.resupplySlots={2:{id:'sailfish',quantity:2}};
  assert.ok(saveOutfit(w,0));
  const result=applyOutfit(w,'voyage');
  assert.match(result,/余弹.*拖艇/);
  assert.deepEqual(s.loadout,['flyingfish','rescueBoat','sailfish']);
  assert.deepEqual(s.voyage.resupplySlots,{2:{id:'sailfish',quantity:2}});
  s.inventory.waterBag=1;applyOutfit(w,'voyage');
  assert.deepEqual(s.loadout,['flyingfish','rescueBoat','waterBag']);
  assert.equal(s.voyage.resupplySlots,undefined);
  assert.equal(s.rounds[0],2);
  assert.equal(s.voyage.towedSurvivor,'西湾救生圈1');
});

test('存档过滤损坏的方案，保留其他记录，旧档不用新增字段',()=>{
  const w=atPort(),p=w.progress;
  restoreOutfitPresets(p);
  assert.equal(p.outfitPresets,undefined);
  const skill={id:'cruise',quantity:1},valid=[skill,null];
  for(const invalid of [{},[null],true,[skill,skill],[skill,{id:'__proto__',quantity:1}],
    [{id:'sailfish',quantity:4},null],[{id:'cruise',quantity:2},null]]){
    Object.assign(p,{outfitPresets:{0:invalid,1:valid,3:valid}});
    restoreOutfitPresets(p);
    assert.deepEqual(p.outfitPresets,{1:valid});
  }
});

test('读取旧友岛档时，按当前的方案和岛上实际库存重新装配',()=>{
  const entries=new Map<string,string>();
  const store:Storage={get length(){return entries.size;},key:i=>[...entries.keys()][i]??null,clear:()=>entries.clear(),
    removeItem:k=>{entries.delete(k);},getItem:k=>entries.get(k)??null,setItem:(k,v)=>{entries.set(k,v);}};
  const w=atPort(),s=w.ship;
  depart(w);
  Object.assign(s,{phase:'ashore',region:'潮门湾',berth:'青帆集',point:[440,2600]});
  w.progress.visited.push('潮门湾');
  fit(w,0,'turtle');saveOutfit(w,0);
  assert.ok(saveCheckpoint(store,w));
  s.inventory.sailfish=3;
  fit(w,0,'sailfish',3);saveOutfit(w,0);
  assert.ok(saveWorld(store,w));
  const saved=loadWorld(store),old=loadCheckpoint(store,saved);
  assert.ok(old);
  assert.equal(old.ship.loadout[0],'turtle');
  assert.deepEqual(old.progress.outfitPresets,w.progress.outfitPresets);
  assert.match(applyOutfit(old,0),/库存不足/);
  assert.equal(old.ship.loadout[0],'sailfish');
  assert.equal(slotQuantity(old.ship,0),2);
  assert.equal(old.ship.inventory.sailfish,2);
});

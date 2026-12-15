import test from 'node:test';
import assert from 'node:assert/strict';
import { distance, landAt, regions, sight, village } from '../src/world/atlas.ts';
import { newWorld } from '../src/world/harbor.ts';
import { buySpecial, claimSail, equipSail, equippedSail, festivals, restoreShipping, seaShipping, shippingNews, shippingReport } from '../src/world/shipping.ts';
import { oceanLights, oceanRegions } from '../src/world/survey.ts';
import { passingShips } from '../src/world/traffic.ts';

test('mail packets run at both ends of each lit passage and merchants only on linked channels',()=>{
  const w=newWorld('normal'),p=w.progress,s=w.ship;
  p.lights['湾口灯']='perfect';
  assert.deepEqual(passingShips(w,0),[]);
  assert.deepEqual(shippingReport(p),{routes:0,links:0,seas:0,groups:0,restored:false});
  for(const r of oceanRegions){
    s.region=r.id;
    for(const e of r.exits.filter(e=>e.to!==village)){
      s.point=r.places.find(site=>site.id===e.id)!.point;
      p.lights={};
      assert.deepEqual(passingShips(w,1),[]);
      p.lights[e.id]='lit';
      const packets=Array.from({length:45},(_,t)=>passingShips(w,t)).flat();
      assert.ok(packets.length>1,r.id+e.id);
      for(const boat of packets){
        assert.equal(boat.kind,'mail');
        assert.ok(distance(boat.point,s.point)>25&&distance(boat.point,s.point)<sight);
        assert.equal(landAt(r,boat.point),null);
      }
      assert.ok(packets.some(b=>distance(b.point,packets[0].point)>20));
    }
    const first=r.exits.filter(e=>e.to!==village).slice(0,2);
    for(const e of first)p.lights[e.id]='perfect';
    s.point=r.routes.find(path=>path.at(-1)===first[0].point)![0];
    const traffic=Array.from({length:65},(_,t)=>passingShips(w,t)).flat();
    assert.ok(traffic.some(b=>b.kind==='merchant'),r.id);
  }
});

test('every local port unlocks its regional bundle only after all adjacent lights, with repeat purchases and no partial grant',()=>{
  const w=newWorld('normal'),p=w.progress,s=w.ship;
  s.coins=999;
  assert.equal(buySpecial(w),false);
  assert.equal(seaShipping(p,village).open,false);
  for(const sea of oceanRegions){
    s.region=sea.id;
    const lamps=sea.exits.filter(e=>e.to!==village);
    p.lights=Object.fromEntries(lamps.slice(1).map(e=>[e.id,'lit']));
    s.berth=sea.places.find(site=>site.kind==='port')!.id;
    assert.equal(buySpecial(w),false);
    p.lights[lamps[0].id]='perfect';
    const info=seaShipping(p,sea.id);
    assert.ok(info.open);
    assert.equal(info.total,lamps.length);
    for(const port of sea.places.filter(site=>site.kind==='port')){
      s.berth=port.id;
      const count=()=>Object.values(s.inventory).reduce((a,b)=>a+b,0);
      const before=s.coins,items=count();
      assert.ok(buySpecial(w),port.id);
      assert.ok(buySpecial(w));
      assert.equal(s.coins,before-2*info.special!.price);
      assert.equal(count(),items+4);
    }
  }
  s.coins=0;
  const before=structuredClone(s.inventory);
  assert.equal(buySpecial(w),false);
  assert.deepEqual(s.inventory,before);
  s.coins=100;s.phase='ashore';
  assert.equal(buySpecial(w),false);
  s.phase='port';s.inventory.ray=Number.MAX_SAFE_INTEGER;
  assert.equal(buySpecial(w),false);
  assert.equal(s.coins,100);
  assert.equal(s.inventory.windlass,before.windlass);
});

test('border lamps count for both festivals and once globally, sails persist and change without occupying gear slots',()=>{
  const w=newWorld('normal'),p=w.progress;
  const before=structuredClone(w.ship.loadout);
  assert.equal(claimSail(w,'内湾诸港'),false);
  assert.equal(equipSail(w,'南部群岛'),false);
  for(const id of oceanLights)if(id!=='松针灯')p.lights[id]='lit';
  assert.equal(shippingReport(p).routes,39);
  assert.deepEqual(festivals(p).filter(f=>!f.open).map(f=>f.group),['内湾诸港','北岸峡湾']);
  p.lights['松针灯']='perfect';
  assert.match(shippingNews(p,'北汊水道','松针灯'),/内湾诸港、北岸峡湾.*潮门青帆、雪松银帆/);
  assert.equal(shippingReport(p).restored,false);
  p.visited.push(...oceanRegions.map(r=>r.id));
  assert.deepEqual(shippingReport(p),{routes:40,links:26,seas:26,groups:4,restored:true});
  assert.deepEqual(festivals(p).map(f=>f.lit),[9,13,15,12]);
  for(const f of festivals(p)){
    assert.ok(claimSail(w,f.group));
    assert.equal(claimSail(w,f.group),false);
    assert.equal(equippedSail(p)?.color,f.color);
    assert.ok(equipSail(w,null));
    assert.equal(equippedSail(p),undefined);
  }
  assert.ok(equipSail(w,'内湾诸港'));
  assert.deepEqual(w.ship.loadout,before);
  const saved=structuredClone(p.trade);
  restoreShipping(p,JSON.parse(JSON.stringify(saved)));
  assert.deepEqual(p.trade,saved);
  delete p.lights['松针灯'];
  restoreShipping(p,{claimed:['内湾诸港','东部外海','东部外海','坏数据'],sail:'内湾诸港',route:{quest:'x',plan:[]}});
  assert.deepEqual(p.trade,{claimed:['东部外海']});
  restoreShipping(p,undefined);
  assert.equal(p.trade,undefined);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { distance, landAt, regions, village } from '../src/world/atlas.ts';
import { depart, newWorld } from '../src/world/harbor.ts';
import { hostileShore, patrolDispersed, pirateFire, pirateHp, pirateMaxHp } from '../src/world/pirates.ts';
import { flash, moor, step } from '../src/world/sailing.ts';
import type { Place, Point, Region } from '../src/world/types.ts';

function approach(r:Region,base:Place){
  const w=newWorld('normal'),s=w.ship;
  depart(w);
  const [x,y]=base.point;
  const point=([[x-90,y],[x+90,y],[x,y-90],[x,y+90]] as Point[]).find(p=>
    Math.min(...p,r.width-p[0],r.height-p[1])>=4&&!landAt(r,p))!;
  Object.assign(s,{region:r.id,point,anchorUntil:60000});
  return w;
}
function stationary(){
  const r=regions['北汊水道'],base=r.places.find(p=>p.kind==='pirate'&&!p.darkOnly)!;
  const w=approach(r,base),s=w.ship;
  s.point=[base.point[0]-450,base.point[1]];
  step(w,100);
  assert.equal(s.pirates.length,2);
  return {w,s,r,base};
}

test('各海区首灯亮后撤去一座黑帆泊地，后续亮灯保留常驻据点',()=>{
  for(const r of Object.values(regions)){
    if(r.id===village)continue;
    const extra=r.places.find(p=>p.darkOnly)!;
    const permanent=r.places.find(p=>!p.darkOnly&&(p.kind==='pirate'||p.kind==='fort'))!;
    const lights=r.places.filter(p=>p.kind==='beacon');
    assert.ok(extra&&permanent&&lights.length,r.id);
    const dark=approach(r,extra);
    assert.ok(hostileShore(dark,extra)&&hostileShore(dark,permanent));
    step(dark,100);
    assert.ok(dark.ship.pirates.some(p=>p.homeId===extra.id),r.id);
    for(const lamp of lights){
      const lit=approach(r,extra);
      lit.progress.lights[lamp.id]='lit';
      assert.ok(patrolDispersed(lit.progress,extra));
      assert.equal(hostileShore(lit,extra),false);
      step(lit,100);
      assert.equal(lit.ship.pirates.length,0);
      assert.equal(lit.ship.voyage.enemies[extra.id],undefined);
      for(const light of lights)lit.progress.lights[light.id]='perfect';
      assert.ok(hostileShore(lit,permanent));
    }
  }
});

test('北风灯照亮海峡两侧，临时敌岛变中立，触岸仍会搁浅',()=>{
  const a=regions['潮门湾'],b=regions['北汊水道'],c=regions['浮标群岛'];
  const lamp=a.places.find(p=>p.id==='北风灯')!;
  const w=approach(a,lamp),s=w.ship;
  s.point=[...lamp.point];s.voyage.ms=2000;
  assert.ok(flash(w));
  assert.match(s.message,/潮门湾、北汊水道各有一座黑帆前哨转为中立/);
  for(const r of [a,b])assert.ok(patrolDispersed(w.progress,r.places.find(p=>p.darkOnly)!));
  assert.ok(hostileShore(w,c.places.find(p=>p.darkOnly)!));
  const extra=a.places.find(p=>p.darkOnly)!;
  s.point=[...extra.point];
  assert.ok(moor(w));assert.equal(s.phase,'moored');assert.equal(s.hp,10);
  const unlit=approach(a,extra);
  unlit.ship.point=[...extra.point];
  assert.ok(moor(unlit));assert.equal(unlit.ship.phase,'lost');
});

test('点灯不召回已出海的敌船，离开自己的据点才返航，两座岛独立记账',()=>{
  const r=regions['潮门湾'],extra=r.places.find(p=>p.darkOnly)!;
  const permanent=r.places.find(p=>p.kind==='pirate'&&!p.darkOnly)!;
  const w=approach(r,extra),s=w.ship;
  step(w,100);
  w.progress.lights['北风灯']='perfect';
  step(w,100);
  assert.ok(s.pirates.length&&s.pirates.every(p=>p.homeId===extra.id&&p.phase==='chase'));
  s.point=approach(r,permanent).ship.point;
  step(w,100);
  assert.ok(s.pirates.some(p=>p.homeId===extra.id&&p.phase==='return'));
  assert.ok(s.pirates.some(p=>p.homeId===permanent.id&&p.phase==='chase'));
  assert.notEqual(s.voyage.enemies[extra.id].hits,s.voyage.enemies[permanent.id].hits);
});

test('岸炮与临时敌岛同处一片海，先遭遇黑帆仍会触发岸炮',()=>{
  const r=regions['松门峡'],extra=r.places.find(p=>p.darkOnly)!;
  const fort=r.places.find(p=>p.kind==='fort')!;
  const w=approach(r,extra),s=w.ship;
  step(w,100);assert.ok(s.pirates.length);
  s.point=[fort.point[0]-75,fort.point[1]];step(w,100);
  assert.equal(s.enemyId,fort.id);assert.equal(s.contact?.phase,'warning');
  assert.ok(s.pirates.every(p=>p.phase==='return'));
  step(w,1800);assert.equal(s.hp,10);
});

test('海盗弹落点锁定，圈内只扣一次，圈外和龟甲可躲过',()=>{
  const {w,s}=stationary();
  step(w,pirateFire.firstMs);
  const shot=s.voyage.pirateShells?.[0];
  assert.ok(shot);assert.deepEqual(shot.target,s.point);
  assert.ok(distance(shot.origin,s.point)>15);
  const miss=structuredClone(w),guarded=structuredClone(w);
  s.point[1]+=pirateFire.radius;
  miss.ship.point[1]+=pirateFire.radius+.1;
  guarded.ship.shield=true;
  assert.notDeepEqual(shot.target,s.point);
  step(w,pirateFire.flightMs-100);assert.equal(s.hp,12);
  step(w,100);assert.equal(s.hp,11);assert.match(s.message,/海盗炮击/);
  step(miss,pirateFire.flightMs);assert.equal(miss.ship.hp,12);
  step(guarded,pirateFire.flightMs);
  assert.equal(guarded.ship.hp,12);assert.equal(guarded.ship.shield,false);
  step(w,200);assert.equal(s.hp,11);
});

test('炮弹离船后，即使追船已沉也会按时落水',()=>{
  const {w,s,base}=stationary();
  step(w,pirateFire.firstMs);
  for(const p of s.pirates){
    for(let n=0;n<pirateMaxHp(base);n++)s.shots.push({origin:[...p.position],at:s.voyage.ms,direction:[1,0]});
  }
  step(w,100);
  assert.equal(s.pirates.length,0);assert.equal(hostileShore(w,base),false);
  step(w,pirateFire.flightMs-100);
  assert.equal(s.hp,11);
  step(w,pirateFire.splashMs);assert.equal(s.voyage.pirateShells,undefined);
});

test('近距离相撞双方扣血，存活者继续追，脱离前撞沉也会伤及邮船',()=>{
  const {w,s,base}=stationary();
  const collide=()=>{s.point=[...s.pirates[0].position];step(w,100);};
  s.shield=true;
  collide();
  assert.equal(s.hp,11);assert.equal(s.shield,true);
  assert.equal(pirateHp(s,base,0),1);
  assert.equal(pirateHp(s,base,1),2);
  assert.equal(s.pirates[0].phase,'chase');
  step(w,1200);
  assert.equal(s.hp,11,'同一次接触只结算一次');
  assert.ok(distance(s.point,s.pirates[0].position)>15);
  collide();
  assert.equal(s.hp,10);
  assert.equal(pirateHp(s,base,0),0);
  assert.deepEqual(s.pirates.map(p=>p.patrolIndex),[1]);
  assert.ok(hostileShore(w,base));
});

test('隔岛无法开火，撤网后恢复追击，追满 4.2 秒不返航',()=>{
  const {w,s,base}=stationary();
  const [x,y]=base.point;
  s.point=[x-60,y+60];
  s.pirates[0].position=[x+75,y+60];
  s.pirates[1].snaredUntil=6000;
  step(w,pirateFire.firstMs);
  assert.equal(s.voyage.pirateShells,undefined);
  step(w,3600);
  assert.ok(s.pirates.length===2&&s.pirates.every(p=>p.phase==='chase'));
  assert.equal(s.voyage.escaped,false);
  const snared=s.pirates[1].position;
  step(w,1800);assert.notDeepEqual(s.pirates[1].position,snared);
});

test('跨区时不把海盗和炮击落点带到下一张地图',()=>{
  const {w,s,r}=stationary();
  step(w,pirateFire.firstMs);assert.ok(s.voyage.pirateShells);
  const e=r.exits.find(p=>p.id==='北风灯')!;
  w.progress.lights[e.id]='lit';
  Object.assign(s,{point:[e.point[0],e.point[1]-1],heading:Math.PI/2,helm:Math.PI/2,speed:30});
  s.voyage.velocity=[0,30];step(w,100);
  assert.equal(s.region,e.to);assert.equal(s.voyage.pirateShells,undefined);
  assert.equal(s.pirates.length,0);
});

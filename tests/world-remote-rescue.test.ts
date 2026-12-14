import test from 'node:test';
import assert from 'node:assert/strict';
import * as atlas from '../src/world/atlas.ts';
import { enemyRange } from '../src/world/encounters.ts';
import { depart, newWorld } from '../src/world/harbor.ts';
import { advancePassage, hazardRadius, netRadius, passageDistance } from '../src/world/passage-events.ts';
import { woodLifetimeMs, woodRadius } from '../src/world/driftwood.ts';
import { pilotAnswer } from '../src/world/pilot-advice.ts';
import { observe } from '../src/world/survey.ts';
import { cast, rescue, step, visibleRaft } from '../src/world/sailing.ts';
import type { Point } from '../src/world/types.ts';

const {regions,village,routeDistance,distance,actionRadius,sight}=atlas;
const rafts=Object.values(regions).flatMap(r=>r.places.filter(p=>p.kind==='raft').map(p=>({r,p})));
const offshore=rafts.filter(({r,p})=>routeDistance(r,p.point)>actionRadius);

test('the first four rescues stay in West Bay and roughly a third of the rest need a detour',()=>{
  assert.equal(rafts.length,147);
  assert.equal(new Set(rafts.map(({p})=>p.id)).size,147);
  assert.deepEqual(rafts.filter(({r})=>r.id===village).map(({p})=>[p.id,p.point]),[
    ['西湾新手村/raft/2',[2140,500]],['西湾救生圈0',[290,500]],
    ['西湾救生圈1',[640,500]],['西湾救生圈2',[1170,500]],
  ]);
  assert.equal(offshore.length,48);
  assert.equal(new Set(offshore.map(({r})=>r.id)).size,26);
  for(const {r,p} of rafts){
    const far=routeDistance(r,p.point)>actionRadius;
    assert.equal(atlas.isShipwright(p),far,p.id);
    assert.ok(routeDistance(r,atlas.originalRaftPoint(p))<=20.001,p.id);
    if(!far)assert.deepEqual(atlas.originalRaftPoint(p),p.point);
  }
});

test('every distant raft has an unobstructed approach from a visible stretch of the route',()=>{
  assert.ok(offshore.length);
  for(const {r,p} of offshore){
    const from:Point=[0,0],gap=routeDistance(r,p.point,from);
    assert.ok(gap>=80&&gap<=115&&gap<sight,p.id);
    for(let i=0;i<=25;i++){
      const q:Point=[from[0]+(p.point[0]-from[0])*i/25,from[1]+(p.point[1]-from[1])*i/25];
      assert.ok(Math.min(q[0],q[1],r.width-q[0],r.height-q[1])>=45,p.id);
      assert.ok(r.land.every(l=>atlas.coastDistance(r,q,l.id)>=25),p.id);
      assert.equal(atlas.reefAt(r,q),undefined,p.id);
      assert.equal(atlas.fogAt(r,q),null,p.id);
      for(const site of r.places){
        if(site===p)continue;
        const safe=site.kind==='fort'||site.kind==='pirate'?enemyRange(site.id)+actionRadius:
          site.kind==='reef'?110:site.kind==='raft'?sight:90;
        assert.ok(distance(q,site.point)>=safe,p.id+' near '+site.id);
      }
    }
    for(const whistle of [false,true]){
      const w=newWorld('normal');depart(w);
      Object.assign(w.ship,{region:r.id,point:from});
      assert.equal(visibleRaft(w),p,p.id);
      assert.equal(rescue(w),false,p.id);
      if(whistle){
        w.ship.loadout[0]='dolphin';w.ship.inventory.dolphin=1;
        assert.ok(cast(w,0),p.id);
      }else{
        const heading=atlas.bearing(from,p.point);
        Object.assign(w.ship,{heading,helm:heading,speed:atlas.baseSpeed,anchorUntil:10000});
        step(w,(gap-actionRadius+1)*1000/atlas.baseSpeed);
        assert.equal(w.ship.phase,'sailing',p.id);
      }
      assert.ok(rescue(w),p.id);
      assert.deepEqual(w.progress.rescued,[p.id]);
      assert.equal(rescue(w),false,p.id);
    }
  }
});

test('encounters approaching the shipwright from open water leave room to pick them up',()=>{
  const {r,p}=offshore[0],w=newWorld('normal');
  depart(w);
  w.ship.region=r.id;
  const seen=new Set<string>();
  for(const [dx,dy,range] of [[1,0,120],[0,-1,195],[1,0,205]]){
    const [x,y]=w.ship.point=[p.point[0]-range*dx,p.point[1]-range*dy];
    for(const family of ['hazard','find','wildlife'] as const)for(let seed=0;seed<128;seed++){
      w.ship.voyage.passage={random:seed,remaining:0,bag:[family],recent:[],active:[]};
      advancePassage(w,r,[x-dx,y-dy]);
      for(const event of w.ship.voyage.passage.active){
        seen.add(event.kind);
        const margin=actionRadius+(event.net?netRadius:event.drift?woodRadius:event.kind==='logs'?hazardRadius:0);
        for(let ms=0;ms<=(event.drift?woodLifetimeMs:0);ms+=1000){
          assert.ok(passageDistance(event,p.point,ms)>margin,event.kind+' on top of '+p.id);
        }
      }
    }
  }
  assert.ok(seen.has('logs')&&seen.has('net')&&seen.has('cargo'));
});

test('the pilot explains what a charted shipwright offers and stops suggesting rescued ones',()=>{
  const {r,p}=offshore[0],w=newWorld('normal');
  depart(w);Object.assign(w.ship,{region:r.id,point:[...p.point],hp:8});
  w.progress.visited.push(r.id);
  observe(w.progress,r.id,w.ship.point);
  assert.match(pilotAnswer(w,3),/落水船匠.*修复.*2 点船体/);
  assert.ok(rescue(w));
  assert.doesNotMatch(pilotAnswer(w,3),/落水船匠/);
});

test('a shipwright repairs only the actual damage, once, including when towed or called by whistle',()=>{
  const {r,p}=offshore[0];
  for(const [method,hp,want] of [['helm',8,10],['whistle',11,12],['tow',6,8],['helm',12,12]] as const){
    const w=newWorld('normal'),s=w.ship;depart(w);
    Object.assign(s,{region:r.id,point:[...p.point],hp});
    if(method==='whistle'){
      routeDistance(r,p.point,s.point);
      s.loadout[0]='dolphin';s.inventory.dolphin=1;
      assert.ok(cast(w,0));
    }
    if(method==='tow'){
      s.aboard=2;s.loadout[0]='rescueBoat';w.progress.aids.push('rescueBoat');
      assert.ok(cast(w,0));assert.equal(s.voyage.towedSurvivor,p.id);
    }else assert.ok(rescue(w));
    assert.equal(s.hp,want);
    assert.equal(s.supplies,36);
    assert.match(s.message,/船匠/);
    s.hp--;assert.equal(rescue(w),false);assert.equal(s.hp,want-1);
  }
});

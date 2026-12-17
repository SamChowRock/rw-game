import test from 'node:test';
import assert from 'node:assert/strict';
import { distance, fogAt, landAt, reefAt, regions, village } from '../src/world/atlas.ts';
import { depart, fit, newWorld } from '../src/world/harbor.ts';
import { advancePassage, passageCue } from '../src/world/passage-events.ts';
import { cast, steer, step, windFor } from '../src/world/sailing.ts';
import { windMotion } from '../src/world/wind.ts';
import type { Point } from '../src/world/types.ts';

function sailing(sea=village) {
  const w=newWorld('normal'),s=w.ship;
  fit(w,0,'sailfish');
  depart(w);
  Object.assign(s,{seed:39,region:sea,point:sea===village?[800,480]:[1500,1400],
    speed:30,helm:0,latch:null});
  s.voyage.passage={random:181,remaining:500,bag:['hazard'],recent:[],active:[]};
  return w;
}

function acrossBow(sea=village) {
  const w=sailing(sea),s=w.ship;
  s.voyage.passage!.active.push({kind:'net',point:[s.point[0]+11,s.point[1]+56],expiresAt:45000,
    net:{angle:Math.PI/2,halfLength:sea===village?72:96}});
  return w;
}

test('a long net catches the hull far from its centre, bills once and holds against wind and helm',()=>{
  const w=acrossBow(),s=w.ship;
  assert.equal(windFor(w).type,'storm');
  step(w,1);
  assert.deepEqual([s.hp,s.supplies,s.speed],[10,34,0]);
  const stuck=[...s.point],sails=s.inventory.sailfish;
  assert.equal(windMotion(s,windFor(w)).speed,0);
  assert.equal(cast(w,0),false);
  assert.equal(s.inventory.sailfish,sails);
  s.phase='paused';step(w,6000);s.phase='sailing';
  step(w,3999);
  assert.deepEqual(s.point,stuck);
  assert.deepEqual([s.hp,s.supplies,s.speed],[10,34,0]);
  assert.equal(passageCue(w)?.event.net?.hit,true);
  assert.ok(s.used>.39,'the ordinary ration clock still runs');
  step(w,1);assert.equal(passageCue(w),undefined);
  step(w,500);assert.ok(s.speed>0&&s.point[0]>stuck[0]);
});

test('offshore a net stops cruise for five seconds before releasing the same course',()=>{
  const w=acrossBow('远星洋'),s=w.ship;
  s.cruise=[{region:s.region,point:[2000,1400]}];s.helm=null;
  step(w,1);const stuck=[...s.point];
  assert.deepEqual([s.hp,s.supplies],[9,33]);
  step(w,4999);
  assert.deepEqual(s.point,stuck);
  assert.equal(s.speed,0);
  step(w,200);assert.ok(s.cruise&&s.speed>0);
});

test('the two round ends and the diagonal mesh use the same boundary as the warning',()=>{
  for(const angle of [0,.67,Math.PI/2])for(const sign of [-1,1]){
    const w=acrossBow(),s=w.ship,event=s.voyage.passage!.active[0];
    event.net!.angle=angle;
    for(const [reach,hp] of [[85,12],[83,10]]){
      s.point=[event.point[0]+sign*reach*Math.cos(angle),event.point[1]+sign*reach*Math.sin(angle)];
      advancePassage(w,regions[village],s.point);
      assert.equal(s.hp,hp);
    }
  }
});

test('the last ration or hull point can be lost to a net and the loss explains why',()=>{
  for(const key of ['hp','supplies'] as const){
    const w=acrossBow(),s=w.ship;s[key]=1;
    step(w,50);assert.equal(s.phase,'lost');
    assert.equal(s[key],0);assert.match(s.message,/挂网|渔网/);
    assert.equal(s.voyage.log?.costs?.damage.挂网,key==='hp'?1:2);
    assert.equal(s.voyage.log?.costs?.net,key==='supplies'?1:2);
  }
});

test('a new net crosses the actual track with room for an early detour, even on a diagonal',()=>{
  for(const angle of [0,Math.PI/4,-Math.PI/2,Math.PI]){
    const w=sailing('远星洋'),s=w.ship,state=s.voyage.passage!,r=regions[s.region];
    const dx=Math.cos(angle),dy=Math.sin(angle);
    state.remaining=0;state.recent=['logs'];s.anchorUntil=60000;
    advancePassage(w,r,[s.point[0]-dx,s.point[1]-dy]);
    const event=state.active[0];
    assert.ok(event?.net);
    const {angle:a,halfLength}=event.net;
    assert.equal(halfLength,96);
    assert.ok(distance(event.point,s.point)>130&&distance(event.point,s.point)<=155);
    const ends=[-1,1].map(side=>{
      const end:Point=[event.point[0]+side*halfLength*Math.cos(a),event.point[1]+side*halfLength*Math.sin(a)];
      assert.ok(!landAt(r,end)&&!reefAt(r,end)&&!fogAt(r,end));
      return (end[1]-s.point[1])*dx-(end[0]-s.point[0])*dy;
    });
    assert.ok(Math.min(...ends)<-60&&Math.max(...ends)>60);
    s.heading=angle;steer(w,angle);step(w,6000);assert.equal(s.hp,9);
  }
});

test('a fast sail cannot spawn a last-second net but the hazard is still due afterwards',()=>{
  const w=sailing('远星洋'),s=w.ship,state=s.voyage.passage!,r=regions[s.region];
  state.remaining=0;state.recent=['logs'];s.boostUntil=4000;
  advancePassage(w,r,[1499,1400]);
  assert.equal(state.active.length,0);assert.deepEqual(state.bag,['hazard']);
  s.boostUntil=0;s.point=[1550,1400];
  advancePassage(w,r,[1500,1400]);
  assert.ok(state.active[0]?.net);
});

test('the last approach to the pilot port leaves room to line up with the quay',()=>{
  const w=sailing(),s=w.ship,state=s.voyage.passage!;
  s.point=[2560,500];state.remaining=0;
  advancePassage(w,regions[village],[2559,500]);
  assert.equal(state.active.length,0);
  assert.deepEqual(state.bag,['hazard']);
});

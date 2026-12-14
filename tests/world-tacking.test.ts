import test from 'node:test';
import assert from 'node:assert/strict';
import { portLocation } from '../src/world/atlas.ts';
import { depart, newWorld } from '../src/world/harbor.ts';
import * as sailing from '../src/world/sailing.ts';
import { openWaterMotion, windFor } from '../src/world/wind.ts';

const quarter=Math.PI/4;
function boat(seed=9,east=true){
  const w=newWorld('normal'),s=w.ship;
  depart(w);
  const heading=east?0:Math.PI;
  Object.assign(s,{region:'回风海',point:east?[440,990]:[1100,1040],latch:null,heading,helm:heading,seed,speed:30});
  // Keep unrelated random encounters out of the measured stretch.
  s.voyage.passage={random:15,remaining:9000,bag:[],recent:[],active:[]};
  return w;
}

function leg(seed:number,east:boolean,angle:number,trimmed:boolean){
  const w=boat(seed,east),s=w.ship,[x,y]=s.point,course=s.heading;
  const wind=windFor(w);
  assert.equal(wind.heading,east?270:90);
  if(trimmed)assert.ok(sailing.toggleTack(w));
  let widest=0;
  // Hold the forward key throughout. Add one side for 4 s, the other for 8 s, then the first for 4 s.
  for(const [turn,ms] of [[angle,4000],[-angle,8000],[angle,4000]]){
    sailing.steer(w,course+turn);
    for(let elapsed=0;elapsed<ms;elapsed+=50){
      sailing.step(w,50);
      widest=Math.max(widest,Math.abs(s.point[1]-y));
      assert.equal(windFor(w).speed,wind.speed);
    }
  }
  assert.equal(s.phase,'sailing');
  assert.equal(s.voyage.ms,16000);
  return {progress:(s.point[0]-x)*(east?1:-1),widest,offset:Math.abs(s.point[1]-y)};
}

for(const east of [true,false])for(const speed of [20,28]){
  test('manual tacks beat a direct '+speed+'-unit headwind going '+(east?'east':'west'),t=>{
    const seed=speed===20?0:east?9:6;
    assert.equal(windFor(boat(seed,east)).speed,speed);
    const straight=leg(seed,east,0,false),ordinary=leg(seed,east,quarter,false);
    t.diagnostic('16 s straight '+straight.progress.toFixed(1)+', ordinary zigzag '+ordinary.progress.toFixed(1));
    assert.ok(Math.abs(straight.progress-16*(30-speed))<.01);
    assert.ok(ordinary.progress<straight.progress/2);
    const trimmed=leg(seed,east,quarter,true);
    t.diagnostic('trimmed '+trimmed.progress.toFixed(1)+', maximum lateral travel '+trimmed.widest.toFixed(1));
    assert.ok(trimmed.progress>straight.progress+(speed===20?20:60));
    assert.ok(trimmed.widest<100&&trimmed.offset<30);
  });
}

function trimmedBoat(angle=quarter){
  const w=boat();
  w.ship.heading=angle;sailing.steer(w,angle);
  assert.ok(sailing.toggleTack(w));
  return w;
}

test('manual trim is optional offshore and unavailable in the tutorial or while paused',()=>{
  const tutorial=newWorld('normal');depart(tutorial);
  assert.equal(sailing.toggleTack(tutorial),false);
  assert.equal(tutorial.ship.voyage.trim,undefined);
  const w=boat(),s=w.ship;
  s.phase='paused';
  assert.equal(sailing.toggleTack(w),false);
  s.phase='sailing';
  assert.ok(sailing.toggleTack(w));assert.deepEqual(s.voyage.trim,{side:0,heldMs:0});
  assert.ok(sailing.toggleTack(w));assert.equal(s.voyage.trim,undefined);
});

test('only a steady 35–55 degree heading on either side of upwind fills the sails',()=>{
  for(const sign of [-1,1])for(const degrees of [0,34,35,45,55,56,90,135]){
    const w=trimmedBoat(sign*degrees*Math.PI/180);
    sailing.step(w,1000);
    const inside=degrees>=35&&degrees<=55;
    assert.equal(w.ship.voyage.trim?.heldMs,inside?1000:0,'heading '+sign*degrees);
    assert.equal(w.ship.voyage.trim?.side!==0,inside);
  }
  const w=trimmedBoat(0);
  sailing.steer(w,quarter);sailing.step(w,100);
  assert.equal(w.ship.voyage.trim?.heldMs,0,'the bow has not turned into the wind window yet');
});

test('steady trim cuts the wind linearly over one sailing second, with no charge while paused',()=>{
  const w=trimmedBoat(),s=w.ship,v=s.voyage;
  const target=()=>openWaterMotion(s,windFor(w),s.speed).velocity;
  const along=30*Math.cos(quarter);
  for(const held of [0,500,1000]){
    if(held)sailing.step(w,500);
    assert.equal(v.trim?.heldMs,held);
    const [x,y]=target();
    assert.ok(Math.abs(x-(along-28*(1-2/3*held/1000)))<.01);
    assert.ok(Math.abs(y-along)<.01,'sideways motion remains');
    if(held===500){
      const before=structuredClone(v.trim);
      s.phase='paused';sailing.step(w,30000);
      assert.equal(v.ms,held);assert.deepEqual(v.trim,before);
      s.phase='sailing';
    }
  }
  assert.ok(sailing.toggleTack(w));
  assert.equal(v.trim,undefined);
  assert.ok(Math.abs(target()[0]-(along-28))<.01);
});

test('changing tack, leaving the angle or releasing the helm starts a fresh trim',()=>{
  const w=trimmedBoat(),s=w.ship,v=s.voyage;
  sailing.step(w,1000);
  const side=v.trim!.side;
  sailing.steer(w,-quarter);
  sailing.step(w,600);
  assert.deepEqual(v.trim,{side:0,heldMs:0});
  for(let i=0;i<30&&!v.trim!.heldMs;i++)sailing.step(w,50);
  assert.equal(v.trim!.side,-side);
  assert.equal(v.trim!.heldMs,50);
  sailing.step(w,950);
  assert.equal(v.trim!.heldMs,1000);
  sailing.steer(w,null);sailing.step(w,50);
  assert.deepEqual(v.trim,{side:0,heldMs:0});
  sailing.steer(w,s.heading);sailing.step(w,50);
  assert.equal(v.trim!.heldMs,50);
});

for(const item of ['sailfish','windlass'] as const){
  test(item+' suspends manual trim and removes its wind benefit',()=>{
    const w=trimmedBoat(),s=w.ship;
    sailing.step(w,1000);
    s.inventory[item]=1;s.loadout[0]=item;
    assert.ok(sailing.cast(w,0));
    sailing.step(w,500);
    assert.deepEqual(s.voyage.trim,{side:0,heldMs:0});
    const wind=windFor(w),[x]=openWaterMotion(s,wind,s.speed).velocity;
    assert.ok(Math.abs(x-(s.speed*Math.cos(quarter)-(item==='windlass'?0:wind.speed)))<.01);
  });
}

test('a snag empties trim immediately and stops it rebuilding while the crew cuts the net',()=>{
  const w=trimmedBoat(),s=w.ship;
  sailing.step(w,1000);
  s.voyage.passage!.active=[{kind:'net',point:[...s.point],expiresAt:45000,net:{angle:0,halfLength:96}}];
  sailing.step(w,50);
  assert.ok(s.voyage.passage!.active[0].net?.hit);
  assert.deepEqual(s.voyage.trim,{side:0,heldMs:0});
  sailing.step(w,3000);
  assert.deepEqual(s.voyage.trim,{side:0,heldMs:0});
});

test('starting cruise, mooring or reaching a port switches manual trim off',()=>{
  for(const action of ['cruise','moor','port']){
    const w=trimmedBoat(),s=w.ship;
    sailing.step(w,1000);
    if(action==='cruise'){
      s.loadout[0]='cruise';
      assert.ok(sailing.cast(w,0));assert.ok(s.cruise);
    }else{
      s.point=action==='port'?[...portLocation('风眼港').place.point]:[2800,20];
      assert.ok(sailing.moor(w));assert.equal(s.phase,action==='port'?'port':'moored');
    }
    assert.equal(s.voyage.trim,undefined,action);
  }
});

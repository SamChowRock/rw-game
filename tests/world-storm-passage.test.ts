import test from 'node:test';
import assert from 'node:assert/strict';
import { regions } from '../src/world/atlas.ts';
import { depart, newWorld } from '../src/world/harbor.ts';
import { step } from '../src/world/sailing.ts';
import { stormPassageRisk, stormPassageWarning } from '../src/world/storm-passage.ts';
import { windAt } from '../src/world/wind.ts';

const bay=regions['潮门湾'],north=bay.exits.find(e=>e.id==='北风灯')!;
function approach(seed:number){
  const w=newWorld('hard');depart(w);
  Object.assign(w.ship,{region:bay.id,point:[north.point[0],1],seed,heading:-Math.PI/2,helm:-Math.PI/2,
    speed:30,anchorUntil:20000});
  w.progress.visited.push(bay.id);w.progress.lights[north.id]='lit';
  return w;
}

test('the warning uses the weather at the mouth, the direction of passage and the beacon',()=>{
  const w=approach(1),s=w.ship,risks=new Set<number>();
  for(let seed=1;seed<=160;seed++){
    s.seed=seed;s.point=[north.point[0],160];
    const wind=windAt(s,north.point),lit=stormPassageRisk(w,north);
    if(wind.type!=='storm'){
      assert.equal(lit,0);assert.equal(stormPassageWarning(w),'');continue;
    }
    const alignment=-Math.sin(wind.bearing);
    assert.equal(lit,Math.round(30-15*alignment));risks.add(lit);
    assert.match(stormPassageWarning(w),new RegExp(north.id+'.*'+lit+'%'));
    delete w.progress.lights[north.id];assert.equal(stormPassageRisk(w,north),lit+10);
    w.progress.lights[north.id]='lit';
    s.point=[north.point[0],300];assert.equal(stormPassageWarning(w),'');
  }
  assert.ok(risks.has(15)&&risks.has(45));
  assert.equal(s.voyage.stormPassages,undefined);
});

test('a storm crossing can succeed, damage the hull or sink it, and rereading a snapshot preserves the outcome',()=>{
  const outcomes=new Set<number>();
  for(let seed=1;seed<=400;seed++){
    const w=approach(seed),s=w.ship,storm=stormPassageRisk(w,north)>0;
    const saved=structuredClone(w);
    step(w,100);step(saved,50);step(saved,50);
    assert.deepEqual([s.phase,s.region,s.hp,s.voyage.stormPassages],[saved.ship.phase,saved.ship.region,saved.ship.hp,saved.ship.voyage.stormPassages]);
    if(!storm){assert.equal(s.hp,12);assert.equal(s.region,north.to);assert.equal(s.voyage.stormPassages,undefined);continue;}
    assert.equal(s.voyage.stormPassages,1);outcomes.add(12-s.hp);
    if(s.hp){
      assert.equal(s.region,north.to);assert.ok(w.progress.crossings.includes(north.id));
      assert.match(s.message,s.hp===12?/平安穿过暴雨/:/船体损失 6 点/);
    }else{
      assert.equal(s.phase,'lost');assert.equal(s.region,bay.id);
      assert.deepEqual(w.progress.crossings,[]);assert.match(s.message,/巨浪.*12 点.*沉没/);
    }
  }
  assert.deepEqual([...outcomes].sort((a,b)=>a-b),[0,6,12]);
});

test('a closed tidal gate cannot roll a storm wave until the ship actually passes its posts',()=>{
  const w=approach(1),s=w.ship,gate=bay.tideGate!;
  s.point=[gate.mouth.point[0]-1,gate.mouth.point[1]];s.heading=s.helm=0;s.voyage.ms=10000;
  while(!stormPassageRisk(w,gate.mouth))s.seed++;
  assert.match(stormPassageWarning(w),/白桩水道/);
  step(w,2000);
  assert.equal(s.region,bay.id);assert.equal(s.hp,12);assert.equal(s.voyage.stormPassages,undefined);
  s.voyage.ms=16000;step(w,100);
  assert.equal(s.voyage.stormPassages,1);
});

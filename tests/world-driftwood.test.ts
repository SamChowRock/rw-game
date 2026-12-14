import test from 'node:test';
import assert from 'node:assert/strict';
import { distance, regions, sight, village } from '../src/world/atlas.ts';
import { depart, newWorld } from '../src/world/harbor.ts';
import { advancePassage } from '../src/world/passage-events.ts';
import { step } from '../src/world/sailing.ts';
import { loadWorld, saveWorld } from '../src/world/storage.ts';
import { driftwoodHit, driftwoodPositions, driftwoodVelocity, planDriftwood, validDriftwood,
  woodLifetimeMs, woodRadius, woodSpacing, woodSpeed } from '../src/world/driftwood.ts';
import type { Point, Region } from '../src/world/types.ts';

const origin:Point=[600,600],site:Point=[720,600],start=1234.5;
function crossing(){
  const world=newWorld('normal'),s=world.ship;
  depart(world);
  const r:Region={...regions['远星洋'],width:1200,height:1200,places:[],land:[],fog:[]};
  Object.assign(s,{region:r.id,point:[...origin],helm:0,speed:30});
  s.voyage.ms=start;
  return {world,s,r};
}

test('both moving clusters start in view across the actual track, without consuming encounter randomness',()=>{
  const {s,r}=crossing(),before=structuredClone(s);
  for(const course of [0,.8,Math.PI,-Math.PI/2])for(const side of [-43,43]){
    const dx=Math.cos(course),dy=Math.sin(course);
    const point:Point=[600+134*dx-side*dy,600+134*dy+side*dx];
    const drift=planDriftwood(r,s,point,course)!;
    assert.ok(drift);
    const [a,b]=driftwoodPositions(point,drift,start);
    assert.ok(distance(a,origin)<=sight&&distance(b,origin)<=sight);
    assert.ok(Math.abs(distance(a,b)-2*woodRadius-40)<1e-8);
    const [vx,vy]=driftwoodVelocity(drift,start);
    assert.ok(Math.abs(vx*dx+vy*dy)<1e-8);
    assert.ok(Math.abs(Math.hypot(vx,vy)-8)<1e-8);
    assert.deepEqual(planDriftwood(r,s,point,course),drift);
  }
  assert.deepEqual(s,before);
});

test('steer through the moving gap, pass astern or slow down to let both clusters clear',()=>{
  const {s,r}=crossing(),drift=planDriftwood(r,s,site,0)!;
  const vy=driftwoodVelocity(drift,start)[1];
  const across=(seconds:number,side:number)=>driftwoodHit(site,drift,origin,[840,600+side],start,start+seconds*1000);
  assert.ok(across(8,0),'the trailing cluster reaches the original course');
  assert.equal(across(8,vy*8),false,'match the gap’s lateral drift');
  assert.equal(across(8,-vy*10),false,'turn behind the last cluster');
  assert.equal(driftwoodHit(site,drift,origin,[780,600],start,start+12000),false,'cross four seconds later');
  assert.ok(driftwoodHit(site,drift,site,site,start,start+9000),'a stationary hull can be struck');
  const offset:Point=[720,600-5*vy],other=planDriftwood(r,s,offset,0)!;
  assert.equal(driftwoodHit(offset,other,origin,[840,600],start,start+8000),false,'a different roll can line up with the same course');
});

test('contact includes grazing the warning rim and is independent of simulation step size',()=>{
  const {s,r}=crossing(),drift=planDriftwood(r,s,site,0)!;
  const [a]=driftwoodPositions(site,drift,start);
  const edge:Point=[a[0]+woodRadius,a[1]];
  assert.ok(driftwoodHit(site,drift,edge,edge,start,start));
  assert.ok(driftwoodHit(site,drift,[a[0]-25,a[1]],[a[0]+25,a[1]],start,start));
  assert.equal(driftwoodHit(site,drift,[edge[0]+.1,edge[1]],[edge[0]+.1,edge[1]],start,start),false);
  assert.equal(driftwoodHit(site,drift,a,a,start-100,start-1),false);
  const until=start+woodLifetimeMs,[last]=driftwoodPositions(site,drift,until);
  assert.equal(driftwoodHit(site,drift,last,last,until,until+100),false);
  for(const dt of [17,50,1000,8000]){
    let hit=false;
    for(let t=0;t<8000;t+=dt){
      const end=Math.min(8000,t+dt);
      hit ||= driftwoodHit(site,drift,[600+t*.03,600],[600+end*.03,600],start+t,start+end);
    }
    assert.equal(hit,true);
  }
});

test('only sailing time moves the clusters',()=>{
  const {s,r,world}=crossing(),drift=planDriftwood(r,s,site,0)!;
  const before=driftwoodPositions(site,drift,start);
  for(const phase of ['paused','away','moored','ashore'] as const){
    s.phase=phase;step(world,60000);
    assert.deepEqual(driftwoodPositions(site,drift,s.voyage.ms),before);
  }
  const after=driftwoodPositions(site,drift,start+7000);
  assert.equal(distance(after[0],after[1]),woodSpacing);
  assert.equal(distance(after[1],before[1]),woodSpeed*7);
});

test('an island save resumes a moving cluster mid-drift and drops only damaged or stale records',()=>{
  const entries=new Map<string,string>();
  const store:Storage={get length(){return entries.size;},key:i=>[...entries.keys()][i]??null,clear:()=>entries.clear(),
    removeItem:k=>{entries.delete(k);},getItem:k=>entries.get(k)??null,setItem:(k,v)=>{entries.set(k,v);}};
  const {world,s}=crossing(),point:Point=[560,2550];
  Object.assign(s,{seed:5,region:'潮门湾',point:[440,2550]});
  const drift=planDriftwood(regions[s.region],s,point,0);
  assert.ok(drift);
  Object.assign(s,{phase:'ashore',berth:'青帆集',speed:0,helm:null});
  s.voyage.ms=start+5000;
  s.voyage.passage={random:123,remaining:230,bag:[],recent:['logs'],active:[
    {kind:'logs',point,expiresAt:start+woodLifetimeMs,drift},
    {kind:'logs',point:[360,2490],expiresAt:30000},
  ]};
  assert.ok(saveWorld(store,world));
  const resumed=loadWorld(store),v=resumed.ship.voyage;
  assert.deepEqual(v.passage,s.voyage.passage);
  const [moving,legacy]=v.passage!.active;
  assert.ok(moving.drift);
  assert.deepEqual(driftwoodPositions(moving.point,moving.drift,v.ms),driftwoodPositions(point,drift,start+5000));
  const key='fog-harbor-world-v1',raw=JSON.parse(store.getItem(key)!);
  for(const changes of [
    {drift:{...drift,offset:5000}},{kind:'cargo'},
    {drift:{...drift,startedAt:v.ms+1},expiresAt:v.ms+1+woodLifetimeMs},
  ]){
    raw.ship.voyage.passage.active=[{...moving,...changes},legacy];
    store.setItem(key,JSON.stringify(raw));
    const recovered=loadWorld(store);
    assert.equal(recovered.id,world.id);
    assert.deepEqual(recovered.ship.voyage.passage,{...v.passage,active:[legacy]});
  }
  raw.ship.voyage.passage.active=[moving,legacy];
  raw.ship.voyage.ms=moving.expiresAt;
  store.setItem(key,JSON.stringify(raw));
  assert.deepEqual(loadWorld(store).ship.voyage.passage?.active,[legacy]);
});

test('use the clear drift direction or fall back if a bank, reef, fog or map edge blocks the sweep',()=>{
  const {s,r}=crossing(),drift=planDriftwood(r,s,site,0)!;
  const sign=Math.sign(driftwoodVelocity(drift,start)[1]);
  // A narrow shoal clips the rim between two whole-second positions, not the centre line.
  const shoal=(y:number):Point[]=>[[735,y],[740,y],[740,y+1],[735,y+1]];
  r.land=[{id:'岸',polygon:shoal(600+sign*120)}];
  const reversed=planDriftwood(r,s,site,0)!;
  assert.equal(Math.sign(driftwoodVelocity(reversed,start)[1]),-sign);
  assert.equal(validDriftwood(drift,site,r,start+woodLifetimeMs),false);
  r.fog=[{id:'雾',polygon:shoal(600-sign*100)}];
  assert.equal(planDriftwood(r,s,site,0),undefined);
  r.fog=[];
  r.places=[{id:'礁',kind:'reef',name:'礁',point:[860,600-sign*100],reef:{lamp:'灯',polygon:shoal(600-sign*100)}}];
  assert.equal(planDriftwood(r,s,site,0),undefined);
  r.places=[];r.land=[];r.height=300;
  assert.equal(planDriftwood(r,{...s,point:[600,150]},[720,150],0),undefined);
});

test('unfair approaches and malformed drift records never create mobile hazards',()=>{
  const {s,r}=crossing(),drift=planDriftwood(r,s,site,0)!;
  assert.equal(planDriftwood({...r,id:village},s,site,0),undefined);
  assert.equal(planDriftwood(r,s,[640,600],0),undefined);
  assert.equal(planDriftwood(r,{...s,boostUntil:start+2000},site,0),undefined);
  s.voyage.velocity=[78,0];assert.equal(planDriftwood(r,s,site,0),undefined);
  const expires=start+woodLifetimeMs;
  for(const value of [null,{},[],{...drift,startedAt:-1},{...drift,angle:NaN},{...drift,offset:100},{...drift,angle:'0'}]){
    assert.equal(validDriftwood(value,site,r,expires),false);
  }
  assert.equal(validDriftwood(drift,site,r,expires+1),false);
  assert.equal(validDriftwood(drift,[2,20],r,expires),false);
});

test('one encounter has two hit circles, an open centre and at most one point of hull damage',()=>{
  const {world,s,r}=crossing();
  s.voyage.passage={random:123,remaining:0,bag:['hazard'],recent:['net'],active:[]};
  advancePassage(world,r,[599,600]);
  const active=s.voyage.passage.active,event=active[0];
  assert.equal(event.kind,'logs');
  assert.equal(event.expiresAt,start+woodLifetimeMs);
  const drift=planDriftwood(r,s,event.point,0)!;
  const [tail,lead]=driftwoodPositions(event.point,drift,start);
  s.point=[...event.point];advancePassage(world,r,s.point);
  assert.equal(s.hp,12);assert.equal(active.length,1);
  s.point=tail;advancePassage(world,r,s.point);
  assert.equal(s.hp,11);assert.equal(active.length,0);
  s.point=lead;advancePassage(world,r,s.point);
  assert.equal(s.hp,11);
});

test('a seeded offshore draw upgrades logs without shifting the next roll or advancing the encounter bag',()=>{
  function draw(boosted:boolean){
    const {world,s}=crossing(),r=regions['远星洋'];
    Object.assign(s,{seed:5,point:[1500,1400],boostUntil:boosted?start+2000:0});
    s.voyage.passage={random:0,remaining:0,bag:[],recent:[],active:[]};
    advancePassage(world,r,[1499,1400]);
    return s.voyage.passage;
  }
  const {active:[mobile],...after}=draw(false),{active:[fallback],...expected}=draw(true);
  assert.equal(mobile.kind,'logs');assert.ok(mobile.drift);
  assert.equal(fallback.kind,'logs');assert.equal(fallback.drift,undefined);
  assert.deepEqual(mobile.point,fallback.point);
  assert.deepEqual(after,expected);
});

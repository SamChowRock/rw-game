import assert from 'node:assert/strict';
import test from 'node:test';
import { regions, village } from '../src/world/atlas.ts';
import { depart, newWorld } from '../src/world/harbor.ts';
import { advancePassage, isWildlife, wildlifeBySea, wildlifeCatalog, type Species } from '../src/world/passage-events.ts';
import { acceptQuest, claimQuest, questJournal } from '../src/world/quests.ts';
import { offRoute, step } from '../src/world/sailing.ts';
import type { Point } from '../src/world/types.ts';
import { steerAlong } from './world-pilot.ts';

// Keep the real site and species rolls, but make the next encounter a wildlife draw.
function observations(region:string,point:Point,light?:string){
  const w=newWorld('normal'),s=w.ship;
  depart(w);s.point=point;s.region=region;
  if(light)w.progress.lights[light]='lit';
  const r=regions[region];
  const kinds=new Set<Species>();
  for(let seed=0;seed<96;seed++){
    const recent=s.voyage.passage?.recent??[];
    s.voyage.passage={random:seed,remaining:0,bag:['wildlife'],recent,active:[]};
    advancePassage(w,r,[point[0]-1,point[1]]);
    const event=s.voyage.passage.active[0];
    if(!event)continue;
    assert.notEqual(event.kind,recent[0]);
    const record=w.progress.sightings.find(n=>n.kind===event.kind);
    assert.ok(record&&isWildlife(record));
    assert.equal(record.region,region);
    kinds.add(record.kind);
  }
  assert.equal(w.progress.sightings.length,kinds.size);
  return [...kinds];
}

test('every sea has new local wildlife and detours uncover species no amount of route sailing can find',()=>{
  const all=new Set<string>();
  for(const [region,x,offX] of [
    [village,400,400], // 180 units from the lane, then one unit past the boundary.
    ['潮门湾',900,400],['冰镜湾',900,600],['远星洋',2100,400],['珍珠浅湾',900,400],
  ] as const){
    const along=observations(region,[x,320]),away=observations(region,[offX,319]);
    const local=new Set([...along,...away]);
    assert.equal(local.size,12,region);
    assert.equal(along.length,9,region);
    assert.deepEqual(new Set(wildlifeBySea[regions[region].group]),local);
    for(const kind of local){
      assert.equal(wildlifeCatalog[kind].offRouteOnly,!along.includes(kind),kind);
      all.add(wildlifeCatalog[kind].name);
    }
    // Brief detours must be rewarding even in waters where a monster may interrupt.
    assert.ok(away.slice(0,3).every(kind=>!along.includes(kind)),region);
  }
  assert.equal(all.size,58); // Only the original terns and shoal share two habitats.
  assert.ok(Object.values(regions).every(r=>wildlifeBySea[r.group]));
});

test('a captain can actually sail out from the starting port and discover wildlife beyond the channel',()=>{
  const w=newWorld('normal'),s=w.ship;
  depart(w);s.seed=11;
  const from:Point=[...s.point],to:Point=[650,220];
  while(s.phase==='sailing'&&s.voyage.ms<18000&&!w.progress.sightings.some(isWildlife)){
    steerAlong(w,from,to);
    step(w,250);
  }
  const animal=w.progress.sightings.find(isWildlife);
  assert.ok(animal&&wildlifeCatalog[animal.kind].offRouteOnly);
  assert.ok(offRoute(regions[village],s.point,w.progress.lights));
  assert.equal(animal.region,village);
  assert.ok(s.message.includes(wildlifeCatalog[animal.kind].name));
});

test('the lit white posts and moon current count as on course for wildlife too',()=>{
  for(const [region,point,light] of [
    ['北汊水道',[320,1950],'北风灯'],['月牙环礁',[1031,415],'月轮灯'],
  ] as const){
    const dark=observations(region,[...point]),lit=observations(region,[...point],light);
    assert.ok(dark.some(kind=>!lit.includes(kind)),region);
    assert.ok(lit.length>0&&lit.every(kind=>!wildlifeCatalog[kind].offRouteOnly),region);
  }
});

test('the commission accepts any eight distinct species and never treats that milestone as the whole catalog',()=>{
  const w=newWorld('normal'),id='side-wildlife';
  const entry=()=>questJournal(w).find(q=>q.id===id)!;
  const notes=wildlifeBySea.西湾.map(kind=>({kind,region:village}));
  w.progress.sightings=notes.slice(0,7);
  assert.ok(acceptQuest(w,id));
  assert.equal(entry().state,'active');
  assert.match(entry().goal,/任意 8 种/);
  assert.doesNotMatch(entry().goal+entry().hint,/集齐|剪影|待发现/);
  w.progress.sightings.push(notes[7]);
  assert.ok(entry().canClaim);
  w.progress.sightings.push(notes[8]);
  assert.match(entry().progress,/8\/8/);
  assert.ok(claimQuest(w,id));
  assert.equal(claimQuest(w,id),false);
});

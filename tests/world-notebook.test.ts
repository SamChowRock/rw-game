import test from 'node:test';
import assert from 'node:assert/strict';
import { fieldGuidePage, guideRecords } from '../src/world/notebook-index.ts';
import { isWildlife, wildlifeBySea, wildlifeCatalog } from '../src/world/passage-events.ts';
import { newWorld } from '../src/world/harbor.ts';
import { questJournal } from '../src/world/quests.ts';

test('a first-time captain can browse distinct local clues before recording any species',()=>{
  const world=newWorld('normal');
  const records=guideRecords(wildlifeCatalog,wildlifeBySea,world.progress.sightings.filter(isWildlife));
  const west=fieldGuidePage(records,'西湾','all',1);
  assert.deepEqual(west.entries.map(e=>e.kind),['terns','shoal']);
  assert.equal(west.known,0);
  assert.equal(new Set(west.entries.map(e=>e.title)).size,2);
  for(const entry of records){
    assert.ok(entry.title&&entry.detail&&entry.habitats.length);
    assert.notEqual(entry.title,wildlifeCatalog[entry.kind].name);
    assert.notEqual(entry.detail,wildlifeCatalog[entry.kind].detail);
    assert.equal(entry.firstSeen,undefined);
  }
  assert.equal(fieldGuidePage(records,'北岸峡湾','unseen',1).total,2);
  assert.equal(fieldGuidePage(records,'西湾','seen',1).total,0);
  assert.deepEqual(world.progress.sightings,[]);
  assert.equal(questJournal(world).some(q=>q.id==='side-wildlife'),false);
});

test('a sighting reveals its original slot in every habitat and the recorded view opens newest first',()=>{
  const records=guideRecords(wildlifeCatalog,wildlifeBySea,[
    {kind:'terns',region:'西湾新手村'},{kind:'seals',region:'冰镜湾'},{kind:'terns',region:'潮门湾'},
  ]);
  for(const area of ['西湾','内湾诸港']){
    const page=fieldGuidePage(records,area,'all',1),tern=page.entries.find(e=>e.kind==='terns')!;
    assert.equal(page.known,1);assert.equal(page.available,2);
    assert.equal(tern.title,'湾口燕鸥');assert.equal(tern.firstSeen?.region,'西湾新手村');
    assert.equal(tern.detail,wildlifeCatalog.terns.detail);
    assert.deepEqual(fieldGuidePage(records,area,'unseen',1).entries.map(e=>e.kind),['shoal']);
  }
  const seen=fieldGuidePage(records,'','seen',1);
  assert.equal(seen.known,2);
  assert.deepEqual(seen.entries.map(e=>e.title),['峡湾海豹','湾口燕鸥']);
});

test('fifty browsable clues fit five pages, keep their slots when revealed, and narrow to unfinished areas',()=>{
  const kinds=Array.from({length:50},(_,i)=>'species-'+(i+1));
  const catalog=Object.fromEntries(kinds.map((kind,i)=>[kind,{
    name:'记录 '+i,detail:'习性 '+i,clueTitle:'线索 '+i,clue:'特征 '+i,
  }]));
  const habitats={'西湾':kinds.slice(0,37),'东海':kinds.slice(37)};
  const sightings=kinds.slice(0,49).map(kind=>({kind,region:'旧航次'}));
  const records=guideRecords(catalog,habitats,sightings);
  const fresh=guideRecords(catalog,habitats,[]);
  const ids:string[]=[];
  for(let i=1;i<=5;i++){
    const all=fieldGuidePage(records,'','all',i),unseen=fieldGuidePage(fresh,'','unseen',i);
    assert.equal(all.pages,5);assert.equal(all.entries.length,10);
    assert.deepEqual(all.entries.map(e=>e.kind),unseen.entries.map(e=>e.kind));
    ids.push(...all.entries.map(e=>e.kind));
  }
  assert.deepEqual(ids,kinds);
  const last=fieldGuidePage(records,'东海','unseen',5);
  assert.equal(last.page,1);assert.equal(last.known,12);assert.equal(last.available,13);
  assert.deepEqual(last.entries.map(e=>e.kind),['species-50']);
  assert.equal(fieldGuidePage(records,'西湾','unseen',1).total,0);
});

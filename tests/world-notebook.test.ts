import test from 'node:test';
import assert from 'node:assert/strict';
import { fieldGuidePage, guideRecords } from '../src/world/notebook-index.ts';
import { isWildlife, wildlifeBySea, wildlifeCatalog } from '../src/world/passage-events.ts';
import { newWorld } from '../src/world/harbor.ts';
import { questJournal } from '../src/world/quests.ts';

test('the field guide has no slots, pages or commission before the first animal is seen',()=>{
  const world=newWorld('normal');
  const records=guideRecords(wildlifeCatalog,wildlifeBySea,world.progress.sightings.filter(isWildlife));
  assert.equal(records.length,0);
  for(const area of ['',...Object.keys(wildlifeBySea)]){
    const page=fieldGuidePage(records,area,1);
    assert.equal(page.total,0);
    assert.equal(page.pages,0);
  }
  assert.equal(questJournal(world).some(q=>q.id==='side-wildlife'),false);
});

test('one sighting appears across its habitats, and a repeat neither moves it nor changes its first location',()=>{
  const records=guideRecords(wildlifeCatalog,wildlifeBySea,[
    {kind:'terns',region:'西湾新手村'},{kind:'seals',region:'冰镜湾'},{kind:'terns',region:'潮门湾'},
  ]);
  for(const area of ['西湾','内湾诸港']){
    const page=fieldGuidePage(records,area,1);
    assert.equal(page.total,1);
    const [tern]=page.entries;
    assert.equal(tern.title,'湾口燕鸥');
    assert.equal(tern.firstSeen,'西湾新手村');
    assert.equal(tern.detail,wildlifeCatalog.terns.detail);
  }
  assert.equal(fieldGuidePage(records,'南部群岛',1).total,0);
  const all=fieldGuidePage(records,'',1);
  assert.deepEqual(all.entries.map(e=>e.title),['峡湾海豹','湾口燕鸥']);
});

test('the newest ten sightings fill page one and only observed species can add another page',()=>{
  const kinds=Array.from({length:50},(_,i)=>'species-'+(i+1));
  const catalog=Object.fromEntries(kinds.map(kind=>[kind,{name:kind,detail:'习性'}]));
  const habitats={'西湾':kinds.slice(0,30),'东海':kinds.slice(30)};
  const sightings=[...kinds.slice(0,10),kinds[35]].map(kind=>({kind,region:'旧航次'}));
  const records=guideRecords(catalog,habitats,sightings);
  const first=fieldGuidePage(records,'',1);
  assert.equal(first.pages,2);
  assert.equal(first.entries.length,10);
  assert.equal(first.entries[0].kind,'species-36');
  const last=fieldGuidePage(records,'',5);
  assert.equal(last.page,2);
  assert.deepEqual(last.entries.map(e=>e.kind),['species-1']);
  const local=fieldGuidePage(records,'西湾',2);
  assert.equal(local.pages,1);
  assert.equal(local.total,10);
  assert.equal(local.entries[0].kind,'species-10');
});

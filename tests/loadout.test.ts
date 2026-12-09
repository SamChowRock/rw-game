import test from 'node:test';
import assert from 'node:assert/strict';
import { initial, advance, useSkill, type State } from '../src/game/game.ts';
import { charted } from '../src/game/exploration.ts';
import { newLogbook, equip, canEquip, recordVoyage, packedInventory, readLogbook } from '../src/game/save.ts';

test('抵港新奖励当次即可装配，刷新保留选择，航行中不能换装',()=>{
  const end: State = {...initial('rescue'),phase:'arrived',delivered:6,marks:Array(5).fill('perfect')};
  let book=recordVoyage(newLogbook(),end);
  book=readLogbook(JSON.stringify(book));
  for (const id of ['dolphin','survey','sailfish','bearing'] as const)
    assert.ok(canEquip(book,0,id));
  book=equip(book,0,'survey');
  book=equip(book,1,'dolphin');
  assert.equal(canEquip(book,0,'dolphin'),false);
  assert.deepEqual(readLogbook(JSON.stringify(book)).voyage.loadout,['survey','dolphin']);
  const next=initial('rescue',1,packedInventory(book), 'normal', undefined, book.voyage.loadout);
  book=recordVoyage(book,next);
  assert.equal(equip(book,0,'bearing'),book);
  book=recordVoyage(book,{...next,phase:'sailing'});
  assert.equal(equip(book,1,'sailfish'),book);
});

test('两个槽位分别发动装备，辅助技能冷却后可再用，背包里的其他道具不生效',()=>{
  let s=initial('rescue',1,undefined,'normal',undefined,['survey','bearing']);
  s=advance(s,{type:'resume',now:0});
  const look=useSkill(s,{type:'cast',slot:0});
  assert.equal(charted(s.chart,.02,0),false);
  assert.ok(charted(look.chart,.02,0));
  assert.equal(useSkill(look,{type:'cast',slot:0}),look);
  const read=useSkill(look,{type:'cast',slot:1});
  assert.equal(read.bearingUntil,5000);
  assert.deepEqual(read.loadout,['survey','bearing']);
  assert.deepEqual([read.score,read.marks,read.delivered,read.groundings,read.inventory],[s.score,s.marks,s.delivered,s.groundings,s.inventory]);
  const later={...read,elapsed:15001};
  assert.equal(useSkill(later,{type:'cast',slot:0}).cast?.at,15001);
});

test('旧十关日志继续只接受原有装备，不能从新目录选用开放世界技能',()=>{
  const book=newLogbook();
  book.voyage.phase='arrived';
  assert.equal(canEquip(book,0,'grapple'),false);
  assert.equal(equip(book,0,'rescueBoat'),book);
  const raw=JSON.stringify({...book,voyage:{...book.voyage,loadout:['aboutFace','survey']}});
  assert.deepEqual(readLogbook(raw).voyage.loadout,[null,null]);
});

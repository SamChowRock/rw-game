import test from 'node:test';
import assert from 'node:assert/strict';
import { enemySite,enemyUpdate,enemyTick,chaseRange,chaseDuration,fuse,type EnemyState } from '../src/game/enemies.ts';
import { tracks } from '../src/game/exploration.ts';
import { advance,initial } from '../src/game/game.ts';
import { recordVoyage,newLogbook,readLogbook } from '../src/game/save.ts';
import type {Point} from '../src/game/waters.ts';
const fresh=():EnemyState=>({enemyDamage:0,contact:null,confronted:false});

test('只有靠近岛岸的航道触发海盗，脱离巡逻区或追击超时会返回原泊地',()=>{
  const site=enemySite(1)!;
  assert.equal(site.kind,'pirate');
  const far=tracks[0].lanePosition(site.at,-site.lane),near=tracks[0].lanePosition(site.at,site.lane);
  assert.equal(enemyUpdate(fresh(),site,100,far,far).contact,null);
  const first=enemyUpdate(fresh(),site,100,near,near);
  assert.equal(first.contact?.phase,'chase');
  const lure:Point=[site.home[0]+75,site.home[1]];
  let chase=enemyUpdate(first,site,200,lure,lure);
  assert.ok(chase.contact && chase.contact.position!==site.home);
  assert.equal(enemyUpdate(chase,site,100+chaseDuration,near,near).contact?.phase,'return');
  const escape:Point=[site.home[0]+chaseRange+1,site.home[1]];
  chase=enemyUpdate(chase,site,300,escape,escape);
  assert.equal(chase.contact?.phase,'return');
  for(let t=400;t<4000;t+=enemyTick) chase=enemyUpdate(chase,site,t,near,near);
  assert.equal(chase.contact,null);
  assert.equal(chase.enemyDamage,0);
});

test('炮台先锁定落点，再按实际船位结算一次，可闪避、暂停与读档',()=>{
  const site=enemySite(2)!;
  assert.equal(site.kind,'fort');
  const near=tracks[1].lanePosition(site.at,site.lane);
  const fire=enemyUpdate(fresh(),site,100,near,near);
  assert.equal(fire.contact?.phase,'warning');
  const saved=readLogbook(JSON.stringify(recordVoyage(newLogbook(),{...initial('rescue',2),phase:'sailing',...fire,motionTime:100}))).voyage;
  assert.deepEqual(saved.contact,fire.contact);
  assert.equal(enemyUpdate(saved,site,100+fuse-1,near,near).enemyDamage,0);
  const hit=enemyUpdate(saved,site,100+fuse,near,near);
  assert.equal(hit.enemyDamage,2);
  assert.equal(enemyUpdate(hit,site,100+fuse+enemyTick,near,near).enemyDamage,2);
  assert.equal(enemyUpdate(saved,site,100+fuse,[near[0]+40,near[1]],near).enemyDamage,0);
  assert.equal(advance(saved,{type:'frame',now:5000}),saved);
});

test('每一关都能遇到两种敌情，近岸探索可解锁两种装备',()=>{
  for(let level=1;level<=10;level++) {
    const kinds=new Set(Array.from({length:12},(_,i)=>enemySite(level+10*i)?.kind));
    assert.ok(kinds.has('pirate') && kinds.has('fort'));
  }
  const s={...initial('rescue'),phase:'arrived' as const,delivered:5,escaped:true,evadedShell:true};
  const book=recordVoyage(newLogbook(),s);
  assert.ok(book.fresh.includes('net') && book.fresh.includes('flyingfish'));
});

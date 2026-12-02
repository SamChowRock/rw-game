import { stages } from '../src/game/campaign.ts';
import { channel } from '../src/game/channels.ts';
import { newLogbook, recordVoyage, readLogbook, equip, canEquip } from '../src/game/save.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import { advance, initial, useSkill, gates, voyageRules, shipTime, wind, bow } from '../src/game/game.ts';

const cast={type:'cast',slot:0} as const;
function at(f:number,lane:number) {
  const base=initial('rescue',1,undefined,'normal',undefined,['cruise',null]);
  const marks=gates.filter(at=>at<f).map(()=>'perfect' as const);
  return {...base,marks,nextFog:marks.length,nextEncounter:stages[0].route.filter(e=>e.at<f).length,phase:'sailing' as const,elapsed:f*voyageRules(base).duration,turn:{at:0,position:lane,velocity:0}};
}
test('巡航远离航线不耗冷却，近线释放即冷却，转舵接管不会退回冷却',()=>{
  const far=at(.82,.38);
  assert.equal(useSkill(far,cast).readyAt.cruise,0);
  const near=at(.83,.3), active=useSkill(near,cast);
  assert.ok(active.cruise!==null && active.readyAt.cruise>near.motionTime);
  const turned=advance(active,{type:'helm',lane:-1,held:true,now:0});
  assert.ok(turned.cruise);
  const manual=advance(turned,{type:'frame',now:1800});
  assert.equal(manual.cruise,null);
  assert.equal(manual.readyAt.cruise,active.readyAt.cruise);
  assert.equal(useSkill(manual,cast),manual);
});
test('无风中平舵保持世界航向，经过弯道不自动循迹',()=>{
  const s=at(.14,0);
  const moved=advance(s,{type:'frame',now:500});
  assert.ok(Math.abs(bow(moved).point[1]-bow(s).point[1])<.01);
});

test('短暂打舵保留巡航，松手后在原航线上回正',()=>{
  const active=useSkill(at(.83,.3),cast);
  const turned=advance(active,{type:'helm',lane:-1,held:true,now:0});
  const released=advance(turned,{type:'helmRelease',now:200});
  assert.ok(released.cruise);
  const straight=advance(active,{type:'frame',now:200});
  assert.ok(Math.abs(bow(released).point[1]-bow(straight).point[1])>1);
  const settled=advance(released,{type:'frame',now:2000});
  assert.equal(settled.cruise?.rank,active.cruise?.rank);
  const f=shipTime(settled)/voyageRules(settled).duration;
  assert.ok(Math.abs(settled.turn.position-channel(1,f).centers[active.cruise!.rank])<1e-5);
  const restored=readLogbook(JSON.stringify(recordVoyage(newLogbook(),settled))).voyage;
  assert.deepEqual(restored.cruise,settled.cruise);
  assert.equal(restored.readyAt.cruise,active.readyAt.cruise);
});

test('方向键的手动推力每四分之一秒增加百分之一，两秒后封顶',()=>{
  let s=advance(at(.18,0),{type:'trim',direction:1,now:0});
  for(let i=0;i<12;i++){
    const next=advance(s,{type:'frame',now:(i+1)*250});
    assert.ok(Math.abs((shipTime(next)-shipTime(s))/250-(2+Math.min(i,8)*.01))<1e-8);
    s=next;
  }
});

test('同舵位的船在南风与北风中向相反方向漂移',()=>{
  const s={...at(.18,0),weatherSeed:3};
  for(const heading of [0,180]) {
    let seed=1;
    while(wind({...s,windSeed:seed}).heading!==heading)seed++;
    const moved=advance({...s,windSeed:seed},{type:'frame',now:1000});
    assert.equal(Math.sign(bow(moved).point[1]-bow(s).point[1]),heading===0?-1:1);
  }
});

test('松开上下舵后单按右键，船头转回正东，南北横风产生相反漂移',()=>{
  for (const [lane,windSeed] of [[-1,6],[1,15]]) {
    const start={...at(.17,0),weatherSeed:11,windSeed};
    const turning=advance(start,{type:'helm',lane,held:true,now:0});
    const released=advance(turning,{type:'helmRelease',now:250});
    const ahead=advance(released,{type:'trim',direction:1,now:250});
    const origin=bow(released).point;
    assert.deepEqual(bow(ahead).point,origin);
    assert.deepEqual(ahead.courseDirection,released.courseDirection);
    const aligned=advance(ahead,{type:'frame',now:2000});
    const moving=advance(aligned,{type:'frame',now:2650});
    const [x,y]=bow(aligned).point,[xx,yy]=bow(moving).point;
    assert.ok(xx>x && (yy-y)*lane>0 && Math.abs(yy-y)<(xx-x)*.15);
    assert.deepEqual(moving.courseDirection,[1,0]);
    assert.equal(ahead.lane,0);
    assert.equal(ahead.targetBearing,0);
    const coast=advance(moving,{type:'trim',direction:0,now:2650});
    assert.equal(coast.lane,0);
    assert.equal(Math.sign(bow(advance(coast,{type:'frame',now:2800})).point[1]-yy),lane);
  }
});

test('两键顺序不影响斜航，松开上下键并继续按右会平滑回到正东',()=>{
  for (const lane of [-1,1]) for (const rightFirst of [false,true]) {
    const start=at(.18,0);
    const right={type:'trim',direction:1,now:0} as const;
    const helm={type:'helm',lane,held:true,now:0} as const;
    const diagonal=advance(advance(start,rightFirst?right:helm),rightFirst?helm:right);
    const turning=advance(diagonal,{type:'frame',now:2000});
    const [x,y]=bow(turning).point;
    assert.ok(x>bow(start).point[0] && (y-bow(start).point[1])*lane>1);
    assert.ok(Math.abs(turning.courseDirection[1]-lane*Math.SQRT1_2)<1e-6);
    const ahead=advance(turning,{type:'helmRelease',now:2000});
    const east=advance(ahead,{type:'frame',now:4200}),next=advance(east,{type:'frame',now:4400});
    assert.deepEqual(ahead.courseDirection,turning.courseDirection);
    assert.ok(bow(next).point[0]>bow(east).point[0] && Math.abs(bow(next).point[1]-bow(east).point[1])<1e-6);
  }
});

test('巡航中按住右键可沿正东穿过弯道，松开后继续寻迹',()=>{
  const active=useSkill(at(.83,.3),cast);
  assert.ok(active.cruise);
  const ahead=advance(active,{type:'trim',direction:1,now:0});
  const moved=advance(ahead,{type:'frame',now:200});
  assert.ok(Math.abs(bow(moved).point[1]-bow(active).point[1])<1e-6);
  const released=advance(moved,{type:'trim',direction:0,now:200});
  const settled=advance(released,{type:'frame',now:2000});
  assert.equal(settled.cruise?.rank,active.cruise.rank);
  const f=shipTime(settled)/voyageRules(settled).duration;
  assert.ok(Math.abs(settled.turn.position-channel(1,f).centers[active.cruise.rank])<1e-5);
});

test('抵港可装一份巡航，离线按键不消耗槽位，冷却到期才能再次切换',()=>{
  const book=newLogbook();
  book.voyage={...book.voyage,phase:'arrived'};
  const outfitted=equip(book,1,'cruise');
  assert.equal(outfitted.voyage.loadout[1],'cruise');
  assert.equal(canEquip(outfitted,0,'cruise'),false);
  const s=at(.82,.38), blocked=useSkill(s,cast);
  assert.equal(blocked.loadout[0],'cruise');
  assert.equal(blocked.cast,null);
  const active=useSkill(at(.83,.3),cast);
  assert.equal(useSkill({...active,motionTime:8000},cast).cruise,null);
});

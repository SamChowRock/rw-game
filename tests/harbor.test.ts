import test from 'node:test';
import assert from 'node:assert/strict';
import { initial,advance,health,nearbyShore,voyageRules,castOff,steering } from '../src/game/game.ts';
import { outposts } from '../src/game/factions.ts';
import { tracks,observeCourse,blankChart,charted } from '../src/game/exploration.ts';
import { channel } from '../src/game/channels.ts';
import { forks } from '../src/game/forks.ts';
import { waters,worldSize } from '../src/game/waters.ts';
import { courseCamera } from '../src/render/camera.ts';
import { recordVoyage,readLogbook,newLogbook } from '../src/game/save.ts';

test('旗帜与实际岸线共用归属：友岛免费停船、敌占岛即败，中立内岛扣两点',()=>{
  const start=initial('rescue'), track=tracks[0], flags=outposts(1);
  const fork=forks(1).find(k=>!flags.some(p=>p.shore==='bar-'+k.seed) && track.shoreAt((k.start+k.end)/2,k.cut+.0001)==='bar-'+k.seed)!;
  for(const post of [...['ally','enemy'].map(side=>flags.find(p=>p.side===side)!),
    {side:'neutral',shore:'bar-'+fork.seed,at:(fork.start+fork.end)/2,lane:fork.cut+.0001}]) {
    const now=post.at*voyageRules(start).duration;
    let s={...start,elapsed:now,motionTime:now,last:now,lane:post.lane,turn:{at:now,position:post.lane,velocity:0}};
    s=advance(s,{type:'resume',now});
    assert.equal(nearbyShore(s),post.shore,post.side);
    const dock=advance(s,{type:'moor',now});
    assert.equal(health(dock),post.side==='ally'?12:post.side==='enemy'?0:10);
    assert.equal(dock.phase,post.side==='enemy'?'lost':'moored');
    const later=advance(dock,{type:'frame',now:now+20000});
    assert.equal(later.elapsed,dock.elapsed);
    assert.ok(Math.abs(later.berthTime-dock.berthTime-(post.side==='enemy' ? 0 : 20000))<1e-6);
    const restored=readLogbook(JSON.stringify(recordVoyage(newLogbook(),dock))).voyage;
    assert.equal(restored.phase,dock.phase);
    if(dock.phase==='moored') assert.equal(advance(castOff(restored),{type:'resume',now:0}).phase,'sailing');
  }
});

test('十倍的真实世界覆盖旧图三块空海，海图镜头可随船进入，每片海区有多条岛间水道',()=>{
  assert.deepEqual(worldSize,{width:16800,height:9200});
  const track=tracks[0],camera=courseCamera(track);
  for(const [x,y] of [[.15,.42],[.52,.8],[.91,.56]]) {
    const f=track.progressAtX(x*worldSize.width), target=y*worldSize.height;
    let lo=-1,hi=1;
    for(let i=0;i<32;i++){
      const m=(lo+hi)/2;
      if(track.lanePosition(f,m)[1]<target)lo=m;else hi=m;
    }
    const ship=track.lanePosition(f,lo),v=camera(f,1.7,ship);
    assert.ok(Math.abs(ship[1]-target)<1);
    assert.ok(ship[0]>v.x && ship[0]<v.x+v.width && ship[1]>v.y && ship[1]<v.y+v.height);
  }
  assert.ok(waters.every((w,i)=>(w.islets?.length ?? 0)+forks(i+1).length>=40));
});

test('连续横扫不会测绘远侧航道，视野内相邻水道仍可被测绘',()=>{
  let chart=blankChart();
  const lane=(f:number)=>Math.sin(f*220)*.65;
  chart=observeCourse(1,chart,.04,.115,lane);
  let unseen=0;
  for(let i=45;i<=110;i++) {
    const f=i/1000;
    for(const l of channel(1,f).lanes) if(!charted(chart,f,l))unseen++;
  }
  assert.ok(unseen>200);
  const at=.15, here=channel(1,at).lanes[1];
  chart=observeCourse(1,chart,at,at,()=>here+.003);
  assert.ok(charted(chart,at,here));
});

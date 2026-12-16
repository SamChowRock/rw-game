import assert from 'node:assert/strict';
import test from 'node:test';
import { moveEnemy } from '../src/game/enemies.ts';
import { distance, landAt, regions, segmentsTouch } from '../src/world/atlas.ts';
import { clearPassage, patrolWaypoint } from '../src/world/pirate-navigation.ts';
import type { Point, Region } from '../src/world/types.ts';

function sail(r:Region,start:Point,goal:Point,speed:number) {
  let point=start;
  for(let tick=0;tick<400&&point!==goal;tick++){
    const waypoint=patrolWaypoint(r,point,goal);
    assert.ok(distance(point,waypoint)>0,r.id+' 在 '+point+' 停滞');
    const next=moveEnemy(point,waypoint,speed);
    for(const {id,polygon} of r.land){
      assert.ok(!polygon.some((a,i)=>segmentsTouch(point,next,a,polygon[(i+1)%polygon.length])),id+' 横穿岛岸');
    }
    point=next;
  }
  assert.equal(point,goal,r.id+' 未抵达 '+goal);
}

test('追击与返航都能绕过潮门湾回湾里的岬角，直线畅通时直接驶向目标',()=>{
  const r=regions['潮门湾'],a:Point=[1300,1600],b:Point=[1300,1935],c:Point=[1300,1705];
  assert.equal(patrolWaypoint(r,a,c),c);
  assert.ok(!clearPassage(r,a,b));
  sail(r,a,b,23.4);
  sail(r,b,a,66);
});

test('从每处黑帆泊地背后绕岛，能驶回紧贴海岸的码头',()=>{
  for(const r of Object.values(regions)){
    for(const p of r.places.filter(p=>p.kind==='pirate')){
      const [x,y]=p.point;
      const shore=r.land.find(l=>l.id===p.id)!;
      const [u,v]=shore.polygon.toSorted((a,b)=>distance(p.point,b)-distance(p.point,a))[0];
      const behind:Point=[x+(u-x)*1.1,y+(v-y)*1.1];
      assert.equal(landAt(r,behind),null,p.id);
      assert.ok(!clearPassage(r,behind,p.point),p.id);
      sail(r,behind,p.point,66);
    }
  }
});

test('连续岬角间能转弯，玩家绕到另一侧时会换路',()=>{
  const r:Region={...regions['潮门湾'],width:360,height:240,land:[
    {id:'北岬',polygon:[[90,0],[120,0],[120,160],[90,160]]},
    {id:'南岬',polygon:[[240,240],[270,240],[270,80],[240,80]]},
  ]};
  const middle:Point=[180,120],west:Point=[40,100],east:Point=[320,140];
  assert.ok(patrolWaypoint(r,middle,west)[1]>middle[1]);
  assert.ok(patrolWaypoint(r,middle,east)[1]<middle[1]);
  sail(r,west,east,23.4);
  sail(r,east,west,66);
});

test('狭长岛岸隔开两边时原地等待，不从细尖或地图边界穿过',()=>{
  const r:Region={...regions['潮门湾'],width:200,height:200,
    land:[{id:'石壁',polygon:[[94,0],[95,0],[95,200],[94,200]]}]};
  const start:Point=[50,100],goal:Point=[150,100];
  assert.ok(!clearPassage(r,start,goal));
  assert.equal(patrolWaypoint(r,start,goal),start);
  assert.equal(patrolWaypoint(r,start,[94.5,100]),start);
});

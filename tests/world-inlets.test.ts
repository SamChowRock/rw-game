import assert from 'node:assert/strict';
import test from 'node:test';
import { actionRadius, bearing, coastDistance, distance, inPolygon, landAt, regions, routeRadius, segmentFraction, segmentsTouch, sight } from '../src/world/atlas.ts';
import { depart, newWorld } from '../src/world/harbor.ts';
import { isInletCoast } from '../src/world/inlets.ts';
import { moonWidth } from '../src/world/lighthouse.ts';
import { offRoute, steer, step } from '../src/world/sailing.ts';
import { addMarker, cleanMarkers, followNearbyRoute, isMapped, observe } from '../src/world/survey.ts';
import type { Point, Region } from '../src/world/types.ts';

const headlands=(r:Region)=>r.land.filter(bank=>isInletCoast(bank.id));
const closed=(points:Point[])=>[...points,points[0]];

function squaredGap(p:Point,a:Point,b:Point){
  const t=segmentFraction(p,a,b);
  return (p[0]-a[0]-t*(b[0]-a[0]))**2+(p[1]-a[1]-t*(b[1]-a[1]))**2;
}

// A long coast can cut through a passage even when all its vertices are clear.
function clearance(polygon:Point[],path:Point[]){
  if(inPolygon(path[0],polygon))return 0;
  let gap=Infinity;
  for(let i=0;i<polygon.length;i++){
    const a=polygon[i],b=polygon[(i+1)%polygon.length];
    for(let j=1;j<path.length;j++){
      const c=path[j-1],d=path[j];
      if(segmentsTouch(a,b,c,d))return 0;
      gap=Math.min(gap,squaredGap(a,c,d),squaredGap(b,c,d),squaredGap(c,a,b),squaredGap(d,a,b));
    }
  }
  return Math.sqrt(gap);
}

test('每片海区的岬群都在偏航水域，留出常规航线、灯下水道和地标附近的水面',()=>{
  for(const r of Object.values(regions)){
    const banks=headlands(r);
    let nearLane=0;
    assert.equal(new Set(r.land.map(b=>b.id)).size,r.land.length,r.id+' 岛岸重名');
    for(const {id,polygon} of banks){
      const gap=Math.min(...r.routes.map(route=>clearance(polygon,route)));
      assert.ok(gap>routeRadius,id+' 侵入航线');
      if(gap<routeRadius+sight)nearLane++;
      if(r.tideGate)assert.ok(clearance(polygon,r.tideGate.lane)>r.tideGate.mouth.halfWidth,id+' 挡住潮门');
      if(r.moonStream)assert.ok(clearance(polygon,r.moonStream.lane)>moonWidth,id+' 挡住月弧流');
      if(r.starFix)for(const buoy of r.starFix.buoys)
        assert.ok(clearance(polygon,[buoy.point,r.starFix.boat.point])>28,id+' 挡住星标至水船的路');
      for(const place of r.places)assert.ok(coastDistance(r,place.point,id)>=actionRadius,id+' 靠近 '+place.id);
    }
    assert.ok(nearLane>=2,r.id+' 离开航线后应能在视野内遇上岛岸');
  }
});

test('岬群轮廓不自交，岛间和外岸留有掉头空间，海区仍保留开阔水面',()=>{
  const turnWidth=55;
  for(const r of Object.values(regions)){
    let area=0;
    for(const bank of headlands(r)){
      const {id,polygon}=bank,ring=closed(polygon);
      let twiceArea=0;
      for(let i=0;i<polygon.length;i++){
        const a=ring[i],b=ring[i+1];
        assert.ok(Math.min(a[0],a[1],r.width-a[0],r.height-a[1])>=turnWidth,id+' 靠近地图边界');
        twiceArea+=a[0]*b[1]-a[1]*b[0];
        for(let j=i+2;j<polygon.length;j++){
          if(i===0&&j===polygon.length-1)continue;
          assert.ok(!segmentsTouch(a,b,ring[j],ring[j+1]),id+' 自交');
        }
      }
      assert.ok(Math.abs(twiceArea)>0,id+' 岛岸退化');
      area+=Math.abs(twiceArea)/2;
      for(const other of r.land)if(other!==bank){
        const gap=clearance(other.polygon,ring);
        assert.ok(!inPolygon(other.polygon[0],polygon)&&gap>=turnWidth,id+' 距 '+other.id+' 仅 '+gap);
      }
    }
    assert.ok(area<r.width*r.height*.15,r.id+' 岬群占地过多');
  }
});

function tideBay(){
  const w=newWorld('normal');
  assert.ok(depart(w));
  w.progress.visited.push('潮门湾');
  Object.assign(w.ship,{region:'潮门湾',point:[1300,1600],heading:Math.PI/2,latch:null,anchorUntil:60000});
  // Isolate the helm and hull inertia from weather and random encounters.
  w.ship.voyage.seaMonster={phase:'cooldown',until:60000};
  w.ship.voyage.passage={random:181,remaining:2000,bag:[],recent:[],active:[]};
  return w;
}

test('潮门湾南帆港以西，能从小岛两边进出回湾，绕行后重新接上航线',()=>{
  const loop:Point[]=[[1300,1705],[1265,1755],[1200,1780],[1170,1830],[1220,1900],[1300,1935],[1380,1890],[1400,1780],[1355,1690]];
  for(const path of [loop,loop.toReversed()]){
    const w=tideBay(),s=w.ship,r=regions[s.region],start=s.point;
    assert.ok(followNearbyRoute(s));
    for(const goal of [...path,start]){
      for(let i=0;i<100&&distance(s.point,goal)>15;i++){
        steer(w,bearing(s.point,goal));
        step(w,100);
      }
      assert.ok(distance(s.point,goal)<=15,'无法通过 '+goal);
      if(goal===loop[3]){
        assert.ok(offRoute(r,s.point));
        assert.equal(followNearbyRoute(s),null);
        assert.ok(isMapped(w.progress,r.id,s.point));
      }
    }
    assert.equal(s.hp,12);
    assert.ok(followNearbyRoute(s));
  }
});

test('直冲岔路中央会在中立岛岸搁浅，旧图注保留，但不能给新陆地加标记',()=>{
  const w=tideBay(),s=w.ship,r=regions[s.region],point:Point=[1290,1830];
  const bank=landAt(r,point);
  assert.ok(bank&&isInletCoast(bank));
  steer(w,Math.PI/2);
  step(w,12000);
  assert.equal(s.phase,'moored');
  assert.equal(s.berth,bank);
  assert.equal(s.hp,10);
  observe(w.progress,r.id,point);
  const old={id:'old',region:r.id,point,label:'南帆港外'};
  w.progress.markers.push(old);
  cleanMarkers(w.progress);
  assert.deepEqual(w.progress.markers,[old]);
  assert.equal(addMarker(w.progress,r.id,point),null);
});

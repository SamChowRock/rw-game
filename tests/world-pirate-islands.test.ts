import assert from 'node:assert/strict';
import test from 'node:test';
import { actionRadius, coastDistance, distance, landAt, openWater, regions, routeDistance, village, withinLane } from '../src/world/atlas.ts';
import { newWorld } from '../src/world/harbor.ts';
import { isInletCoast } from '../src/world/inlets.ts';
import { moonWidth } from '../src/world/lighthouse.ts';
import { clearPassage, patrolWaypoint } from '../src/world/pirate-navigation.ts';
import { pirateRange, pirateReturnRange } from '../src/world/pirates.ts';
import { addMarker, cleanMarkers, observe } from '../src/world/survey.ts';
import type { Point } from '../src/world/types.ts';

const bases=Object.values(regions).flatMap(r=>r.places.filter(p=>p.kind==='pirate').map(p=>({r,p})));
const offshore=bases.filter(({r,p})=>routeDistance(r,p.point)>pirateRange);

test('西湾保留哨岛，其余每区一座常驻敌岛和一座临时前哨，两岛足够远能脱离追击',()=>{
  assert.equal(bases.length,46);
  assert.equal(new Set(bases.map(({p})=>p.id)).size,bases.length);
  assert.equal(offshore.length,42);
  assert.ok(bases.every(({r,p})=>r.id!==village&&[1,2,3].includes(p.tier!)));
  for(const r of Object.values(regions)){
    const sites=r.places.filter(p=>p.kind==='pirate'||p.kind==='fort');
    const permanent=sites.filter(p=>!p.darkOnly);
    assert.equal(permanent.length,1,r.id);
    assert.equal(sites.length,r.id===village?1:2,r.id);
    if(r.id===village)continue;
    const outpost=sites.find(p=>p.darkOnly)!;
    assert.equal(outpost.kind,'pirate');
    const gap=distance(permanent[0].point,outpost.point);
    assert.ok(gap>=1200&&gap>pirateReturnRange+pirateRange,r.id+' 两岛间距 '+gap);
  }
});

test('新泊地靠近岬群，警戒范围避开航线中心、港口、船匠和灯下水道',()=>{
  for(const {r,p} of offshore){
    assert.ok(r.land.some(l=>isInletCoast(l.id)&&coastDistance(r,p.point,l.id)<pirateRange),p.id);
    assert.ok(routeDistance(r,p.point)>pirateRange+actionRadius,p.id);
    for(const site of r.places)if(site!==p)
      assert.ok(distance(p.point,site.point)>pirateRange+actionRadius,p.id+' 靠近 '+site.id);
    if(r.tideGate)assert.ok(!withinLane(p.point,r.tideGate.lane,pirateRange+r.tideGate.mouth.halfWidth),p.id);
    if(r.moonStream)assert.ok(!withinLane(p.point,r.moonStream.lane,pirateRange+moonWidth),p.id);
    if(r.starFix)for(const buoy of r.starFix.buoys)
      assert.ok(!withinLane(p.point,[buoy.point,r.starFix.boat.point],pirateRange+actionRadius),p.id);
  }
});

test('新增岛岸覆盖的旧图注得以保留，新图注仍须落在水面上',()=>{
  const progress=newWorld('normal').progress,r=regions['潮门湾'];
  progress.visited.push(r.id);
  const old=r.places.filter(p=>p.kind==='pirate').map(p=>{
    const point:Point=[p.point[0]+20,p.point[1]];
    assert.equal(landAt(r,point),p.id);
    observe(progress,r.id,point);
    assert.equal(addMarker(progress,r.id,point),null);
    return {region:r.id,id:p.id,point,label:'回湾'};
  });
  progress.markers.push(...old);
  cleanMarkers(progress);
  assert.deepEqual(progress.markers,old);
});

test('新泊地有实体岛岸，能从航线直达或绕岬驶近',()=>{
  const directions:Point[]=[[0,1],[0,-1],[1,0],[-1,0]];
  for(const {r,p} of offshore){
    const [x,y]=p.point;
    assert.equal(landAt(r,p.point),null,p.id);
    assert.ok(directions.some(([dx,dy])=>landAt(r,[x+12*dx,y+12*dy])===p.id&&
      openWater(r,p.point,[x-100*dx,y-100*dy])),p.id);
    let from:Point=[0,0];
    routeDistance(r,p.point,from);
    for(let turn=0;turn<12&&distance(from,p.point)>0;turn++){
      const next=patrolWaypoint(r,from,p.point);
      assert.ok(clearPassage(r,from,next)&&openWater(r,from,next),p.id);
      from=next;
    }
    assert.deepEqual(from,p.point,p.id);
  }
});
